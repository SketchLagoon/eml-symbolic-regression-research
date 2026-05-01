"""
Analyze the 4 single-iter shock probes (5b at iter 7500, 6/7100,
6/7300, 6/7700) plus Ablation 4 (1000-iter window).

Reports:
  - Counts per probe iter
  - Pairwise seed-overlap between probes
  - Union of all probe seeds vs 1000-iter total
  - Per-seed "earliest catch iter" — what's the temporal distribution
    of when seeds first become canonical-compatible?
"""
import json
import glob
import statistics
from collections import Counter

def load(prefix):
    matches = sorted(glob.glob(f"{prefix}/*_metrics_*.json"))
    if not matches:
        return None
    with open(matches[-1]) as f:
        return json.load(f)


base = load("E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_stage1_expr")
abl4 = load("E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_v1")
probe_7100 = load("E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_1iter_at7100")
probe_7300 = load("E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_1iter_at7300")
probe_7500 = load("E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_1iter")
probe_7700 = load("E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_1iter_at7700")

assert all(x is not None for x in [base, abl4, probe_7100, probe_7300, probe_7500, probe_7700])

def fit_keys(m):
    return {(r["seed"], r["strategy"]) for r in m["runs"] if r["fit_success"]}

base_fit = fit_keys(base)
abl4_fit = fit_keys(abl4)
abl4_new = abl4_fit - base_fit  # 139

probes = {
    7100: fit_keys(probe_7100) - base_fit,
    7300: fit_keys(probe_7300) - base_fit,
    7500: fit_keys(probe_7500) - base_fit,
    7700: fit_keys(probe_7700) - base_fit,
}

print("=" * 70)
print("ABLATION 6 ANALYSIS: 4-point single-iter shock distribution")
print("=" * 70)
print()
print(f"  baseline fit-success:                     {len(base_fit)}")
print(f"  Ablation 4 (1000-iter window) total fit:  {len(abl4_fit)}  (new: {len(abl4_new)})")
print()
print(f"  {'iter':>5}  {'new fits':>9}  {'% of Abl-4 new':>14}")
for iter_, seeds in probes.items():
    print(f"  {iter_:>5}  {len(seeds):>9}  {100 * len(seeds) / len(abl4_new):>13.1f}%")

# Pairwise seed-overlap matrix
print()
print("PAIRWISE SEED-OVERLAP MATRIX (cells = |A ∩ B|)")
print("=" * 70)
keys = list(probes.keys())
print(f"  {'':>5}", end="")
for k in keys:
    print(f" {k:>5}", end="")
print(" abl4_new")
for k1 in keys:
    print(f"  {k1:>5}", end="")
    for k2 in keys:
        print(f" {len(probes[k1] & probes[k2]):>5}", end="")
    print(f" {len(probes[k1] & abl4_new):>8}")

# Union: what's caught by SOME single-iter shock among the four probed?
union_4probes = probes[7100] | probes[7300] | probes[7500] | probes[7700]
print()
print(f"UNION across 4 probes (caught by at least one of 7100/7300/7500/7700):")
print(f"  total: {len(union_4probes)} of {len(abl4_new)} seeds in 1000-iter window")
print(f"  miss:  {len(abl4_new - union_4probes)} seeds in 1000-iter that NO probe catches")
print(f"  these {len(abl4_new - union_4probes)} would need shocks at iters not in our probe set")

# Earliest-catch iter per seed (treating 7100 as "earliest" probed)
print()
print("PER-SEED EARLIEST CATCH ITER (within probed iters)")
print("=" * 70)
earliest = {}
for k in [7100, 7300, 7500, 7700]:
    for s in probes[k]:
        earliest.setdefault(s, k)
catch_dist = Counter(earliest.values())
print(f"  Seeds first caught at:")
for k in [7100, 7300, 7500, 7700]:
    print(f"    iter {k}: {catch_dist.get(k, 0):3d} seeds")
not_caught_at_all = abl4_new - set(earliest.keys())
print(f"    no probed iter (need shock at <7100 or 7100<X<7700 not probed): {len(not_caught_at_all)}")

# Seeds that PERSIST across all probes (canonical-compatible from at least 7100 to 7700)
all_4_intersection = probes[7100] & probes[7300] & probes[7500] & probes[7700]
print()
print(f"SEEDS PERSISTENT across all 4 probes (canonical-compatible at every probe):")
print(f"  count: {len(all_4_intersection)}")
print(f"  → these seeds are 'always ready' from iter 7100 onward")

# Seeds that fall OUT as iter advances
print()
print("FALL-OFF: seeds caught at 7100 but not at later iters")
print("=" * 70)
caught_7100 = probes[7100]
fall_by_7300 = caught_7100 - probes[7300]
fall_by_7500 = caught_7100 - probes[7500]
fall_by_7700 = caught_7100 - probes[7700]
print(f"  caught at 7100, lost by 7300: {len(fall_by_7300)}")
print(f"  caught at 7100, lost by 7500: {len(fall_by_7500)}")
print(f"  caught at 7100, lost by 7700: {len(fall_by_7700)}")
print(f"  → seeds become canonical-compatible at 7100 but drift OUT of that")
print(f"    state by later iters; their other params change.")

# Multi-shock projection: if we shock at all 4 probed iters, would it match Ablation 4?
# (Note: this isn't a direct test — would need an actual run with multi-shock)
print()
print("MULTI-SHOCK PROJECTION (back-of-envelope)")
print("=" * 70)
print(f"  Union of 4 single-iter shocks at 7100/7300/7500/7700:")
print(f"    {len(union_4probes)} new seeds (vs Ablation 4's {len(abl4_new)})")
print(f"    {100 * len(union_4probes) / len(abl4_new):.1f}% coverage of 1000-iter window")
print()
print(f"  Caveat: union is a loose UPPER BOUND on what a real multi-shock")
print(f"  run would achieve — multiple shocks in the same run might")
print(f"  interact (e.g., earlier shock could prevent state from drifting")
print(f"  into a configuration that the later shock would have caught).")
print(f"  An actual multi-shock run is needed to confirm.")
