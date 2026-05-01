"""
Within-strategy diagnostic: for each of the four init strategies,
characterize what distinguishes the fit-success seeds from the no-fit
seeds at d3 baseline (lam=0).

Methodological frame: between-strategy comparisons confound everything
that varies across strategies (init geometry, hyperparameters,
implicit biases). Within-strategy comparison isolates the property that
correlates with reaching canonical, controlling for the strategy
itself.

The trajectory file (grid_d3_trajectory) has per-eval expression history
for all 800 seeds. The first eval point captures the seed's state right
after init (or close to it — eval_every=200 means first eval is at
iter 200, giving the optimizer some time but very little). We can use
the FIRST eval's gate/leaf state as a proxy for "init properties as the
optimizer first sees them" since the trainer's init lives in those
parameters before any gradient steps.

Better: also load the corresponding .pt files to get pre-iter-0 state
exactly. But .pt files are saved per-seed at end-of-training, not at
init. So either:
  - Use first-eval state from trajectory data (post 200 iters of warmup)
  - Or instrument the trainer to save init-state .pt files before training

For this first pass: use first-eval gate/leaf entropy and confidence
patterns. If diagnostic findings are interesting we can re-instrument
for true init-state.

Properties to compare:
  1. Initial leaf softmax entropy (mean and per-leaf)
  2. Initial gate sigmoid spread (how close to 0/1 vs 0.5)
  3. Initial bypass_share (active-path-weighted)
  4. Time to first non-zero canonical attempt (does the seed visit
     canonical at any eval point?)
"""
import json
import math
import statistics
from collections import Counter

with open(
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_trajectory/grid_d3_trajectory_metrics_20260430-103128.json"
) as f:
    m = json.load(f)

depth = 3
LEAF_NAMES = ("1", "x", "y")
CANONICAL = "exp(e − log(exp(y) − log(x)))"


def gate_flat(level, pos):
    return (1 << depth) - (1 << (level + 1)) + pos


def snap_leaf(leaf):
    if leaf["confident"]:
        return leaf["choice"]
    return LEAF_NAMES[max(range(3), key=lambda i: leaf["probs"][i])]


def snap_gate(g, side):
    v = g[side]
    return int(v) if g["confident"] else (1 if v > 0.5 else 0)


def fmt(leaves, gates, level, pos):
    if level == depth:
        return snap_leaf(leaves[pos])
    g = gates[gate_flat(level, pos)]
    L = "1" if snap_gate(g, "left") == 1 else fmt(leaves, gates, level + 1, 2 * pos)
    R = "1" if snap_gate(g, "right") == 1 else fmt(leaves, gates, level + 1, 2 * pos + 1)
    if L == "1" and R == "1":
        return "e"
    if L == "1":
        return f"e − log({R})"
    if R == "1":
        return f"exp({L})"
    return f"exp({L}) − log({R})"


def gate_extremity(g):
    """How far gates are from 0.5 (the ambiguous middle). 1.0 = fully
    committed (sigmoid 0 or 1), 0.0 = fully ambiguous (sigmoid 0.5)."""
    L = float(g["left"])
    R = float(g["right"])
    return ((abs(L - 0.5) + abs(R - 0.5)) / 2) * 2  # in [0, 1]


def expr_bypass_share(expr):
    """Mean over all gate sides — uniform-mean version (uninformative for
    cc-vs-canonical contrast, but cheap and useful for cross-population
    comparison at coarse grain)."""
    total = 0.0
    count = 0
    for g in expr["gates"]:
        total += float(g["left"]) + float(g["right"])
        count += 2
    return total / count


def expr_active_path_bypass(expr):
    """Active-path-weighted bypass count (the metric from Ablation 1)."""
    gates = expr["gates"]
    ap = [None] * depth
    ap[0] = [1.0]
    total = 0.0
    for l in range(depth):
        ap_l = ap[l]
        ap_next = []
        for p, ap_p in enumerate(ap_l):
            g = gates[gate_flat(l, p)]
            gl = float(g["left"])
            gr = float(g["right"])
            total += ap_p * gl + ap_p * gr
            ap_next.append(ap_p * (1.0 - gl))
            ap_next.append(ap_p * (1.0 - gr))
        if l + 1 < depth:
            ap[l + 1] = ap_next
    return total


def gate_extremity_avg(expr):
    """Mean gate extremity (across all gates, both sides). High = gates
    are committed; low = gates are ambiguous."""
    vals = [gate_extremity(g) for g in expr["gates"]]
    return statistics.mean(vals)


def leaf_max_prob_avg(expr):
    """Mean of (max softmax prob across the 3 leaf classes), averaged
    across leaves. High = leaves have a confident pick; low = ambiguous."""
    vals = []
    for l in expr["leaves"]:
        if l["confident"]:
            vals.append(1.0)  # confident = max prob ≈ 1
        else:
            vals.append(max(l["probs"]))
    return statistics.mean(vals)


# Group seeds by strategy + outcome
strategies = ("biased", "random_hot", "uniform", "xy_biased")
groups = {(s, "fit"): [] for s in strategies}
groups.update({(s, "no_fit"): [] for s in strategies})
for r in m["runs"]:
    h = r.get("history", {})
    if not h or not h.get("expression"):
        continue
    key = (r["strategy"], "fit" if r["fit_success"] else "no_fit")
    groups[key].append(r)


