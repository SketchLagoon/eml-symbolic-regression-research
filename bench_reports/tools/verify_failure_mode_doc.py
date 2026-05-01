"""
Cross-reference every numeric claim in docs/05_failure_modes.md against
the actual d3 stage1 expr metrics.
"""
import json
import re
from collections import Counter

with open(
    "E:/code/2026/eml-machine-learning-reasearch/bench_reports/"
    "grid_d3_stage1_expr/grid_d3_stage1_expr_metrics_20260429-115923.json"
) as f:
    m = json.load(f)

depth = 3
LEAF_NAMES = ("1", "x", "y")


def gate_flat(level, pos):
    return (1 << depth) - (1 << (level + 1)) + pos


def snap_leaf(leaf):
    if leaf["confident"]:
        return leaf["choice"]
    probs = leaf["probs"]
    return LEAF_NAMES[max(range(3), key=lambda i: probs[i])]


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


def check(label, claim, actual, ok=None):
    if ok is None:
        ok = (str(claim) == str(actual))
    flag = "PASS" if ok else "FAIL"
    print(f"  [{flag}] {label}")
    print(f"         claim:  {claim}")
    print(f"         actual: {actual}")
    return ok


print("=" * 70)
print("CROSS-REFERENCE: docs/05_failure_modes.md vs grid_d3_stage1_expr")
print("=" * 70)

runs = m["runs"]
total = len(runs)
fits = [r for r in runs if r["fit_success"]]
no_fits = [r for r in runs if not r["fit_success"]]

print("\n--- Headline numbers ---")
check("total tuples", "800", total)
check("fit-success count", "122", len(fits))
check("fit-success share", "15.25%", f"{100 * len(fits) / total:.2f}%")
check("no-fit count", "678", len(no_fits))
check("no-fit share", "84.75%", f"{100 * len(no_fits) / total:.2f}%")

fit_formulas = Counter(
    fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0) for r in fits
)
nf_formulas = Counter(
    fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0) for r in no_fits
)
print("\n--- Distinct formula counts ---")
check("fit-success distinct formulas", "1", len(fit_formulas))
check("no-fit distinct formulas", "21", len(nf_formulas))

print("\n--- Canonical fit-success form ---")
canonical_actual = list(fit_formulas.keys())[0] if fit_formulas else None
check("canonical formula", CANONICAL, canonical_actual)
check("all 122 share it", 122, fit_formulas.get(canonical_actual, 0))

print("\n--- Top no-fit formulas ---")
expected_table = [
    (452, "e − log(exp(e))"),
    (87, "e"),
    (65, "e − log(exp(e − log(x)))"),
    (29, "e − log(exp(e − log(y)))"),
    (15, "e − log(exp(e) − log(exp(x) − log(y)))"),
    (6, "exp(e − log(exp(y) − log(x))) − log(exp(e − log(y)) − log(exp(x) − log(y)))"),
    (4, "exp(e − log(exp(y) − log(x))) − log(e − log(exp(x)))"),
    (4, "exp(e − log(exp(y) − log(x))) − log(exp(e − log(y)))"),
]
sorted_nf = nf_formulas.most_common()
mismatches = 0
for i, (claimed_count, claimed_formula) in enumerate(expected_table):
    # Counter.most_common returns (element, count) tuples
    actual_formula, actual_count = sorted_nf[i]
    ok_count = (actual_count == claimed_count)
    ok_formula = (actual_formula == claimed_formula)
    if ok_count and ok_formula:
        print(f"  [PASS] rank {i + 1}: count={actual_count}, formula matches")
    else:
        mismatches += 1
        print(f"  [FAIL] rank {i + 1}:")
        if not ok_count:
            print(f"           count claim:  {claimed_count}")
            print(f"           count actual: {actual_count}")
        if not ok_formula:
            print(f"           formula claim:  {claimed_formula}")
            print(f"           formula actual: {actual_formula}")

