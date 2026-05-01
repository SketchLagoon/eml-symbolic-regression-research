"""
Validate the snap-aware active-path-bypass metric BEFORE wiring into
the trainer. Compute it on the d3 baseline populations and verify the
contrast between canonical fit-success and constant-collapse meets the
threshold from the calibration framework.

Mathematical formulation:

  For a binary tree of depth d, each internal gate has a per-seed
  "active probability" — the probability its output reaches the root,
  given the soft bypass states of all ancestors:

    active_prob(root)         = 1
    active_prob(left_child)   = active_prob(parent) * (1 - parent.gate_left)
    active_prob(right_child)  = active_prob(parent) * (1 - parent.gate_right)

  The active-path-bypass metric is the per-seed sum:

    active_path_bypass(seed) = Σ over all internal gates G, sides s:
                                 active_prob(G) * gate_probs(G, s)

  This weights each gate's bypass contribution by the probability that
  the gate sits on the active path. Dead-branch gates have active_prob
  near 0, so they contribute negligibly — eliminating the dilution that
  ceilinged the uniform-weighted metric at 2/14 ≈ 0.143.

Hand-traced expected values (depth=3, snapped):
  - Canonical `exp(e − log(exp(y) − log(x)))`:
        active path = root → root.left → root.left.right
        bypasses    = root.right (1) + root.left.left (1) + 0 = 2
        expected metric = 2.0
  - Constant-collapse `e − log(exp(e))`:
        active path = root → root.right → root.right.left = eml(1,1)
        bypasses    = root.left (1) + root.right.right (1) + both at deepest (2) = 4
        expected metric = 4.0
  - Trivial-e `e`:
        active path = root only, both inputs bypassed
        bypasses    = 2
        expected metric = 2.0
"""
import json
import statistics

with open(
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
) as f:
    m = json.load(f)

depth = 3
LEAF_NAMES = ("1", "x", "y")


def gate_flat(level, pos):
    return (1 << depth) - (1 << (level + 1)) + pos


def gate_value(g, side):
    """Read gate value as float, regardless of confident (int) or
    uncertain (float) JSON storage."""
    return float(g[side])


def active_path_bypass(expr):
    """Per-seed active-path-weighted bypass count.
    Mirrors the trainer-side PyTorch formulation we'll implement next."""
    gates = expr["gates"]
    # active_prob[level][pos] — built top-down.
    ap = [None] * depth
    ap[0] = [1.0]  # root active with probability 1
    total = 0.0
    for l in range(depth):
        ap_l = ap[l]
        ap_next = []
        for p, ap_p in enumerate(ap_l):
            g = gates[gate_flat(l, p)]
            gl = gate_value(g, "left")
            gr = gate_value(g, "right")
            # Bypass contribution: active_prob × gate_prob, summed over sides.
            total += ap_p * gl + ap_p * gr
            # Children's active_prob: scaled by (1 - bypass_prob_for_my_side).
            ap_next.append(ap_p * (1.0 - gl))
            ap_next.append(ap_p * (1.0 - gr))
        if l + 1 < depth:
            ap[l + 1] = ap_next
    return total


# Reuse formula reconstruction to group seeds by snapped formula.
def snap_leaf(leaf):
    if leaf["confident"]:
        return leaf["choice"]
    return LEAF_NAMES[max(range(3), key=lambda i: leaf["probs"][i])]


def snap_gate_to_int(g, side):
    v = g[side]
    return int(v) if g["confident"] else (1 if v > 0.5 else 0)


def fmt(leaves, gates, level, pos):
    if level == depth:
        return snap_leaf(leaves[pos])
    g = gates[gate_flat(level, pos)]
    L = "1" if snap_gate_to_int(g, "left") == 1 else fmt(leaves, gates, level + 1, 2 * pos)
    R = "1" if snap_gate_to_int(g, "right") == 1 else fmt(leaves, gates, level + 1, 2 * pos + 1)
    if L == "1" and R == "1":
        return "e"
    if L == "1":
        return f"e − log({R})"
    if R == "1":
        return f"exp({L})"
    return f"exp({L}) − log({R})"


# Group by formula
runs = m["runs"]
by_formula = {}
for r in runs:
    if r.get("expression") is None:
        continue
    f_str = fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)
    by_formula.setdefault(f_str, []).append(r)

CANONICAL = "exp(e − log(exp(y) − log(x)))"
CC0 = "e − log(exp(e))"
TRIVIAL_E = "e"


