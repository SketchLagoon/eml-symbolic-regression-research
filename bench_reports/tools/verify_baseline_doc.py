"""Validate every numeric claim in docs/01_baseline.md against artifacts on file."""
import json
import glob
import os
from collections import defaultdict

BENCH = r"E:/code/2026/eml-machine-learning-reasearch/bench_reports"


def load_metrics(stage_dir):
    """Find and load the metrics JSON in a stage dir."""
    matches = glob.glob(os.path.join(BENCH, stage_dir, "*metrics*.json"))
    if not matches:
        return None
    return json.load(open(matches[0]))


def stats(m):
    """Compute per-strategy fit counts and NaN/restart aggregates."""
    by = defaultdict(lambda: {"n": 0, "fit": 0})
    s137 = None
    nan_seeds = 0
    nan_max_skips = 0
    nan_restart_seeds = 0
    total_restarts = 0
    restarted_and_fit = 0
    for r in m["runs"]:
        s = by[r["strategy"]]
        s["n"] += 1
        if r["fit_success"]:
            s["fit"] += 1
        if r["seed"] == 137 and r["strategy"] == "biased":
            s137 = r
        skips = r.get("nan_skips") or 0
        total_evts = r.get("nan_total_events")
        restarts = r.get("nan_restarts") or 0
        had_nan = (total_evts is not None and total_evts > 0) or (
            total_evts is None and skips > 0
        )
        if had_nan:
            nan_seeds += 1
        nan_max_skips = max(nan_max_skips, skips)
        if restarts > 0:
            nan_restart_seeds += 1
            total_restarts += restarts
            if r["fit_success"]:
                restarted_and_fit += 1
    return by, s137, nan_seeds, nan_max_skips, nan_restart_seeds, total_restarts, restarted_and_fit


COUNTERS = {"pass": 0, "fail": 0}


def check(label, expected, actual):
    ok = expected == actual
    flag = "OK " if ok else "BAD"
    if ok:
        COUNTERS["pass"] += 1
    else:
        COUNTERS["fail"] += 1
    print(f"  [{flag}] {label}: doc={expected!r}  actual={actual!r}")
    return ok


def section(title):
    print()
    print("=" * 72)
    print(title)
    print("=" * 72)


# ===== d2 =====
section("d2 baseline (grid_d2_stage1_perseed/)")
m = load_metrics("grid_d2_stage1_perseed")
if m is None:
    print("  ERROR: metrics file not found")
else:
    by, s137, nan_s, nan_max, *_ = stats(m)
    check("biased fit count = 200", 200, by["biased"]["fit"])
    check("uniform fit count = 200", 200, by["uniform"]["fit"])
    check("xy_biased fit count = 200", 200, by["xy_biased"]["fit"])
    check("random_hot fit count = 199", 199, by["random_hot"]["fit"])
    total = sum(d["fit"] for d in by.values())
    check("total fit count = 799", 799, total)

# ===== d3 =====
section("d3 baseline (grid_d3_stage1_perseed/)")
m = load_metrics("grid_d3_stage1_perseed")
if m is None:
    print("  ERROR: metrics file not found")
else:
    by, s137, nan_s, nan_max, *_ = stats(m)
    check("biased = 17", 17, by["biased"]["fit"])
    check("uniform = 15", 15, by["uniform"]["fit"])
    check("xy_biased = 19", 19, by["xy_biased"]["fit"])
    check("random_hot = 71", 71, by["random_hot"]["fit"])
    check("total = 122", 122, sum(d["fit"] for d in by.values()))
    check("NaN seeds = 1", 1, nan_s)
    check("max nan_skips = 42", 42, nan_max)
    check(
        "seed 137 snap_rmse = 4.780076e-16",
        "4.780076e-16",
        f"{s137['snap_rmse']:.6e}" if s137 else None,
    )
    check(
        "seed 137 hardening_iter = 6001",
        6001,
        s137["hardening_iter"] if s137 else None,
    )
    check(
        "seed 137 fit_success = True",
        True,
        s137["fit_success"] if s137 else None,
    )

