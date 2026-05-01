"""
Within-near-miss diagnostic: for the 22 near-miss seeds, what
distinguishes those whose forced root.right bypass produces canonical
from those whose forced flip does not?

Runs after Ablation 4. If the result is partial-positive (10-17 of 22
reach canonical), this script splits the 22 seeds into "flipped to
canonical" and "did not flip" subsets and characterizes each at:
  - Init (iter 0 properties — using the trajectory file's first eval)
  - Iter 6800 (just before the override at iter 7000)
  - Iter 7000+ (after override, late-hardening trajectory)

Properties characterized:
  - Active-path bypass count
  - Per-gate confidence/extremity
  - Leaf max-prob averages
  - Snapped-formula trajectory (did they ever pass through anything
    canonical-adjacent?)
  - Sub-tree match: how much of canonical's structure was already
    in place at iter 6800?

The hypothesis-set this diagnostic discriminates between:
  H1: "near-miss seeds whose forced flip works are those with the rest
       of canonical's tree structure already in place at iter 6800"
       — testable by comparing iter-6800 active-path bypass count of
       flipped vs not-flipped seeds; flipped should be lower.
  H2: "init geometry already determines which near-miss seeds are
       canonical-compatible" — testable by comparing iter-200 properties.
  H3: "the 1000-iter recovery window is insufficient for some seeds" —
       testable by looking at the rate of change in their iter 7000+
       trajectory; flipped seeds should show stable convergence,
       not-flipped should show ongoing oscillation.
"""
import json
import math
import statistics
import sys
from collections import Counter

BASELINE_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
)
TRAJECTORY_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_trajectory/grid_d3_trajectory_metrics_20260430-103128.json"
)
ABLATION_PATH = (
    sys.argv[1]
    if len(sys.argv) > 1
    else "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_ablation_force_root_right_v1/"
    "grid_d3_ablation_force_root_right_v1_metrics_*.json"
)
import glob

if "*" in ABLATION_PATH:
    matches = glob.glob(ABLATION_PATH)
    if not matches:
        print(f"No ablation metrics found: {ABLATION_PATH}")
        sys.exit(1)
    ABLATION_PATH = matches[-1]


with open(BASELINE_PATH) as f:
    base = json.load(f)
with open(TRAJECTORY_PATH) as f:
    traj = json.load(f)
with open(ABLATION_PATH) as f:
    abl = json.load(f)

depth = 3
LEAF_NAMES = ("1", "x", "y")
CANONICAL = "exp(e − log(exp(y) − log(x)))"


def gate_flat(level, pos):
    return (1 << depth) - (1 << (level + 1)) + pos


def snap_leaf(leaf):
    if leaf["confident"]:
        return leaf["choice"]
    return LEAF_NAMES[max(range(3), key=lambda i: leaf["probs"][i])]


def snap_gate_int(g, side):
    v = g[side]
    return int(v) if g["confident"] else (1 if v > 0.5 else 0)


def fmt(leaves, gates, level, pos):
    if level == depth:
        return snap_leaf(leaves[pos])
    g = gates[gate_flat(level, pos)]
    L = "1" if snap_gate_int(g, "left") == 1 else fmt(leaves, gates, level + 1, 2 * pos)
    R = "1" if snap_gate_int(g, "right") == 1 else fmt(leaves, gates, level + 1, 2 * pos + 1)
    if L == "1" and R == "1":
        return "e"
    if L == "1":
        return f"e − log({R})"
    if R == "1":
        return f"exp({L})"
    return f"exp({L}) − log({R})"


def expr_str(expression):
    return fmt(expression["leaves"], expression["gates"], 0, 0)


def active_path_bypass(expression):
    """Per-seed active-path-weighted bypass count (continuous)."""
    gates = expression["gates"]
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


# Identify the 22 near-miss seeds from baseline
near_miss = []
for r in base["runs"]:
    if r["fit_success"] or r.get("expression") is None:
        continue
    f_str = expr_str(r["expression"])
    if CANONICAL in f_str and f_str != CANONICAL:
        near_miss.append(r)