remaining_count = sum(c for _, c in sorted_nf[8:])
remaining_classes = len(sorted_nf) - 8
check(
    "16 in 13 other formulas (count, classes)",
    (16, 13),
    (remaining_count, remaining_classes),
    ok=(remaining_count == 16 and remaining_classes == 13),
)

print("\n--- Per-row percentages ---")
expected_pcts = {
    452: ("66.7%", "56.5%"),
    87: ("12.8%", "10.9%"),
    65: ("9.6%", "8.1%"),
    29: ("4.3%", "3.6%"),
    15: ("2.2%", "1.9%"),
    6: ("0.9%", "0.8%"),
    4: ("0.6%", "0.5%"),
}
for count, _ in expected_table:
    if count not in expected_pcts:
        continue
    claimed_nf, claimed_total = expected_pcts[count]
    actual_nf = f"{100 * count / len(no_fits):.1f}%"
    actual_total = f"{100 * count / total:.1f}%"
    ok = (actual_nf == claimed_nf and actual_total == claimed_total)
    flag = "PASS" if ok else "FAIL"
    print(f"  [{flag}] {count} seeds: nf% claim={claimed_nf} actual={actual_nf} | total% claim={claimed_total} actual={actual_total}")

print("\n--- Category aggregation ---")
nf_by_category = Counter()
for r in no_fits:
    f_str = fmt(r["expression"]["leaves"], r["expression"]["gates"], 0, 0)
    nf_by_category[classify(f_str)] += 1
print("  computed counts:")
for cat in ("constant", "single_variable", "wrong_shape"):
    n = nf_by_category[cat]
    print(
        f"    {cat:18s}: {n:3d}  "
        f"({100 * n / len(no_fits):5.1f}% no-fit, {100 * n / total:5.1f}% total)"
    )
check("constant collapse: 541 / 79.8% / 67.6%",
      (541, "79.8%", "67.6%"),
      (nf_by_category["constant"],
       f"{100 * nf_by_category['constant'] / len(no_fits):.1f}%",
       f"{100 * nf_by_category['constant'] / total:.1f}%"))
check("single-variable: 98 / 14.5% / 12.2%",
      (98, "14.5%", "12.2%"),
      (nf_by_category["single_variable"],
       f"{100 * nf_by_category['single_variable'] / len(no_fits):.1f}%",
       f"{100 * nf_by_category['single_variable'] / total:.1f}%"))
check("wrong-shape: 39 / 5.8% / 4.9%",
      (39, "5.8%", "4.9%"),
      (nf_by_category["wrong_shape"],
       f"{100 * nf_by_category['wrong_shape'] / len(no_fits):.1f}%",
       f"{100 * nf_by_category['wrong_shape'] / total:.1f}%"))

print("\n--- 22 seeds containing canonical sub-expression ---")
canon_count = sum(
    c for f, c in nf_formulas.items() if CANONICAL in f and f != CANONICAL
)
canon_classes = sum(1 for f in nf_formulas if CANONICAL in f and f != CANONICAL)
print(f"  classes containing canonical: {canon_classes}")
print(f"  total seeds in those classes: {canon_count}")
check("22 seeds (Observation 4 corrected)", 22, canon_count)
check("10 distinct classes", 10, canon_classes)
check("3.2% of all failures", "3.2%", f"{100 * canon_count / len(no_fits):.1f}%")
check("2.8% of all tuples", "2.8%", f"{100 * canon_count / total:.1f}%")

print("\n--- NaN claims (rules-out section) ---")
restarts_seeds = [r for r in runs if (r.get("nan_restarts") or 0) > 0]
events_seeds = [r for r in runs if (r.get("nan_total_events") or 0) > 0]
nf_with_events = [r for r in no_fits if (r.get("nan_total_events") or 0) > 0]
clean_no_fits = [r for r in no_fits if (r.get("nan_total_events") or 0) == 0]
check("3 of 800 tuples with NaN events", 3, len(events_seeds))
check("all 3 NaN seeds are no-fit", True, all(not r["fit_success"] for r in events_seeds))
check("675 clean no-fit seeds", 675, len(clean_no_fits))
check("0.4% of failures had NaN", "0.4%", f"{100 * len(events_seeds) / len(no_fits):.1f}%")

