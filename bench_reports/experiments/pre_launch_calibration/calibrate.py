"""
Compute bypass_share statistics across the d3 baseline's seed populations
to calibrate the lam_anti_bypass magnitude for the upcoming ablation.

bypass_share for a seed = mean(gate_probs over all internal gates × 2 sides),
mirroring the loss-function computation `gate_probs.mean(dim=(1, 2))`.

Metrics JSON note: confident gates store post-snap values (exact 0 or 1)
rather than the underlying sigmoid (which would be in [0, 0.01] or
[0.99, 1]). So computed values are accurate to within snap_threshold=0.01
per side. If higher precision is needed, re-compute from .pt files.
"""
import json
import math
import statistics
from collections import Counter

with open(
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
) as f:
    m = json.load(f)


def bypass_share(expr):
    """Mean over all gate sides (matches trainer's gate_probs.mean(dim=(1,2)))."""
    total = 0.0
    count = 0
    for g in expr["gates"]:
        # Both confident (int) and uncertain (float) cases handled —
        # the dict shape is uniform.
        total += float(g["left"]) + float(g["right"])
        count += 2
    return total / count


# Re-derive the snapped formula per seed (same logic as the failure-mode
# analysis) so we can group by formula class.
LEAF_NAMES = ("1", "x", "y")
depth = m.get("depth", 3)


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


def stats(values, label):
    if not values:
        print(f"  {label}: no seeds")
        return None
    mean = statistics.mean(values)
    if len(values) > 1:
        std = statistics.stdev(values)
    else:
        std = 0.0
    sv = sorted(values)
    n = len(sv)
    p10 = sv[max(0, int(0.10 * n))]
    p50 = sv[n // 2]
    p90 = sv[min(n - 1, int(0.90 * n))]
    print(f"  {label} (n={n}):")
    print(f"    mean   = {mean:.4f}")
    print(f"    stdev  = {std:.4f}")
    print(f"    min    = {min(values):.4f}")
    print(f"    p10    = {p10:.4f}")
    print(f"    median = {p50:.4f}")
    print(f"    p90    = {p90:.4f}")
    print(f"    max    = {max(values):.4f}")
    return {"mean": mean, "std": std, "min": min(values), "max": max(values)}


# Group seeds by snapped formula
runs = m["runs"]
by_formula = {}
for r in runs:
    if r.get("expression") is None:
        continue
    f_str = fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)
    by_formula.setdefault(f_str, []).append(r)

# Compute bypass_share per seed in each population
def shares(seed_list):
    return [bypass_share(r["expression"]) for r in seed_list]


print("=" * 70)
print("bypass_share calibration — d3 baseline (grid_d3_stage1_expr)")
print("=" * 70)

CANONICAL = "exp(e − log(exp(y) − log(x)))"
CONST_COLLAPSE = "e − log(exp(e))"  # = 0
TRIVIAL_E = "e"

print(f"\n=== POPULATION 1: canonical fit-success ({CANONICAL}) ===")
canon_seeds = by_formula.get(CANONICAL, [])
canon_shares = shares(canon_seeds)
canon_stats = stats(canon_shares, "bypass_share across fit-success seeds")

print(f"\n=== POPULATION 2: constant-collapse to 0 ({CONST_COLLAPSE}) ===")
cc0_seeds = by_formula.get(CONST_COLLAPSE, [])
cc0_shares = shares(cc0_seeds)
cc0_stats = stats(cc0_shares, "bypass_share across constant-collapse-to-0 seeds")

print(f"\n=== POPULATION 3: trivial-e collapse ({TRIVIAL_E}) ===")
ce_seeds = by_formula.get(TRIVIAL_E, [])
ce_shares = shares(ce_seeds)
ce_stats = stats(ce_shares, "bypass_share across trivial-e collapse seeds")

# Headline contrast
print("\n" + "=" * 70)
print("CONTRAST: optimization signal at lam_anti_bypass = 1.0")
print("=" * 70)
if canon_stats and cc0_stats:
    contrast = cc0_stats["mean"] - canon_stats["mean"]
    print(f"  canonical mean             : {canon_stats['mean']:.4f}")
    print(f"  constant-collapse-to-0 mean: {cc0_stats['mean']:.4f}")
    print(f"  CONTRAST (cc - canonical)  : {contrast:.4f}")
    print()
    if contrast > 0.2:
        print(f"  → LARGE contrast (>0.2). lam_anti_bypass=1.0 should produce")
        print(f"    a clear optimization signal. Proceed with that magnitude.")
    elif contrast > 0.1:
        print(f"  → MODERATE contrast (0.1-0.2). lam_anti_bypass=1.0 may be")
        print(f"    too small to dominate. Recommend lam_anti_bypass=5.0 instead.")
    else:
        print(f"  → SMALL contrast (<0.1). The penalty doesn't usefully")
        print(f"    distinguish the basins. PAUSE before launch — penalty")
        print(f"    formulation may need rethinking (e.g. canonical-deviation).")

