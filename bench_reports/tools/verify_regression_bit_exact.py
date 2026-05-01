"""
Bit-exact regression check: confirm the new lam_anti_bypass code path,
when set to default lam_anti_bypass=0.0, produces per-tuple metrics
identical to the existing d3 baseline.

The conditional-wrap pattern in compute_losses_batched should ensure
the autograd graph is structurally unchanged when the feature is off,
which on the audited deterministic op chain should give bit-exact
match (per docs/01_baseline.md Gate 5).

Usage: python tools/verify_regression_bit_exact.py
"""
import json
import math
import sys

BASELINE = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
)
REGRESSION = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_regression_v5/"
)


def find_metrics(dir_path):
    import glob
    matches = glob.glob(f"{dir_path}*_metrics_*.json")
    if not matches:
        # Try as a directory prefix without trailing slash
        matches = glob.glob(f"{dir_path}/*_metrics_*.json")
    if not matches:
        return None
    return matches[0]


reg_path = find_metrics(REGRESSION)
if reg_path is None:
    print(f"No regression metrics file found at {REGRESSION}")
    sys.exit(1)

print(f"baseline:   {BASELINE}")
print(f"regression: {reg_path}")

with open(BASELINE) as f:
    baseline = json.load(f)
with open(reg_path) as f:
    regression = json.load(f)

# Top-level scalars first.
print("\n--- Top-level run metrics ---")
top_fields = [
    "version", "target_fn", "depth", "device",
    "n_seeds", "n_strategies", "n_total", "batch_seeds", "n_batches",
    "search_iters", "hardening_iters",
    "n_success", "n_fit_success", "n_symbol_success", "n_stable_symbol_success",
]
top_mismatches = 0
for k in top_fields:
    bv = baseline.get(k)
    rv = regression.get(k)
    if bv == rv:
        print(f"  [PASS] {k}: {bv}")
    else:
        print(f"  [FAIL] {k}: baseline={bv} regression={rv}")
        top_mismatches += 1

# Per-tuple comparison.
print("\n--- Per-tuple metrics ---")
b_runs = {(r["seed"], r["strategy"]): r for r in baseline["runs"]}
r_runs = {(r["seed"], r["strategy"]): r for r in regression["runs"]}

baseline_keys = set(b_runs.keys())
regression_keys = set(r_runs.keys())
print(f"baseline tuples:   {len(baseline_keys)}")
print(f"regression tuples: {len(regression_keys)}")
missing_in_reg = baseline_keys - regression_keys
extra_in_reg = regression_keys - baseline_keys
if missing_in_reg or extra_in_reg:
    print(f"  [FAIL] tuple-set mismatch")
    if missing_in_reg:
        print(f"    missing in regression: {sorted(missing_in_reg)[:10]}")
    if extra_in_reg:
        print(f"    extra in regression:   {sorted(extra_in_reg)[:10]}")
    sys.exit(1)
print(f"  [PASS] tuple sets match ({len(baseline_keys)} tuples)")

# Numeric fields that must match bit-exactly. We use (a == b) for
# numeric exactness; this catches differences down to the ULP. JSON
# round-trip preserves IEEE-754 doubles for finite values, so the
# comparison is meaningful.
NUMERIC_FIELDS = [
    "snap_mse", "snap_rmse", "snap_max_real", "snap_max_imag",
    "gen_mse", "gen_max_real", "gen_max_imag",
]
INT_FIELDS = [
    "hardening_iter", "converged_at_iter",
    "n_uncertain", "nan_skips", "nan_total_events", "nan_restarts",
]
BOOL_FIELDS = [
    "fit_success", "symbol_success", "stable_symbol_success", "success",
    "converged_during_train",
]

def values_equal(a, b):
    """Bit-exact equality including NaN-vs-NaN handling. None == None."""
    if a is None and b is None:
        return True
    if a is None or b is None:
        return False
    if isinstance(a, float) and isinstance(b, float):
        if math.isnan(a) and math.isnan(b):
            return True
    return a == b


per_tuple_mismatches = 0
field_mismatch_counts = {}
first_mismatch_example = None

for key in sorted(baseline_keys):
    b = b_runs[key]
    r = r_runs[key]
    for field in NUMERIC_FIELDS + INT_FIELDS + BOOL_FIELDS:
        bv = b.get(field)
        rv = r.get(field)
        if not values_equal(bv, rv):
            per_tuple_mismatches += 1
            field_mismatch_counts[field] = field_mismatch_counts.get(field, 0) + 1
            if first_mismatch_example is None:
                first_mismatch_example = (key, field, bv, rv)

if per_tuple_mismatches == 0:
    print(f"  [PASS] all {len(baseline_keys)} tuples × {len(NUMERIC_FIELDS) + len(INT_FIELDS) + len(BOOL_FIELDS)} fields match bit-exactly")
else:
    print(f"  [FAIL] {per_tuple_mismatches} mismatches across tuples × fields")
    print(f"  field-level breakdown:")
    for field in sorted(field_mismatch_counts, key=lambda k: -field_mismatch_counts[k]):
        print(f"    {field}: {field_mismatch_counts[field]} tuples differ")
    if first_mismatch_example:
        key, field, bv, rv = first_mismatch_example
        print(f"\n  first mismatch:")
        print(f"    tuple:     seed={key[0]} strategy={key[1]}")
        print(f"    field:     {field}")
        print(f"    baseline:  {bv!r}")
        print(f"    regression:{rv!r}")
        if isinstance(bv, float) and isinstance(rv, float) and math.isfinite(bv) and math.isfinite(rv):
            try:
                rel_err = abs(bv - rv) / max(abs(bv), abs(rv), 1e-30)
                print(f"    rel_err:   {rel_err:.3e}")
            except Exception:
                pass

# Also verify the per-seed `expression` field — the snapped tree topology.
print("\n--- Per-seed expression field ---")
expr_mismatches = 0
expr_first = None
for key in sorted(baseline_keys):
    b_expr = b_runs[key].get("expression")
    r_expr = r_runs[key].get("expression")
    if b_expr != r_expr:  # JSON-deserialized dicts; structural equality
        expr_mismatches += 1
        if expr_first is None:
            expr_first = (key, b_expr, r_expr)

if expr_mismatches == 0:
    print(f"  [PASS] all {len(baseline_keys)} expression fields match exactly")
else:
    print(f"  [FAIL] {expr_mismatches} expression-field mismatches")
    if expr_first:
        key, b_expr, r_expr = expr_first
        print(f"  first mismatch on seed={key[0]} strategy={key[1]}")
        print(f"    baseline:   {json.dumps(b_expr)[:200]}")
        print(f"    regression: {json.dumps(r_expr)[:200]}")

# Summary
print("\n" + "=" * 70)
overall_fail = top_mismatches + per_tuple_mismatches + expr_mismatches
if overall_fail == 0:
    print("REGRESSION: PASS (bit-exact match, lam_anti_bypass=0.0 changes nothing)")
else:
    print(f"REGRESSION: FAIL ({overall_fail} total mismatches)")
print("=" * 70)
sys.exit(0 if overall_fail == 0 else 1)