def metric_stats(seed_list, label, expected_snapped):
    """Compute the metric on this seed population using CONTINUOUS gate
    values (the same form the trainer's autograd will see). Hand-traced
    `expected_snapped` is the value we'd get if all gates were perfectly
    snapped to 0 or 1; the actual metric will diverge from that based on
    soft sigmoid values, which is correct behavior — the metric is
    designed to weight by soft active-path probabilities."""
    if not seed_list:
        print(f"  {label}: no seeds")
        return None
    vals = [active_path_bypass(r["expression"]) for r in seed_list]
    mean = statistics.mean(vals)
    std = statistics.stdev(vals) if len(vals) > 1 else 0.0
    print(f"  {label} (n={len(seed_list)})")
    print(f"    snapped-equivalent (hand): {expected_snapped:.2f}")
    print(f"    continuous mean:           {mean:.4f}")
    print(f"    stdev:                     {std:.4f}")
    print(f"    min / max:                 {min(vals):.4f} / {max(vals):.4f}")
    return {"mean": mean, "std": std, "vals": vals}


print("=" * 70)
print("VALIDATING active-path-bypass metric against hand-traced expected values")
print("=" * 70)
print()

canon_stats = metric_stats(by_formula.get(CANONICAL, []), "canonical fit-success", 2.0)
print()
cc0_stats = metric_stats(by_formula.get(CC0, []), "constant-collapse-to-0", 4.0)
print()
tre_stats = metric_stats(by_formula.get(TRIVIAL_E, []), "trivial-e collapse", 2.0)

print("\n" + "=" * 70)
print("CONTRAST analysis (active-path-bypass)")
print("=" * 70)

if canon_stats and cc0_stats:
    contrast = cc0_stats["mean"] - canon_stats["mean"]
    # Pooled stdev for a normalized signal-to-noise framing
    pooled_std = (canon_stats["std"] + cc0_stats["std"]) / 2
    snr = contrast / pooled_std if pooled_std > 0 else float("inf")
    print(f"\n  canonical mean:          {canon_stats['mean']:.4f}  ± {canon_stats['std']:.4f}")
    print(f"  cc-to-0 mean:            {cc0_stats['mean']:.4f}  ± {cc0_stats['std']:.4f}")
    print(f"  CONTRAST (cc - canon):   {contrast:.4f}")
    print(f"  pooled stdev:            {pooled_std:.4f}")
    print(f"  signal-to-noise (Δ/σ):   {snr:.2f}")
    print(f"\n  Comparison to prior uniform-mean metric:")
    print(f"    uniform-mean ceiling (2/14):              0.143")
    print(f"    uniform-mean observed contrast:           0.006")
    print(f"    active-path metric CONTRAST:              {contrast:.4f}  ({contrast / 0.006:.0f}× larger)")
    if contrast > 0.1 and snr > 2.0:
        print(f"\n  [PASS] Contrast > 0.1 AND signal-to-noise > 2.0.")
        print(f"         The metric distinguishes basins reliably across the population.")
        print(f"         Proceed to PyTorch implementation.")
    elif contrast > 0.1:
        print(f"\n  [WARN] Contrast > 0.1 but SNR low — distribution overlap may")
        print(f"         hurt some seeds. Examine extremes before launching.")
    else:
        print(f"\n  [FAIL] Contrast < 0.1. Pause and re-examine the metric.")

if canon_stats and tre_stats:
    print(f"\n  trivial-e mean:          {tre_stats['mean']:.4f}")
    print(f"  contrast vs canonical:   {tre_stats['mean'] - canon_stats['mean']:.4f}")
    print(f"  → KNOWN LIMITATION: trivial-e has the same active-path-bypass")
    print(f"    count as canonical (both 2). This metric won't push seeds out")
    print(f"    of the trivial-e basin (87 of 678 failures, 13%). The simple")
    print(f"    uniform-mean metric DOES distinguish trivial-e (contrast 0.52)")
    print(f"    so a future combined penalty could target both basins.")
    print(f"    For this ablation, focus is the dominant cc-to-0 mode (67%).")

# Per-seed validation: pick a known seed, compute the metric step by step,
# and confirm it matches the hand-traced expected value.
print("\n" + "=" * 70)
print("SPOT-CHECK: trace a specific seed end-to-end")
print("=" * 70)

# Find seed 137 biased (canonical representative used in earlier verification)
target = next(
    (r for r in runs if r["seed"] == 137 and r["strategy"] == "biased"), None
)
if target and target["expression"]:
    expr = target["expression"]
    val = active_path_bypass(expr)
    print(f"\n  seed=137 strategy=biased (canonical representative)")
    print(f"  active_path_bypass = {val:.4f}")
    print(f"  expected           = 2.0  (root + root.left active-path bypasses)")

# Also a cc-to-0 seed (seed 139)
target2 = next(
    (r for r in runs if r["seed"] == 139 and r["strategy"] == "biased"), None
)
if target2 and target2["expression"]:
    expr2 = target2["expression"]
    val2 = active_path_bypass(expr2)
    formula = fmt(expr2["leaves"], expr2["gates"], 0, 0)
    print(f"\n  seed=139 strategy=biased")
    print(f"  formula            = {formula}")
    print(f"  active_path_bypass = {val2:.4f}")
    if formula == CC0:
        print(f"  expected           = 4.0  (3-op bypass chain to constant 0)")
