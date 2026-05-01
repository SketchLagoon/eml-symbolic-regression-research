"""
Analyze the two narrow-window ablations (5a: 300 iters, 5b: 1 iter)
against the 1000-iter Ablation 4 result. Reports:

  - Fit-success counts for each window
  - converged_at_iter distribution for fit-success seeds in each
  - Overlap with original 139 new-fits from 1000-iter run

The questions the data should distinguish:
  1. If 300-iter ≈ 1000-iter (≈261): brief commitment-shock is enough,
     prolonged co-adaptation isn't doing real work. Sub-claim 2 framing:
     "the rate is schedule-dependent via gate commitment, not via
     prolonged co-adaptation."
  2. If 300-iter << 1000-iter (drops sharply): prolonged co-adaptation
     matters. Sub-claim 2: "the rate depends on commitment AND extended
     adaptation time."
  3. If 1-iter is non-trivial (recovers a meaningful fraction): the
     gate state at the right moment is the dominant factor — Observation 5
     about "single shock at the right time recovers near-canonical seeds."
  4. If 1-iter is essentially zero recovery: shock duration matters
     even at the lower bound. Sub-claim 2 needs explicit duration
     dependence.
"""
import json
import sys
import statistics
from collections import Counter
import glob

BASELINE = "E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
ABLATION_4 = "E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_v1/grid_d3_ablation_force_root_right_v1_metrics_20260430-130605.json"


def find_metrics(prefix):
    matches = glob.glob(f"{prefix}/*_metrics_*.json")
    return matches[-1] if matches else None


ABLATION_5A = find_metrics(
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_300iter"
)
ABLATION_5B = find_metrics(
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/grid_d3_ablation_force_root_right_1iter"
)


def load_metrics(path):
    if path is None:
        return None
    with open(path) as f:
        return json.load(f)


base = load_metrics(BASELINE)
abl4 = load_metrics(ABLATION_4)
abl5a = load_metrics(ABLATION_5A)
abl5b = load_metrics(ABLATION_5B)


def fit_keys(m):
    return {(r["seed"], r["strategy"]) for r in m["runs"] if r["fit_success"]}


def fit_runs(m):
    return [r for r in m["runs"] if r["fit_success"]]


def conv_iter_dist(m, threshold_iter):
    """For fit-success seeds, what fraction had converged_at_iter ≥ threshold_iter
    (i.e., converged DURING the override window or after)?"""
    fits = fit_runs(m)
    have_conv = [r for r in fits if r["converged_at_iter"] is not None]
    no_conv = [r for r in fits if r["converged_at_iter"] is None]
    after_thresh = [r for r in have_conv if r["converged_at_iter"] >= threshold_iter]
    return {
        "n_total": len(fits),
        "n_with_conv_iter": len(have_conv),
        "n_at_or_after_threshold": len(after_thresh),
        "n_no_early_stop": len(no_conv),
        "conv_iter_min": min((r["converged_at_iter"] for r in have_conv), default=None),
        "conv_iter_max": max((r["converged_at_iter"] for r in have_conv), default=None),
        "conv_iter_median": statistics.median([r["converged_at_iter"] for r in have_conv])
        if have_conv
        else None,
    }


print("=" * 70)
print("ABLATION 5: window-duration sensitivity (300-iter vs 1-iter)")
print("=" * 70)

if base is None:
    print("Baseline missing")
    sys.exit(1)
if abl4 is None:
    print("Ablation 4 missing — fix paths.")
    sys.exit(1)

base_fit = fit_keys(base)
abl4_fit = fit_keys(abl4)
new_in_abl4 = abl4_fit - base_fit  # the 139

print(f"\nBaseline:       {len(base_fit)} fit-success")
print(f"Ablation 4 (1000-iter window from 7000): {len(abl4_fit)} fit-success ({len(new_in_abl4)} new)")

if abl5a is not None:
    abl5a_fit = fit_keys(abl5a)
    print(f"Ablation 5a (300-iter window 7500-7800): {len(abl5a_fit)} fit-success")