print(f"=" * 70)
print(f"WITHIN-NEAR-MISS DIAGNOSTIC")
print(f"=" * 70)
print(f"\nIdentified {len(near_miss)} near-miss seeds from baseline.")

# Index trajectory and ablation runs by (seed, strategy)
traj_by_key = {(r["seed"], r["strategy"]): r for r in traj["runs"]}
abl_by_key = {(r["seed"], r["strategy"]): r for r in abl["runs"]}

# Split near-miss into flipped vs not-flipped based on Ablation 4 result
flipped = []
not_flipped = []
for r in near_miss:
    key = (r["seed"], r["strategy"])
    abl_r = abl_by_key.get(key)
    if abl_r is None:
        continue
    if abl_r["fit_success"]:
        flipped.append((r, abl_r))
    else:
        not_flipped.append((r, abl_r))

print(f"\nSPLIT:")
print(f"  Flipped to canonical (Ablation 4 fit-success): {len(flipped)} / {len(near_miss)}")
print(f"  Not flipped:                                   {len(not_flipped)} / {len(near_miss)}")

# Strategy distribution within each subset
print(f"\nStrategy distribution:")
flip_strat = Counter(r[0]["strategy"] for r in flipped)
nf_strat = Counter(r[0]["strategy"] for r in not_flipped)
all_strats = sorted(set(list(flip_strat) + list(nf_strat)))
for s in all_strats:
    print(f"  {s:<14} flipped={flip_strat.get(s, 0):2d}  not_flipped={nf_strat.get(s, 0):2d}")

# Compare iter-6800 properties (just before override) of flipped vs not-flipped.
# eval_iter spacing is 200, so iter 6800 is index 33 if eval_every=200 starting at iter 200.
# Confirm: history first eval at 200, last at 8000, total 40 points → 200, 400, ..., 8000
# Index of iter 6800: (6800 - 200) / 200 = 33

def get_eval_idx_for_iter(history, target_iter):
    eval_iters = history.get("eval_iter", [])
    if not eval_iters:
        return None
    # Find eval_iter closest to but ≤ target_iter
    candidates = [(i, ei) for i, ei in enumerate(eval_iters) if ei <= target_iter]
    if not candidates:
        return None
    return max(candidates, key=lambda x: x[1])[0]


def get_metric_at_iter(seed_obj, target_iter, metric_fn):
    """seed_obj from trajectory file — has history. Returns metric_fn applied
    to the snapshot at the latest eval ≤ target_iter, or None if no history."""
    h = seed_obj.get("history", {})
    if not h:
        return None
    idx = get_eval_idx_for_iter(h, target_iter)
    if idx is None:
        return None
    exprs = h.get("expression", [])
    if idx >= len(exprs):
        return None
    return metric_fn(exprs[idx])


# Get trajectory pre-override metrics for flipped vs not-flipped
print(f"\n" + "=" * 70)
print(f"PRE-OVERRIDE STATE (iter 6800, just before override at 7000)")
print(f"=" * 70)
print(f"\n  Note: trajectory data uses the BASELINE run, not the ablation,")
print(f"  so iter-6800 state is what the seed looked like in the unforced")
print(f"  baseline trajectory. This is the right reference for understanding")
print(f"  what seed-state the override was applied to.\n")


def stats_for(values, label):
    if not values:
        return None
    print(f"  {label} (n={len(values)}):")
    if len(values) == 1:
        print(f"    only value: {values[0]:.4f}")
        return {"mean": values[0], "stdev": 0.0}
    m = statistics.mean(values)
    s = statistics.stdev(values)
    print(f"    mean: {m:.4f}   stdev: {s:.4f}   min/max: {min(values):.4f}/{max(values):.4f}")
    return {"mean": m, "stdev": s}


