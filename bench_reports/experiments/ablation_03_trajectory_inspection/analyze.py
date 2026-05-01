"""
Trajectory inspection of the 22 near-miss seeds — those whose final
snapped expression contains the canonical fit-success expression
embedded inside larger broken structure (per docs/05_failure_modes.md
Observation 4).

Hypothesis being tested (Observation 4 follow-up):
  Did these 22 seeds reach the canonical form during training and then
  abandon it, or did they never get there?

Method:
  - Identify the 22 near-miss seeds from the baseline metrics
  - Load per-iter snapped expression history from grid_d3_trajectory
    (run with --save-history)
  - For each near-miss seed, trace the snapped formula at every eval
    point throughout training
  - Report: at which iter (if ever) did the formula match canonical?
    At which iter did it leave?

Two outcomes have different next-move implications:
  A. CANONICAL REACHED then ABANDONED → loss is actively steering away
     from canonical → complexity penalty is the right fix.
  B. CANONICAL NEVER REACHED → schedule / trajectory issue → tau-decay
     or hardening-trigger reformulation is the right fix.
"""
import json
import sys
from collections import Counter

BASELINE_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
)

# Trajectory run path — pass as arg, fallback to default.
import glob
default_traj = sorted(
    glob.glob(
        "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
        "grid_d3_trajectory/*_metrics_*.json"
    )
)
TRAJECTORY_PATH = sys.argv[1] if len(sys.argv) > 1 else (default_traj[-1] if default_traj else None)
if TRAJECTORY_PATH is None:
    print("No trajectory metrics file found. Pass path as arg.")
    sys.exit(1)

print(f"baseline:   {BASELINE_PATH.rsplit('/', 1)[-1]}")
print(f"trajectory: {TRAJECTORY_PATH.rsplit('/', 1)[-1]}")

with open(BASELINE_PATH) as f:
    baseline = json.load(f)
with open(TRAJECTORY_PATH) as f:
    trajectory = json.load(f)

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


def expr_str(expression):
    return fmt(expression["leaves"], expression["gates"], 0, 0)


# Identify 22 near-miss seeds from baseline.
near_miss_keys = []
for r in baseline["runs"]:
    if r["fit_success"] or r.get("expression") is None:
        continue
    f_str = expr_str(r["expression"])
    if CANONICAL in f_str and f_str != CANONICAL:
        near_miss_keys.append((r["seed"], r["strategy"], f_str))

print(f"\nIdentified {len(near_miss_keys)} near-miss seeds from baseline.")
print("Per-strategy breakdown:")
strat_counter = Counter(s for _, s, _ in near_miss_keys)
for s, n in strat_counter.most_common():
    print(f"  {s}: {n}")

# Index trajectory runs by (seed, strategy)
traj_runs = {(r["seed"], r["strategy"]): r for r in trajectory["runs"]}

# For each near-miss seed, trace the formula trajectory
print(f"\n{'=' * 70}")
print("PER-SEED TRAJECTORY ANALYSIS")
print(f"{'=' * 70}")

categories = {
    "reached_then_abandoned": [],
    "reached_and_kept": [],  # shouldn't happen for no-fit seeds, but check
    "never_reached": [],
    "no_history": [],
}

for seed, strategy, final_formula in near_miss_keys:
    r = traj_runs.get((seed, strategy))
    if r is None or r.get("history") is None:
        categories["no_history"].append((seed, strategy))
        continue
    h = r["history"]
    eval_iters = h.get("eval_iter", [])
    expressions = h.get("expression", [])
    if not expressions:
        categories["no_history"].append((seed, strategy))
        continue
    formulas = [expr_str(e) for e in expressions]
    canonical_iters = [eval_iters[i] for i, f in enumerate(formulas) if f == CANONICAL]
    if not canonical_iters:
        categories["never_reached"].append((seed, strategy, final_formula))
    else:
        first_canon = min(canonical_iters)
        last_canon = max(canonical_iters)
        # Find iter the seed left canonical (last canonical iter, then next iter wasn't)
        # If final formula isn't canonical, it abandoned.
        final_formula_traj = formulas[-1]
        if final_formula_traj == CANONICAL:
            categories["reached_and_kept"].append(
                (seed, strategy, first_canon, last_canon, len(canonical_iters))
            )
        else:
            categories["reached_then_abandoned"].append(
                (seed, strategy, first_canon, last_canon, len(canonical_iters), final_formula_traj)
            )