# ===== d4 =====
section("d4 baseline (grid_d4_stage1_perseed/)")
m = load_metrics("grid_d4_stage1_perseed")
if m is None:
    print("  ERROR: metrics file not found")
else:
    by, s137, nan_s, nan_max, *_ = stats(m)
    check("biased = 24", 24, by["biased"]["fit"])
    check("uniform = 34", 34, by["uniform"]["fit"])
    check("xy_biased = 42", 42, by["xy_biased"]["fit"])
    check("random_hot = 78", 78, by["random_hot"]["fit"])
    check("total = 178", 178, sum(d["fit"] for d in by.values()))
    check("NaN seeds = 35", 35, nan_s)
    check("max nan_skips = 49", 49, nan_max)
    check(
        "seed 137 snap_rmse = 6.366122e-17",
        "6.366122e-17",
        f"{s137['snap_rmse']:.6e}" if s137 else None,
    )
    check(
        "seed 137 hardening_iter = 5599",
        5599,
        s137["hardening_iter"] if s137 else None,
    )

# ===== d5 =====
section("d5 baseline (grid_d5_stage1_perseed/)")
m = load_metrics("grid_d5_stage1_perseed")
if m is None:
    print("  ERROR: metrics file not found")
else:
    by, s137, nan_s, nan_max, *_ = stats(m)
    check("biased = 0", 0, by["biased"]["fit"])
    check("uniform = 0", 0, by["uniform"]["fit"])
    check("xy_biased = 0", 0, by["xy_biased"]["fit"])
    check("random_hot = 3", 3, by["random_hot"]["fit"])
    check("total = 3", 3, sum(d["fit"] for d in by.values()))
    rh_nan = sum(
        1
        for r in m["runs"]
        if r["strategy"] == "random_hot"
        and ((r.get("nan_total_events") or 0) > 0 or (r.get("nan_skips") or 0) > 0)
    )
    check("random_hot NaN seeds = 99", 99, rh_nan)
    check("max nan_skips = 49", 49, nan_max)

# ===== d6 =====
section("d6 baseline (grid_d6_stage1_perseed/)")
m = load_metrics("grid_d6_stage1_perseed")
if m is None:
    print("  ERROR: metrics file not found")