# =====================================================================
# Reformulation candidates: emphasize CONFIDENT bypasses over fuzzy
# (dead-branch-noise) ones. The dominant signal we want to penalize is
# active-path confident bypass — gates that have committed to feeding
# the constant 1 into the EML op. Those have sigmoid ≈ 1.0. Dead-branch
# gates drift to moderate values (~0.27) due to initialization + entropy
# pressure; we want the metric to ignore them.
# =====================================================================
def bypass_powk(expr, k):
    """Mean of gate_probs^k. Higher k emphasizes confident bypasses."""
    total = 0.0
    count = 0
    for g in expr["gates"]:
        for v in (float(g["left"]), float(g["right"])):
            total += v ** k
            count += 1
    return total / count


def bypass_soft_count(expr, threshold=0.9, sharpness=50.0):
    """Soft count of confident-bypass gate-sides via sigmoid step at
    threshold. Differentiable approximation of `(gate_probs > threshold).sum()`.
    Returns the per-gate-side mean so it's bounded in [0, 1]."""
    total = 0.0
    count = 0
    for g in expr["gates"]:
        for v in (float(g["left"]), float(g["right"])):
            soft = 1.0 / (1.0 + math.exp(-sharpness * (v - threshold)))
            total += soft
            count += 1
    return total / count


print("\n" + "=" * 70)
print("REFORMULATION CANDIDATES — contrast under alternative metrics")
print("=" * 70)


def metric_contrast(metric_fn, label):
    canon_vals = [metric_fn(r["expression"]) for r in canon_seeds]
    cc0_vals = [metric_fn(r["expression"]) for r in cc0_seeds]
    ce_vals = [metric_fn(r["expression"]) for r in ce_seeds]
    canon_m = statistics.mean(canon_vals)
    cc0_m = statistics.mean(cc0_vals)
    ce_m = statistics.mean(ce_vals)
    print(f"\n  {label}")
    print(f"    canonical mean      : {canon_m:.4f}")
    print(f"    cc-to-0 mean        : {cc0_m:.4f}    contrast: {cc0_m - canon_m:+.4f}")
    print(f"    trivial-e mean      : {ce_m:.4f}    contrast: {ce_m - canon_m:+.4f}")


metric_contrast(lambda e: bypass_powk(e, 1), "linear: (gate_probs).mean()")
metric_contrast(lambda e: bypass_powk(e, 2), "quadratic: (gate_probs^2).mean()")
metric_contrast(lambda e: bypass_powk(e, 4), "quartic: (gate_probs^4).mean()")
metric_contrast(lambda e: bypass_powk(e, 8), "octic: (gate_probs^8).mean()")
metric_contrast(
    lambda e: bypass_soft_count(e, threshold=0.9, sharpness=50.0),
    "soft-count above 0.9 (sharpness=50)",
)
metric_contrast(
    lambda e: bypass_soft_count(e, threshold=0.95, sharpness=50.0),
    "soft-count above 0.95 (sharpness=50)",
)
metric_contrast(
    lambda e: bypass_soft_count(e, threshold=0.99, sharpness=200.0),
    "soft-count above 0.99 (sharpness=200)",
)


# Worst-case canonical seed: highest bypass_share among fit-successes
# This is the canonical seed most at risk of being penalized into failure
# by lam_anti_bypass.
if canon_stats:
    worst_canon = max(canon_seeds, key=lambda r: bypass_share(r["expression"]))
    worst_share = bypass_share(worst_canon["expression"])
    print(f"\n  worst-case canonical seed (max bypass_share):")
    print(f"    seed={worst_canon['seed']} strategy={worst_canon['strategy']}")
    print(f"    bypass_share={worst_share:.4f}")
    print(f"    n_uncertain={worst_canon['n_uncertain']}")
    print(f"    snap_rmse={worst_canon['snap_rmse']:.3e}")
    if cc0_stats:
        gap = cc0_stats["mean"] - worst_share
        print(f"    gap from cc-mean: {gap:.4f} (positive = still distinguishable)")

# Also report the spread of canonical bypass_share — helps assess
# whether all 122 seeds reach the same optimization endpoint.
if canon_stats and len(canon_shares) > 1:
    iqr_lo = sorted(canon_shares)[len(canon_shares) // 4]
    iqr_hi = sorted(canon_shares)[3 * len(canon_shares) // 4]
    print(f"\n  canonical IQR (25th–75th percentile): [{iqr_lo:.4f}, {iqr_hi:.4f}]")
    print(f"    width: {iqr_hi - iqr_lo:.4f}")
    if (iqr_hi - iqr_lo) < 0.05:
        print(f"    → tight cluster — all 122 seeds reach essentially same endpoint")
    else:
        print(f"    → wider spread — variance in how confidently seeds reach canonical")
