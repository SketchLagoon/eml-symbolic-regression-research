"""
Post-hoc analysis of grid_d3_ablation_active_bypass_v1 (lam=5.0) vs the
baseline grid_d3_stage1_expr. Reports the per-acceptance-criterion
verdict and the structural failure-mode shifts.
"""
import json
import statistics
from collections import Counter

BASELINE_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
)
import sys
ABLATION_PATH = (
    sys.argv[1] if len(sys.argv) > 1 else
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_ablation_active_bypass_v1/"
    "grid_d3_ablation_active_bypass_v1_metrics_20260429-160803.json"
)

with open(BASELINE_PATH) as f:
    base = json.load(f)
with open(ABLATION_PATH) as f:
    abl = json.load(f)

depth = 3
LEAF_NAMES = ("1", "x", "y")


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


def vars_in(formula):
    import re
    has_x = bool(re.search(r"(^|[^a-z])x([^a-z]|$)", formula))
    has_y = bool(re.search(r"(^|[^a-z])y([^a-z]|$)", formula))
    return has_x, has_y


def classify(formula):
    has_x, has_y = vars_in(formula)
    if not has_x and not has_y:
        return "constant"
    if has_x ^ has_y:
        return "single_variable"
    return "wrong_shape"


CANONICAL = "exp(e − log(exp(y) − log(x)))"
CC0 = "e − log(exp(e))"
TRIVIAL_E = "e"


def populate(metrics):
    runs = metrics["runs"]
    fits = [r for r in runs if r["fit_success"]]
    no_fits = [r for r in runs if not r["fit_success"]]
    formulas = Counter()
    cats = Counter()
    canon_substring = 0
    for r in no_fits:
        if r.get("expression") is None:
            continue
        f_str = fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)
        formulas[f_str] += 1
        cats[classify(f_str)] += 1
        if CANONICAL in f_str and f_str != CANONICAL:
            canon_substring += 1
    return {
        "n_total": len(runs),
        "n_fit": len(fits),
        "n_nofit": len(no_fits),
        "fits": fits,
        "no_fits": no_fits,
        "formulas": formulas,
        "cats": cats,
        "canon_substring": canon_substring,
    }


b = populate(base)
a = populate(abl)


def fmt_pct(n, total):
    return f"{n}/{total} ({100 * n / total:.2f}%)"


print("=" * 70)
print("ABLATION 1 RESULT — lam_active_bypass = 5.0")
print("=" * 70)
print(f"\nbaseline:  {BASELINE_PATH.rsplit('/', 1)[-1]}")
print(f"ablation:  {ABLATION_PATH.rsplit('/', 1)[-1]}")

print("\n" + "-" * 70)
print("HEADLINE NUMBERS")
print("-" * 70)
print(f"  fit-success:   baseline {fmt_pct(b['n_fit'], b['n_total'])}  ablation {fmt_pct(a['n_fit'], a['n_total'])}")
delta_fit_pp = 100 * (a["n_fit"] - b["n_fit"]) / b["n_total"]
print(f"                 Δ = {delta_fit_pp:+.2f}pp")
print(f"  no-fit:        baseline {fmt_pct(b['n_nofit'], b['n_total'])}  ablation {fmt_pct(a['n_nofit'], a['n_total'])}")

print("\n" + "-" * 70)
print("FAILURE-MODE CATEGORY DISTRIBUTION")
print("-" * 70)
print(f"{'category':<22} {'baseline':>12} {'%nf':>7}      {'ablation':>12} {'%nf':>7}      Δ")
for cat in ("constant", "single_variable", "wrong_shape"):
    b_c = b["cats"][cat]
    a_c = a["cats"][cat]
    b_pct = 100 * b_c / max(1, b["n_nofit"])
    a_pct = 100 * a_c / max(1, a["n_nofit"])
    delta = a_pct - b_pct
    print(f"  {cat:<20} {b_c:>10}    {b_pct:>5.1f}%      {a_c:>10}    {a_pct:>5.1f}%   {delta:+.1f}pp")
print(f"  {'canonical-substr':<20} {b['canon_substring']:>10}    {100 * b['canon_substring'] / max(1, b['n_nofit']):>5.1f}%      {a['canon_substring']:>10}    {100 * a['canon_substring'] / max(1, a['n_nofit']):>5.1f}%")