for metric_name, metric_fn in [
    ("active-path bypass", active_path_bypass),
]:
    print(f"\n--- {metric_name} at iter 6800 ---")
    flipped_vals = []
    nf_vals = []
    for r, abl_r in flipped:
        traj_r = traj_by_key.get((r["seed"], r["strategy"]))
        if traj_r is None:
            continue
        v = get_metric_at_iter(traj_r, 6800, metric_fn)
        if v is not None:
            flipped_vals.append(v)
    for r, abl_r in not_flipped:
        traj_r = traj_by_key.get((r["seed"], r["strategy"]))
        if traj_r is None:
            continue
        v = get_metric_at_iter(traj_r, 6800, metric_fn)
        if v is not None:
            nf_vals.append(v)

    f_stats = stats_for(flipped_vals, "flipped to canonical")
    n_stats = stats_for(nf_vals, "not flipped")
    if f_stats and n_stats:
        delta = f_stats["mean"] - n_stats["mean"]
        pooled = (f_stats["stdev"] + n_stats["stdev"]) / 2
        snr = delta / pooled if pooled > 0 else float("inf")
        print(f"\n  Δ (flipped - not_flipped): {delta:+.4f}  SNR: {snr:+.2f}")
        if abs(snr) > 2.0:
            print(f"  → strong separation. The pre-override active-path bypass")
            print(f"    {'is LOWER for flipped seeds' if delta < 0 else 'is HIGHER for flipped seeds'}.")
            print(f"    Hypothesis H1 ('rest of state was canonical-compatible')")
            print(f"    {'CONFIRMED' if delta < 0 else 'CONTRADICTED'}.")
        else:
            print(f"  → weak separation. Pre-override state alone doesn't")
            print(f"    distinguish flipped from not-flipped. Other factors play.")

# Look at root.right gate value at iter 6800 specifically
print(f"\n--- root.right gate value at iter 6800 (the gate that gets forced) ---")


def root_right_gate(expression):
    # Root is at flat index n_internal - 1 = 6 for depth=3
    return float(expression["gates"][gate_flat(0, 0)]["right"])


flipped_gate = []
nf_gate = []
for r, abl_r in flipped:
    traj_r = traj_by_key.get((r["seed"], r["strategy"]))
    if traj_r is None:
        continue
    v = get_metric_at_iter(traj_r, 6800, root_right_gate)
    if v is not None:
        flipped_gate.append(v)
for r, abl_r in not_flipped:
    traj_r = traj_by_key.get((r["seed"], r["strategy"]))
    if traj_r is None:
        continue
    v = get_metric_at_iter(traj_r, 6800, root_right_gate)
    if v is not None:
        nf_gate.append(v)

f_stats = stats_for(flipped_gate, "flipped to canonical")
n_stats = stats_for(nf_gate, "not flipped")
if f_stats and n_stats:
    delta = f_stats["mean"] - n_stats["mean"]
    print(f"\n  Δ: {delta:+.4f}")
    print(f"  Interpretation:")
    print(f"    - higher root.right gate value = closer to bypass already")
    print(f"    - flipped seeds with lower gate values had FURTHER to push")

# Per-seed table for visual inspection
print(f"\n" + "=" * 70)
print(f"PER-SEED DETAIL")
print(f"=" * 70)
print(f"\n  {'seed':>6} {'strategy':<12} {'outcome':<12} {'AP@6800':>9} {'rRgate@6800':>12}")
all_seeds = [(r, abl_r, "FLIPPED") for r, abl_r in flipped] + [
    (r, abl_r, "not_flipped") for r, abl_r in not_flipped
]
for r, abl_r, outcome in sorted(all_seeds, key=lambda x: (x[2], x[0]["seed"])):
    traj_r = traj_by_key.get((r["seed"], r["strategy"]))
    if traj_r is None:
        continue
    ap = get_metric_at_iter(traj_r, 6800, active_path_bypass) or float("nan")
    rg = get_metric_at_iter(traj_r, 6800, root_right_gate) or float("nan")
    print(f"  {r['seed']:>6} {r['strategy']:<12} {outcome:<12} {ap:>9.4f} {rg:>12.4f}")