def stats_for(values):
    if not values:
        return None
    return {
        "n": len(values),
        "mean": statistics.mean(values),
        "stdev": statistics.stdev(values) if len(values) > 1 else 0.0,
        "min": min(values),
        "max": max(values),
        "p25": sorted(values)[len(values) // 4],
        "p75": sorted(values)[3 * len(values) // 4],
    }


def report_metric(metric_name, metric_fn, snap_idx=0):
    """Compare a metric across (strategy, outcome) cells, using the
    snapshot at the given history index (0=earliest eval, -1=last)."""
    print(f"\n{'=' * 70}")
    print(f"METRIC: {metric_name}  (computed on history index {snap_idx})")
    print(f"{'=' * 70}")
    print(f"{'strategy':<14} {'outcome':<7} {'n':>4} {'mean':>9} {'stdev':>9} {'p25':>9} {'p75':>9}")
    for s in strategies:
        for outcome in ("fit", "no_fit"):
            key = (s, outcome)
            seeds = groups[key]
            vals = []
            for r in seeds:
                h = r.get("history", {})
                exprs = h.get("expression", [])
                if len(exprs) > abs(snap_idx):
                    vals.append(metric_fn(exprs[snap_idx]))
            st = stats_for(vals)
            if st:
                print(f"  {s:<12} {outcome:<7} {st['n']:>4} {st['mean']:>9.4f} {st['stdev']:>9.4f} {st['p25']:>9.4f} {st['p75']:>9.4f}")
    # Cross-strategy contrast: within each strategy, fit vs no_fit
    print(f"\n  Within-strategy fit-vs-no_fit Δ (mean):")
    for s in strategies:
        f_seeds = groups[(s, "fit")]
        nf_seeds = groups[(s, "no_fit")]
        f_vals = []
        nf_vals = []
        for r in f_seeds:
            exprs = r.get("history", {}).get("expression", [])
            if len(exprs) > abs(snap_idx):
                f_vals.append(metric_fn(exprs[snap_idx]))
        for r in nf_seeds:
            exprs = r.get("history", {}).get("expression", [])
            if len(exprs) > abs(snap_idx):
                nf_vals.append(metric_fn(exprs[snap_idx]))
        if f_vals and nf_vals:
            f_mean = statistics.mean(f_vals)
            nf_mean = statistics.mean(nf_vals)
            f_std = statistics.stdev(f_vals) if len(f_vals) > 1 else 0.0
            nf_std = statistics.stdev(nf_vals) if len(nf_vals) > 1 else 0.0
            pooled = (f_std + nf_std) / 2
            snr = (f_mean - nf_mean) / pooled if pooled > 0 else float("inf")
            print(f"    {s:<12}: Δmean = {f_mean - nf_mean:+.4f}   SNR = {snr:+.2f}")


print("=" * 70)
print("WITHIN-STRATEGY DIAGNOSTIC — d3 baseline trajectory data")
print("=" * 70)
print()
print("Group sizes:")
for s in strategies:
    nf = len(groups[(s, "fit")])
    nnf = len(groups[(s, "no_fit")])
    print(f"  {s:<14} fit={nf:3d}  no_fit={nnf:3d}  fit_rate={100 * nf / max(1, nf + nnf):5.1f}%")

# Number of eval points in history
sample_history = next(
    (r["history"] for r in m["runs"] if r.get("history")), None
)
if sample_history:
    print(f"\nHistory eval points per seed: {len(sample_history.get('expression', []))}")
    print(f"First eval iter: {sample_history.get('eval_iter', [None])[0]}")
    print(f"Last eval iter: {sample_history.get('eval_iter', [None])[-1] if sample_history.get('eval_iter') else None}")

# Compare metrics at the FIRST eval (closest to init that we have)
report_metric("uniform-mean bypass_share", expr_bypass_share, snap_idx=0)
report_metric("active-path bypass count", expr_active_path_bypass, snap_idx=0)
report_metric("gate extremity (avg)", gate_extremity_avg, snap_idx=0)
report_metric("leaf max-prob (avg)", leaf_max_prob_avg, snap_idx=0)

# Also report the LATEST eval to see endpoint properties
print("\n" + "=" * 70)
print("ENDPOINT properties (last eval before final snap)")
print("=" * 70)
report_metric("active-path bypass count", expr_active_path_bypass, snap_idx=-1)

# Per-strategy: did any seed visit canonical mid-training?
print("\n" + "=" * 70)
print("CANONICAL-VISITS during training (per strategy)")
print("=" * 70)
for s in strategies:
    fit_seeds = groups[(s, "fit")]
    nofit_seeds = groups[(s, "no_fit")]
    fit_visits = sum(
        1 for r in fit_seeds
        if any(
            fmt(e["leaves"], e["gates"], 0, 0) == CANONICAL
            for e in r.get("history", {}).get("expression", [])
        )
    )
    nofit_visits = sum(
        1 for r in nofit_seeds
        if any(
            fmt(e["leaves"], e["gates"], 0, 0) == CANONICAL
            for e in r.get("history", {}).get("expression", [])
        )
    )
    print(f"  {s:<14} fit-success seeds visiting canonical mid-training: {fit_visits}/{len(fit_seeds)}")
    print(f"                no-fit seeds visiting canonical mid-training: {nofit_visits}/{len(nofit_seeds)}")