print("\n--- Combined-share claims ---")
combined = nf_by_category["constant"] + nf_by_category["single_variable"]
combined_pct = f"{100 * combined / len(no_fits):.1f}%"
print(f"  constant + single-variable: {combined} seeds, {combined_pct} of no-fit")
check("constant + single-variable ~ 94.2% combined", "94.2%", combined_pct)

top2 = sorted_nf[0][1] + sorted_nf[1][1]
top2_pct = f"{100 * top2 / len(no_fits):.1f}%"
print(f"  top 2 formulas: {top2} seeds, {top2_pct} of no-fit")
check("top 2 cover 79% of all failures", "79.5%", top2_pct)


# ============================================================================
# PROSE SCAN: catch numeric drift in narrative text outside the data tables.
# ============================================================================
#
# The structural checks above verify that specific named claims match the
# data. But prose can drift independently — e.g. an Observation paragraph
# might keep referring to "14 seeds" after the table was updated to 22.
# This section sweeps the doc for two kinds of issues:
#
#   FACT_ASSERTIONS — for each "key fact" the doc states, we expect any
#                     occurrence of a triggering phrase to also include
#                     the correct number nearby. Mismatches surface as
#                     fact-drift bugs.
#
#   STALE_PATTERNS  — outright-blacklisted patterns from older revisions.
#                     If any appear, they're stale carryovers and should
#                     be replaced.
#
# Both lists are intentionally small and high-signal — better to miss an
# edge case than to drown the report in false positives.

print("\n" + "=" * 70)
print("PROSE SCAN: narrative-text drift")
print("=" * 70)

DOC_PATH = (
    "E:/code/2026/eml-machine-learning-reasearch/"
    "bench_reports/docs/05_failure_modes.md"
)
with open(DOC_PATH, encoding="utf-8") as f:
    doc_text = f.read()
doc_lines = doc_text.splitlines()

# A fact assertion: regex pattern that should ONLY appear with the right
# number nearby. The `expected` field is the number the pattern should
# co-occur with; `context_window` is how many characters around each
# match to scan for the expected value (defaults to 80).
FACT_ASSERTIONS = [
    # (label, anchor_pattern, expected_str)
    # Anchors should only fire on QUANTITATIVE statements about the fact —
    # not categorical references. We require either a percentage or a
    # numeric quantifier in the same window so the assertion bites only
    # when the doc is actually making a numbers-claim about the fact.
    ("near-miss seed count",
     r"near-miss seed",
     "22"),
    ("canonical-form prevalence in failures",
     # Match phrasings like "X% of failures contain the canonical".
     # This is the explicit quantitative claim, not the taxonomy table's
     # categorical mention.
     r"\d+\.?\d?%?\s+of\s+(all\s+)?failures\s+contain.{0,40}canonical",
     "3"),
    ("near-miss class total",
     # Only fire when the doc states the TOTAL class count (e.g. "across
     # 10 distinct formulas" or "10 of the 21 failure formulas"), not
     # when referring to sub-counts like "3 bolded near-miss formulas".
     r"(across\s+\d+\s+(distinct\s+)?(formulas|classes)|\d+\s+of\s+the\s+21)",
     "10"),
    ("constant-collapse share of no-fit",
     r"constant.collapse.{0,40}(of all failures|of no-fit)",
     "79.8"),
    ("combined dominant-failure share",
     # Only fire on quantitative claims — require the share number to be
     # in the same anchor phrase, not just the categorical pairing.
     r"constant-collapse and single-variable[^.]{0,80}\d+\.?\d?%",
     "94.2"),
    ("clean no-fit count",
     r"clean.{0,20}no.fit",
     "675"),
    ("NaN-affected tuple count",
     # Quantitative anchor: "X of N tuples had NaN" / "X of 800 tuples".
     r"\d+\s+of\s+\d+\s+tuples?.{0,30}(NaN|nan)",
     "3"),
]