# Report
print(f"\n--- Reached canonical, then ABANDONED (Observation-4 hypothesis confirmed) ---")
print(f"  count: {len(categories['reached_then_abandoned'])}")
for entry in categories["reached_then_abandoned"][:10]:
    seed, strat, first_iter, last_iter, n_at_canon, final_f = entry
    n_iters_at_canon = last_iter - first_iter
    print(f"  seed={seed:3d} strat={strat:11s} first_canon@{first_iter:5d} last_canon@{last_iter:5d}  ({n_at_canon} eval points)")
    print(f"       final: {final_f[:80]}")
if len(categories["reached_then_abandoned"]) > 10:
    print(f"  ... and {len(categories['reached_then_abandoned']) - 10} more")

print(f"\n--- Never reached canonical (different mechanism) ---")
print(f"  count: {len(categories['never_reached'])}")
for entry in categories["never_reached"][:5]:
    seed, strat, final_f = entry
    print(f"  seed={seed:3d} strat={strat:11s}  final: {final_f[:80]}")
if len(categories["never_reached"]) > 5:
    print(f"  ... and {len(categories['never_reached']) - 5} more")

if categories["reached_and_kept"]:
    print(f"\n--- Reached and KEPT canonical (unexpected for no-fit seeds) ---")
    print(f"  count: {len(categories['reached_and_kept'])}")

print(f"\n{'=' * 70}")
print("SUMMARY")
print(f"{'=' * 70}")
total = sum(len(v) for v in categories.values())
print(f"\nTotal near-miss seeds analyzed: {total}")
print(f"  reached then abandoned: {len(categories['reached_then_abandoned'])}  ({100 * len(categories['reached_then_abandoned']) / total:.1f}%)")
print(f"  never reached:          {len(categories['never_reached'])}  ({100 * len(categories['never_reached']) / total:.1f}%)")
print(f"  reached and kept:       {len(categories['reached_and_kept'])}")
print(f"  no history available:   {len(categories['no_history'])}")

# Aggregate timing for the abandoned cases
if categories["reached_then_abandoned"]:
    first_iters = [e[2] for e in categories["reached_then_abandoned"]]
    last_iters = [e[3] for e in categories["reached_then_abandoned"]]
    durations = [e[3] - e[2] for e in categories["reached_then_abandoned"]]
    n_at_canon = [e[4] for e in categories["reached_then_abandoned"]]
    print(f"\nFor seeds that reached then abandoned canonical:")
    print(f"  first canonical iter — min: {min(first_iters)}, median: {sorted(first_iters)[len(first_iters) // 2]}, max: {max(first_iters)}")
    print(f"  last canonical iter  — min: {min(last_iters)},  median: {sorted(last_iters)[len(last_iters) // 2]},  max: {max(last_iters)}")
    print(f"  duration at canonical (last - first iter): min: {min(durations)}, median: {sorted(durations)[len(durations) // 2]}, max: {max(durations)}")
    print(f"  number of eval points at canonical: min: {min(n_at_canon)}, median: {sorted(n_at_canon)[len(n_at_canon) // 2]}, max: {max(n_at_canon)}")

print(f"\n{'=' * 70}")
print("VERDICT")
print(f"{'=' * 70}")

n_abandoned = len(categories["reached_then_abandoned"])
n_never = len(categories["never_reached"])
if n_abandoned > n_never:
    print(f"\n  → {n_abandoned}/{total} ({100 * n_abandoned / total:.0f}%) of near-miss seeds REACHED canonical mid-training")
    print(f"    and then drifted away. Observation-4 hypothesis SUPPORTED:")
    print(f"    the loss landscape actively steers seeds past canonical once")
    print(f"    they reach it. Complexity / regularization-against-overshoot")
    print(f"    is the right intervention class to test next.")
elif n_never > n_abandoned:
    print(f"\n  → {n_never}/{total} ({100 * n_never / total:.0f}%) of near-miss seeds NEVER reached canonical.")
    print(f"    Observation-4 hypothesis WEAKER. The seeds end up containing the")
    print(f"    canonical sub-expression but never traversed canonical itself —")
    print(f"    schedule / tau-decay or hardening-trigger may be the right")
    print(f"    intervention rather than complexity penalty.")
else:
    print(f"\n  → mixed result. {n_abandoned} reached-and-abandoned vs {n_never} never-reached.")
    print(f"    Both mechanisms may be operating. Examine subsets separately.")
