"""
Four-step verification of Ablation 4's headline result.
Runs each check independently and reports concrete numbers.
"""
import json
import math
import random
import statistics
from collections import Counter

BASELINE_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
)
ABLATION_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_ablation_force_root_right_v1/"
    "grid_d3_ablation_force_root_right_v1_metrics_20260430-130605.json"
)

with open(BASELINE_PATH) as f:
    base = json.load(f)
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


# Identify: 22 near-miss + 117 broader-new + 122 preserved
near_miss_keys = set()
for r in base["runs"]:
    if r["fit_success"] or r.get("expression") is None:
        continue
    f_str = fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)
    if CANONICAL in f_str and f_str != CANONICAL:
        near_miss_keys.add((r["seed"], r["strategy"]))

b_fit_keys = {(r["seed"], r["strategy"]) for r in base["runs"] if r["fit_success"]}
a_fit_keys = {(r["seed"], r["strategy"]) for r in abl["runs"] if r["fit_success"]}

new_fits = a_fit_keys - b_fit_keys
new_from_near_miss = new_fits & near_miss_keys
new_from_other = new_fits - near_miss_keys
preserved = b_fit_keys & a_fit_keys

print("=" * 70)
print("VERIFICATION 1: snap_rmse and snapped expression of 5 new-fit seeds")
print("=" * 70)
print("(Random sample of 5 from the 117 'new from other' subset)")
print()

abl_by_key = {(r["seed"], r["strategy"]): r for r in abl["runs"]}
random.seed(42)  # reproducible sampling
sample_117 = random.sample(sorted(new_from_other), 5)
all_canonical = True
all_at_precision = True
for key in sample_117:
    r = abl_by_key[key]
    snap_rmse = r["snap_rmse"]
    formula = fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)
    is_canon = formula == CANONICAL
    at_precision = math.isfinite(snap_rmse) and snap_rmse < 1e-10
    print(f"  seed={key[0]:3d} strat={key[1]:11s}")
    print(f"    snap_rmse: {snap_rmse:.4e}  {'(at machine precision)' if at_precision else '(NOT at precision)'}")
    print(f"    formula:   {formula}")
    print(f"    canonical: {'YES' if is_canon else 'NO'}")
    if not is_canon:
        all_canonical = False
    if not at_precision:
        all_at_precision = False
    print()

print(f"  Headline: 5/5 canonical: {all_canonical}; 5/5 at precision: {all_at_precision}")

print()
print("=" * 70)
print("VERIFICATION 2: snapped expression aggregation across all 261 fit seeds")
print("=" * 70)

all_fit_runs = [r for r in abl["runs"] if r["fit_success"]]
formula_counts = Counter()
snap_rmse_vals = []
for r in all_fit_runs:
    formula_counts[fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)] += 1
    snap_rmse_vals.append(r["snap_rmse"])

print(f"  Total fit_success seeds: {len(all_fit_runs)}")
print(f"  Distinct snapped expressions among fit seeds: {len(formula_counts)}")
for f, c in formula_counts.most_common():
    print(f"    {c:4d}  {f}")
print()
print(f"  snap_rmse distribution across all {len(all_fit_runs)} fit seeds:")
print(f"    min:    {min(snap_rmse_vals):.4e}")
print(f"    max:    {max(snap_rmse_vals):.4e}")
print(f"    mean:   {statistics.mean(snap_rmse_vals):.4e}")
print(f"    above 1e-10: {sum(1 for v in snap_rmse_vals if v > 1e-10)}")
print(f"    above 1e-6 (the threshold!): {sum(1 for v in snap_rmse_vals if v > 1e-6)}")

print()
print("=" * 70)
print("VERIFICATION 3: baseline-preserved seed unchanged")
print("=" * 70)
print("(Pick the seed with smallest n_uncertain among preserved fit-success seeds)")
print()