# Stale pattern blacklist — these specific tokens are from older revisions
# and should not appear in the current doc. Each entry is a regex; matches
# are reported with line numbers so you can grep-fix them.
STALE_PATTERNS = [
    # Old near-miss count from before the cross-reference correction.
    (r"\b14\s+seeds?\b(?!\s*\(across)", "stale near-miss count (was 14, now 22)"),
    (r"\bthese 14\b", "stale '14 seeds' reference"),
    (r"\bthe 14 near-miss\b", "stale '14 near-miss' reference"),
    # Old aggregated-category counts (pre-cross-reference).
    (r"\b539\s+(seeds?\s+)?(constant|collapse)", "stale constant-collapse count (was 539, now 541)"),
    (r"\b94\s+single", "stale single-variable count (was 94, now 98)"),
    (r"\b45\s+(seeds?\s+)?wrong", "stale wrong-shape count (was 45, now 39)"),
    # Old percentages.
    (r"~\s*93%\s+(combined|of)", "stale combined-share '93%' (now 94.2%)"),
    (r"\b79\.5%\s+\|\s+67\.4%", "stale constant-collapse percentage row"),
    # Old canonical-substring shares.
    (r"\b2\.1%\s+of\s+(all\s+)?failures", "stale canonical-substring share (was 2.1%, now 3.2%)"),
    (r"\b1\.8%\s+of\s+(all\s+)?tuples", "stale canonical-substring share (was 1.8%, now 2.8%)"),
    # Old "3 distinct formulas" framing for canonical-substring.
    (r"\b3\s+(distinct\s+)?(formulas|classes)\s+(\(14|.*canonical)", "stale '3 formulas' canonical-substring framing"),
]

prose_failures = 0
print("\n--- Fact assertions (key statements must include correct numbers) ---")
for label, pattern, expected in FACT_ASSERTIONS:
    matches = list(re.finditer(pattern, doc_text, re.IGNORECASE))
    if not matches:
        # No occurrence of the anchor phrase — skip silently.
        # Could mean the doc was reorganized; not a failure.
        continue
    bad = []
    for match in matches:
        # Look for `expected` within ±120 chars of the anchor.
        start = max(0, match.start() - 120)
        end = min(len(doc_text), match.end() + 120)
        window = doc_text[start:end]
        if expected not in window:
            line_no = doc_text.count("\n", 0, match.start()) + 1
            bad.append((line_no, doc_lines[line_no - 1].strip()))
    if bad:
        prose_failures += 1
        print(f"  [FAIL] {label}: expected '{expected}' nearby")
        for ln, text in bad:
            snippet = (text[:100] + "...") if len(text) > 100 else text
            print(f"         line {ln}: {snippet}")
    else:
        print(f"  [PASS] {label}: all {len(matches)} occurrences include '{expected}'")

print("\n--- Stale-pattern blacklist (these phrasings should not appear) ---")
stale_found = 0
for pattern, msg in STALE_PATTERNS:
    for match in re.finditer(pattern, doc_text):
        line_no = doc_text.count("\n", 0, match.start()) + 1
        snippet = doc_lines[line_no - 1].strip()
        if len(snippet) > 100:
            snippet = snippet[:100] + "..."
        print(f"  [FAIL] {msg}")
        print(f"         line {line_no}: {snippet}")
        stale_found += 1
        prose_failures += 1
if stale_found == 0:
    print("  [PASS] no stale phrasings found in the prose")

print("\n" + "=" * 70)
if prose_failures == 0:
    print("PROSE SCAN: clean")
else:
    print(f"PROSE SCAN: {prose_failures} issue(s) — fix and re-run")
print("=" * 70)