print("\n" + "-" * 70)
print("TOP 10 NO-FIT FORMULAS — baseline vs ablation")
print("-" * 70)
print(f"  {'baseline':>30}              {'ablation':>30}")
b_top = b["formulas"].most_common(10)
a_top = a["formulas"].most_common(10)
for i in range(10):
    bf, bc = b_top[i] if i < len(b_top) else ("", 0)
    af, ac = a_top[i] if i < len(a_top) else ("", 0)
    print(f"  {bc:>4}  {bf[:35]:<37}      {ac:>4}  {af[:35]:<37}")

print("\n" + "-" * 70)
print("CC-TO-0 (e − log(exp(e))) SHARE")
print("-" * 70)
b_cc0 = b["formulas"].get(CC0, 0)
a_cc0 = a["formulas"].get(CC0, 0)
b_cc0_pct = 100 * b_cc0 / b["n_nofit"]
a_cc0_pct = 100 * a_cc0 / a["n_nofit"]
print(f"  baseline:  {b_cc0} of {b['n_nofit']} no-fit ({b_cc0_pct:.1f}%)")
print(f"  ablation:  {a_cc0} of {a['n_nofit']} no-fit ({a_cc0_pct:.1f}%)")
print(f"  Δ = {a_cc0_pct - b_cc0_pct:+.1f}pp")

print("\n" + "-" * 70)
print("DIVERSITY CHECK")
print("-" * 70)
print(f"  baseline distinct no-fit formulas:  {len(b['formulas'])}")
print(f"  ablation distinct no-fit formulas:  {len(a['formulas'])}")

print("\n" + "-" * 70)
print("NaN INCIDENCE CHECK")
print("-" * 70)
b_nan = sum(1 for r in base["runs"] if (r.get("nan_total_events") or 0) > 0)
a_nan = sum(1 for r in abl["runs"] if (r.get("nan_total_events") or 0) > 0)
print(f"  baseline seeds with NaN events:  {b_nan}/{b['n_total']} ({100 * b_nan / b['n_total']:.2f}%)")
print(f"  ablation seeds with NaN events:  {a_nan}/{a['n_total']} ({100 * a_nan / a['n_total']:.2f}%)")

print("\n" + "-" * 70)
print("SURVIVING FIT-SUCCESS SEEDS (ablation)")
print("-" * 70)
for r in a["fits"]:
    print(f"  seed={r['seed']}  strategy={r['strategy']}  snap_rmse={r['snap_rmse']:.3e}  n_uncertain={r['n_uncertain']}  hardening_iter={r['hardening_iter']}")

# Cross-reference: of the 5 fit-success seeds, how many were ALSO fit-success in the baseline?
b_fit_keys = {(r["seed"], r["strategy"]) for r in b["fits"]}
a_fit_keys = {(r["seed"], r["strategy"]) for r in a["fits"]}
preserved = b_fit_keys & a_fit_keys
new_in_abl = a_fit_keys - b_fit_keys
lost = b_fit_keys - a_fit_keys
print(f"\n  fit in BOTH baseline and ablation:  {len(preserved)}")
print(f"  fit ONLY in ablation:               {len(new_in_abl)}")
print(f"  fit ONLY in baseline (lost):        {len(lost)}")

print("\n" + "=" * 70)
print("VERDICT vs PRE-COMMITTED ACCEPTANCE CRITERIA")
print("=" * 70)
print(f"\nfit-success rate baseline: 15.25%")
print(f"fit-success rate ablation: {100 * a['n_fit'] / a['n_total']:.2f}%")
print(f"  → drop of {(b['n_fit'] - a['n_fit']) / b['n_total'] * 100:.2f}pp")
print(f"\ncc-to-0 share of no-fit baseline: {b_cc0_pct:.1f}%")
print(f"cc-to-0 share of no-fit ablation: {a_cc0_pct:.1f}%")
print(f"  → cc-to-0 share change: {a_cc0_pct - b_cc0_pct:+.1f}pp")

verdict = ""
if a["n_fit"] / a["n_total"] < 0.05:
    if a_cc0_pct < b_cc0_pct - 5:
        verdict = "NEGATIVE outcome — fit-success collapsed below 5%, even though cc-to-0 share moved. Penalty is destructive at this magnitude."
    else:
        verdict = "NEGATIVE outcome — fit-success collapsed below 5% AND cc-to-0 share unchanged. Penalty is destructive without addressing the failure mode."
elif (a["n_fit"] / a["n_total"]) > 0.50 and a_cc0_pct < 50:
    verdict = "STRONG POSITIVE outcome — cc-to-0 < 50%, fit-success rose above baseline."
else:
    verdict = "Outcome doesn't fit a single bucket cleanly — examine details."
print(f"\n  → {verdict}")