preserved_baseline = [r for r in base["runs"] if r["fit_success"] and (r["seed"], r["strategy"]) in preserved]
preserved_baseline.sort(key=lambda r: r["n_uncertain"])
target = preserved_baseline[0]
key = (target["seed"], target["strategy"])
abl_target = abl_by_key[key]
print(f"  seed={key[0]} strategy={key[1]}")
print(f"  baseline:")
print(f"    snap_rmse: {target['snap_rmse']:.4e}")
print(f"    formula:   {fmt(target['expression']['leaves'], target['expression']['gates'], 0, 0)}")
print(f"  ablation:")
print(f"    snap_rmse: {abl_target['snap_rmse']:.4e}")
print(f"    formula:   {fmt(abl_target['expression']['leaves'], abl_target['expression']['gates'], 0, 0)}")
exact_match = (target['snap_rmse'] == abl_target['snap_rmse'])
print(f"  exact snap_rmse match: {exact_match}")

print()
print("=" * 70)
print("VERIFICATION 4: independent count of fit_success entries")
print("=" * 70)
print()

# Independently parse the metrics JSON without the analysis script's helpers
ind_count_abl = sum(1 for r in abl["runs"] if r.get("fit_success") is True)
ind_count_base = sum(1 for r in base["runs"] if r.get("fit_success") is True)
print(f"  Direct count of `fit_success: true` in ablation: {ind_count_abl}")
print(f"  Direct count of `fit_success: true` in baseline: {ind_count_base}")
print(f"  Top-level metrics field 'n_fit_success' in ablation: {abl.get('n_fit_success')}")
print(f"  Top-level metrics field 'n_fit_success' in baseline: {base.get('n_fit_success')}")

print()
print("=" * 70)
print("VERIFICATION 5 (bonus): how many of the 261 fit-success seeds have")
print("  root.right gate at the forced-bypass value (init_k=32)?")
print("=" * 70)
print()

# If the override worked, the root's right gate should be at +k for all 261 fit-success seeds
# Root flat idx for depth=3 is 6
ROOT_IDX = 6
forced_count = 0
not_forced_count = 0
for r in all_fit_runs:
    g = r["expression"]["gates"][ROOT_IDX]
    # Confident bypass means g.right == 1 (after my JSON dump).
    # If the override worked, sigmoid(blend_logits[..., 6, 1]) ≈ 1, dumped as confident with right=1.
    if g["confident"] and g["right"] == 1:
        forced_count += 1
    else:
        not_forced_count += 1
print(f"  fit-success seeds with confident bypass at root.right: {forced_count}")
print(f"  fit-success seeds WITHOUT confident bypass at root.right: {not_forced_count}")

# Also check on no-fit seeds: should also all have root.right forced bypassed
all_nofit_runs = [r for r in abl["runs"] if not r["fit_success"]]
nf_forced = sum(1 for r in all_nofit_runs if r["expression"]["gates"][ROOT_IDX]["confident"] and r["expression"]["gates"][ROOT_IDX]["right"] == 1)
print(f"  no-fit seeds with confident bypass at root.right: {nf_forced} of {len(all_nofit_runs)}")
print(f"  → all 800 should have it; if any don't, the override didn't apply")

print()
print("=" * 70)
print("SUMMARY")
print("=" * 70)
checks = [
    ("V1: 5/5 sampled new-fit seeds at machine precision", all_at_precision),
    ("V1: 5/5 sampled new-fit seeds canonical formula", all_canonical),
    ("V2: only 1 distinct formula across all 261 fit seeds", len(formula_counts) == 1),
    ("V2: max snap_rmse < 1e-10", max(snap_rmse_vals) < 1e-10),
    ("V3: baseline preserved seed snap_rmse exactly preserved", exact_match),
    ("V4: ind count matches top-level field (ablation)", ind_count_abl == abl.get("n_fit_success")),
    ("V4: ind count matches top-level field (baseline)", ind_count_base == base.get("n_fit_success")),
    ("V5: all 800 seeds have root.right confident bypass", (forced_count + nf_forced) == 800),
]
for label, ok in checks:
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}")