else:
    by, s137, nan_s, nan_max, restart_seeds, total_restarts, restarted_and_fit = stats(m)
    for st in ["biased", "uniform", "xy_biased", "random_hot"]:
        check(f"{st} = 0", 0, by[st]["fit"])
    check("total = 0", 0, sum(d["fit"] for d in by.values()))

    rh_runs = [r for r in m["runs"] if r["strategy"] == "random_hot"]
    rh_nan = sum(1 for r in rh_runs if (r.get("nan_total_events") or 0) > 0)
    check("random_hot NaN seeds = 182", 182, rh_nan)
    rh_restarts = sum(1 for r in rh_runs if (r.get("nan_restarts") or 0) > 0)
    check("random_hot restarted seeds = 181", 181, rh_restarts)
    rh_total = sum((r.get("nan_restarts") or 0) for r in rh_runs)
    check("random_hot total restarts = 25437", 25437, rh_total)
    rh_restart_counts = sorted(
        [r["nan_restarts"] for r in rh_runs if (r.get("nan_restarts") or 0) > 0]
    )
    if rh_restart_counts:
        median = rh_restart_counts[len(rh_restart_counts) // 2]
        check("random_hot median restarts = 142", 142, median)
    rh_restart_and_fit = sum(
        1
        for r in rh_runs
        if (r.get("nan_restarts") or 0) > 0 and r["fit_success"]
    )
    check("random_hot restarted_and_fit = 0", 0, rh_restart_and_fit)

# ===== d4 reproducibility =====
section("d4 reproducibility (grid_d4_stage1_perseed_run2/)")
m1 = load_metrics("grid_d4_stage1_perseed")
m2 = load_metrics("grid_d4_stage1_perseed_run2")
if not (m1 and m2):
    print("  ERROR: one or both metrics files not found")
else:
    r1 = {(r["seed"], r["strategy"]): r for r in m1["runs"]}
    r2 = {(r["seed"], r["strategy"]): r for r in m2["runs"]}
    fit1 = {k for k, r in r1.items() if r["fit_success"]}
    fit2 = {k for k, r in r2.items() if r["fit_success"]}
    check("Same set of fit tuples", True, fit1 == fit2)
    jacc = len(fit1 & fit2) / len(fit1 | fit2) if (fit1 | fit2) else 1.0
    check("Jaccard = 1.000", 1.0, jacc)
    diffs = []
    fields = [
        "snap_mse",
        "snap_rmse",
        "snap_max_real",
        "snap_max_imag",
        "fit_success",
        "symbol_success",
        "hardening_iter",
        "converged_at_iter",
        "gen_mse",
    ]
    for k in r1:
        a, b = r1[k], r2[k]
        for f in fields:
            if a.get(f) != b.get(f):
                diffs.append((k, f, a.get(f), b.get(f)))
    check("All 800 tuples bit-identical on shared fields", 0, len(diffs))
    if diffs:
        for k, f, va, vb in diffs[:3]:
            print(f"     {k} {f}: {va} vs {vb}")

# ===== Bug history =====
section("Bug history claims (archived buggy runs)")

m = load_metrics("grid_d2_stage1")
if m is None:
    print("  WARN: grid_d2_stage1 not found at top level (might be in _archive_buggy_runs/)")
    m = load_metrics("_archive_buggy_runs/grid_d2_stage1")
if m is None:
    print("  ERROR: grid_d2_stage1 metrics not found anywhere")
else:
    by, _, *_ = stats(m)
    check("buggy d2 total = 759", 759, sum(d["fit"] for d in by.values()))
    check("buggy d2 random_hot = 165", 165, by["random_hot"]["fit"])

m = load_metrics("grid_d3_stage1_v2")
if m is None:
    m = load_metrics("_archive_buggy_runs/grid_d3_stage1_v2")
if m is None:
    print("  ERROR: grid_d3_stage1_v2 metrics not found")
else:
    by, _, *_ = stats(m)
    check("buggy d3_v2 total = 52", 52, sum(d["fit"] for d in by.values()))
    check("buggy d3_v2 biased = 1", 1, by["biased"]["fit"])

m = load_metrics("v17_d3_seed137_S1")
if m is None:
    m = load_metrics("_archive_buggy_runs/v17_d3_seed137_S1")
if m is None:
    print("  ERROR: v17_d3_seed137_S1 metrics not found")
else:
    runs = m["runs"]
    if runs:
        r = runs[0]
        rmse_round = round(r["snap_rmse"], 3)
        check("pre-fix S=1 d3 seed 137 snap_rmse = 3.205", 3.205, rmse_round)

# ===== File references =====
section("Files referenced in docs/01_baseline.md")
file_refs = [
    "grid_d2_stage1_perseed",
    "grid_d3_stage1_perseed",
    "grid_d4_stage1_perseed",
    "grid_d4_stage1_perseed_run2",
    "grid_d5_stage1_perseed",
    "grid_d6_stage1_perseed",
    "infrastructure/v17_validate.py",
    "infrastructure/v17_parity_gate.py",
    "v17_parity_gate_fixed.log",
    "infrastructure/v17_validate_position.py",
    "_archive_buggy_runs",
]
for f in file_refs:
    p = os.path.join(BENCH, f)
    exists = os.path.exists(p)
    flag = "OK " if exists else "BAD"
    if exists:
        COUNTERS["pass"] += 1
    else:
        COUNTERS["fail"] += 1
    print(f"  [{flag}] {f}: {'exists' if exists else 'MISSING'}")

print()
print("=" * 72)
print(f"SUMMARY: {COUNTERS['pass']} passed, {COUNTERS['fail']} failed")
print("=" * 72)