else:
    print("Ablation 5a (300-iter window): MISSING")

if abl5b is not None:
    abl5b_fit = fit_keys(abl5b)
    print(f"Ablation 5b (1-iter window 7500-7501):   {len(abl5b_fit)} fit-success")
else:
    print("Ablation 5b (1-iter window): MISSING")

# Detailed comparison if both available
for label, abl, threshold_iter in [
    ("Ablation 4 (1000-iter)", abl4, 7000),
    ("Ablation 5a (300-iter)", abl5a, 7500),
    ("Ablation 5b (1-iter)", abl5b, 7500),
]:
    if abl is None:
        continue
    print(f"\n--- {label} ---")
    a_fit = fit_keys(abl)
    new_a = a_fit - base_fit
    preserved_a = a_fit & base_fit
    overlap_with_abl4_new = new_a & new_in_abl4
    print(f"  fit-success:               {len(a_fit)}/800 ({100 * len(a_fit) / 800:.2f}%)")
    print(f"  preserved baseline fits:   {len(preserved_a)}/{len(base_fit)}")
    print(f"  NEW (not in baseline):     {len(new_a)}")
    if abl is abl5a or abl is abl5b:
        print(f"  Overlap with Ablation-4 NEW (139): {len(overlap_with_abl4_new)} / {len(new_a)} of THIS run's new")
        print(f"    (i.e. {len(overlap_with_abl4_new)} / 139 of the 1000-iter new-fits also present here)")
    cd = conv_iter_dist(abl, threshold_iter)
    print(f"  converged_at_iter distribution among fit-success:")
    print(f"    n_with_conv_iter:        {cd['n_with_conv_iter']}")
    print(f"    n_no_early_stop:         {cd['n_no_early_stop']}")
    if cd["conv_iter_min"] is not None:
        print(f"    min/median/max:          {cd['conv_iter_min']} / {cd['conv_iter_median']} / {cd['conv_iter_max']}")
    print(f"    converged_at_iter >= {threshold_iter}: {cd['n_at_or_after_threshold']}")

# Strategic verdict scaffolding
print("\n" + "=" * 70)
print("VERDICT SCAFFOLD (interpretation depends on data)")
print("=" * 70)
if abl5a is not None and abl5b is not None:
    f4 = len(abl4_fit)
    f5a = len(fit_keys(abl5a))
    f5b = len(fit_keys(abl5b))
    new_5a = fit_keys(abl5a) - base_fit
    new_5b = fit_keys(abl5b) - base_fit
    # Comparing magnitude
    print(f"\n  300-iter vs 1000-iter:  {f5a} vs {f4}  ({100 * f5a / f4:.1f}% of 1000-iter)")
    print(f"  1-iter   vs 1000-iter:  {f5b} vs {f4}  ({100 * f5b / f4:.1f}% of 1000-iter)")
    # Specific seed overlap (do the same seeds get rescued?)
    a4_new = abl4_fit - base_fit
    overlap_5a = (fit_keys(abl5a) - base_fit) & a4_new
    overlap_5b = (fit_keys(abl5b) - base_fit) & a4_new
    print(f"\n  300-iter rescued same seeds as 1000-iter: {len(overlap_5a)} / {len(a4_new)}")
    print(f"  1-iter   rescued same seeds as 1000-iter: {len(overlap_5b)} / {len(a4_new)}")
    if f5a >= 0.9 * f4 and f5b < 0.5 * f4:
        print("\n  → Brief shock works (300-iter ≈ 1000-iter), 1-iter insufficient.")
        print("    Sub-claim 2 framing: rate is schedule-dependent via brief commitment-shock.")
    elif f5a < 0.5 * f4:
        print("\n  → Prolonged co-adaptation matters.")
        print("    Sub-claim 2 framing: rate depends on extended adaptation time.")
    elif f5b > 0.5 * f4:
        print("\n  → Even 1-iter shock recovers most. Strong evidence for")
        print("    'gate state at the right moment is the whole story.' Worth Obs 5.")
    else:
        print("\n  → Mixed result. Examine details and convergence-iter distributions.")
