"""
Diagnostic 3: d4 canonical-form gate topology.

Investigates why the iter-7100 single-shock at d4 (Ablation 7 Run 1)
returned a NEGATIVE result (Δ = −23 fit-success seeds vs d4 baseline).
The d3 mechanism's premise was: failure-mode seeds at d3 have a
parameter state that is canonical-compatible *except* the root.right
gate (stuck in "use"). Forcing root.right to bypass at iter 7100 flips
that one bit and rescues them. At d4, the same intervention is harmful
— this script characterizes d4's gate topology to surface why.

Step structure (see SPEC.md):
  0. Sanity-check the gate-index convention against d3 baseline. If the
     check fails, abort — the diagnostic cannot proceed with a wrong
     convention. This is the first action by design.
  1. Identify d4 canonical form(s) from grid_d4_stage1_perseed/.
  2. Characterize joint root-gate distribution at d4 (fit vs no-fit).
  3. Identify the dominant stuck gate at d4 failure modes.
  4. (Optional, see SPEC) Inspect the 23 lost seeds — may be inconclusive
     due to restore_seed artifact; not run by default.

Usage:
  python analyze.py                # Step 0 + Step 1 only (decision-pause)
  python analyze.py --through 3    # Step 0 through Step 3
  python analyze.py --step 4       # Step 4 only (after Steps 1-3 reviewed)

The script reads existing campaign baseline metrics; no new training runs.
"""
import argparse
import glob
import json
import os
import re
import statistics
import sys
from collections import Counter

DEPTH_D3 = 3
DEPTH_D4 = 4
LEAF_NAMES = ("1", "x", "y")
CANONICAL_D3 = "exp(e − log(exp(y) − log(x)))"

D3_BASELINE_GLOB = (
    r"E:\code\2026\eml-machine-learning-reasearch\bench_reports"
    r"\grid_d3_stage1_expr\*_metrics_*.json"
)
D4_BASELINE_GLOB = (
    r"E:\code\2026\eml-machine-learning-reasearch\bench_reports"
    r"\grid_d4_stage1_perseed\*_metrics_*.json"
)
D4_OVERRIDE_GLOB = (
    r"E:\code\2026\eml-machine-learning-reasearch\bench_reports"
    r"\grid_d4_ablation_force_root_right_1iter_at7100\*_metrics_*.json"
)


# ─── Snap helpers (same convention as diagnostic_01) ──────────────────


def gate_flat(level: int, pos: int, depth: int) -> int:
    """Trainer's flat-index convention: levels indexed from root (0) down,
    with `gates[]` ordered so the root is the LAST entry. For depth d, root
    is at gate_flat(0, 0, d) = n_internal - 1 = 2^d - 2."""
    return (1 << depth) - (1 << (level + 1)) + pos


def snap_leaf(leaf):
    if leaf["confident"]:
        return leaf["choice"]
    return LEAF_NAMES[max(range(3), key=lambda i: leaf["probs"][i])]


def snap_gate(g, side):
    v = g[side]
    return int(v) if g["confident"] else (1 if v > 0.5 else 0)


def fmt(leaves, gates, level, pos, depth):
    """Snap-to-formula representation. Walks the tree top-down, replacing
    bypassed inputs with `1` and recursing into used inputs."""
    if level == depth:
        return snap_leaf(leaves[pos])
    g = gates[gate_flat(level, pos, depth)]
    L = "1" if snap_gate(g, "left") == 1 else fmt(leaves, gates, level + 1, 2 * pos, depth)
    R = "1" if snap_gate(g, "right") == 1 else fmt(leaves, gates, level + 1, 2 * pos + 1, depth)
    if L == "1" and R == "1":
        return "e"
    if L == "1":
        return f"e − log({R})"
    if R == "1":
        return f"exp({L})"
    return f"exp({L}) − log({R})"


def load_latest(path_glob: str):
    matches = sorted(glob.glob(path_glob))
    if not matches:
        raise SystemExit(f"ERROR: no metrics file matched {path_glob!r}")
    with open(matches[-1]) as f:
        return json.load(f)


# ─── .pt-file expression loader (mirrors extract_expression_batched) ──


SNAP_THRESHOLD = 0.01  # matches the trainer's default --snap-threshold


def expression_from_pt(pt_path: str, depth: int) -> dict:
    """Reconstruct the JSON 'expression' dict from a .pt state-dict file.
    Mirrors the trainer's extract_expression_batched (tree_prototype_torch
    _v17_batched.py:596-650): softmax over leaf_logits, sigmoid over
    blend_logits, snap threshold 0.01 for confident classification."""
    import torch  # local import — only needed for .pt loading
    state = torch.load(pt_path, weights_only=True, map_location="cpu")
    leaf_logits = state["leaf_logits"]
    blend_logits = state["blend_logits"]
    leaf_p = torch.softmax(leaf_logits, dim=1).numpy()
    gate_p = torch.sigmoid(blend_logits).numpy()
    n_leaves = leaf_logits.shape[0]
    n_internal = blend_logits.shape[0]

    leaves = []
    for i in range(n_leaves):
        row = leaf_p[i]
        max_p = float(row.max())
        max_idx = int(row.argmax())
        if max_p >= 1.0 - SNAP_THRESHOLD:
            leaves.append({"choice": LEAF_NAMES[max_idx], "confident": True})
        else:
            leaves.append({
                "choice": None,
                "confident": False,
                "probs": [float(row[0]), float(row[1]), float(row[2])],
            })

    gates = []
    for i in range(n_internal):
        l, r = float(gate_p[i, 0]), float(gate_p[i, 1])
        l_conf = (l <= SNAP_THRESHOLD) or (l >= 1.0 - SNAP_THRESHOLD)
        r_conf = (r <= SNAP_THRESHOLD) or (r >= 1.0 - SNAP_THRESHOLD)
        if l_conf and r_conf:
            gates.append({"left": int(l > 0.5), "right": int(r > 0.5), "confident": True})
        else:
            gates.append({"left": l, "right": r, "confident": False})

    return {"depth": depth, "leaves": leaves, "gates": gates}


# Filename pattern: <prefix>_run<NNN>_seed<S>_<strategy>_<timestamp>.pt
# Strategies are a known closed set. Timestamp is YYYYMMDD-HHMMSS.
_PT_FILENAME = re.compile(
    r"_seed(\d+)_(biased|uniform|xy_biased|random_hot)_\d{8}-\d{6}\.pt$"
)


def augment_with_expressions(metrics: dict, run_dir: str, depth: int) -> dict:
    """In-place: for each run in `metrics` lacking an 'expression' field,
    load the corresponding .pt and reconstruct the expression dict.
    Required for older baseline runs (e.g. grid_d4_stage1_perseed/) saved
    before per-seed expression export was added to the trainer."""
    needed = [r for r in metrics["runs"] if "expression" not in r]
    if not needed:
        return metrics

    pt_files = glob.glob(os.path.join(run_dir, "*.pt"))
    pt_map: dict[tuple[int, str], str] = {}
    for path in pt_files:
        m = _PT_FILENAME.search(path)
        if m:
            pt_map[(int(m.group(1)), m.group(2))] = path

    missing = []
    for r in needed:
        key = (r["seed"], r["strategy"])
        if key not in pt_map:
            missing.append(key)
            continue
        r["expression"] = expression_from_pt(pt_map[key], depth)
    if missing:
        raise SystemExit(
            f"ERROR: no .pt found for {len(missing)} runs in {run_dir}: "
            f"first few = {missing[:5]}"
        )
    return metrics


def schema_cross_check():
    """Sanity-check the .pt reconstruction by comparing it against the
    JSON 'expression' field on a d3 fit-success seed (where both are
    available). If they don't match, the .pt loading logic has a bug or
    has drifted from the trainer; abort before running the d4 analysis."""
    print()
    print("=" * 72)
    print("Step 0.5: .pt reconstruction cross-check vs JSON expression at d3")
    print("=" * 72)
    m = load_latest(D3_BASELINE_GLOB)
    fit = [r for r in m["runs"] if r["fit_success"]]
    if not fit:
        raise SystemExit("ABORT: no d3 fit-success seed for cross-check.")
    sample = fit[0]
    json_expr = sample["expression"]
    seed = sample["seed"]
    strategy = sample["strategy"]

    d3_run_dir = os.path.dirname(sorted(glob.glob(D3_BASELINE_GLOB))[-1])
    pt_glob = os.path.join(d3_run_dir, f"*_seed{seed}_{strategy}_*.pt")
    pt_matches = glob.glob(pt_glob)
    if not pt_matches:
        raise SystemExit(f"ABORT: no .pt at {pt_glob} for cross-check.")
    pt_path = pt_matches[0]
    pt_expr = expression_from_pt(pt_path, DEPTH_D3)

    # Compare: same depth, same number of leaves and gates, structurally
    # equivalent snap. We compare the snapped-formula form (which is what
    # the diagnostic ultimately uses) — softer than byte-identical match
    # but the right semantic.
    json_form = fmt(json_expr["leaves"], json_expr["gates"], 0, 0, DEPTH_D3)
    pt_form = fmt(pt_expr["leaves"], pt_expr["gates"], 0, 0, DEPTH_D3)
    print(f"  Sample: seed={seed} ({strategy})")
    print(f"  JSON snapped form: {json_form}")
    print(f"  .pt  snapped form: {pt_form}")
    if json_form != pt_form:
        raise SystemExit(
            f"\nABORT: schema cross-check FAILED. .pt reconstruction "
            f"produces a different snapped form than the JSON expression "
            f"on the same seed. The .pt loading logic is wrong or has "
            f"drifted from the trainer's extract_expression_batched."
        )
    print(f"  ✓ Cross-check passed (.pt reconstruction matches JSON expression)")


def gate_label(d, k):
    """Human label for gate index k at depth d. Levels indexed from root.
    Returns 'L<level>p<pos>' (e.g., L0p0 = root, L1p0/L1p1 = root's two
    level-1 children, etc.). The 'right input of gate L0p0' is what the
    campaign calls 'root.right'."""
    n_internal = (1 << d) - 1
    # Convert flat index k back to (level, pos).
    for level in range(d):
        n_at_level = 1 << level
        first_idx = (1 << d) - (1 << (level + 1))
        if first_idx <= k < first_idx + n_at_level:
            return f"L{level}p{k - first_idx}"
    return f"k{k}"


# ─── Step 0: sanity check ────────────────────────────────────────────


def step0():
    print("=" * 72)
    print("Step 0: Sanity-check gate-index convention against d3 baseline")
    print("=" * 72)
    m = load_latest(D3_BASELINE_GLOB)
    fit = [r for r in m["runs"] if r["fit_success"]]
    if not fit:
        raise SystemExit("ABORT: no d3 fit-success seeds — convention check impossible.")

    rrs = [r["expression"]["gates"][-1]["right"] for r in fit]
    n_above = sum(1 for v in rrs if v > 0.5)
    pct = 100 * n_above / len(fit)
    print(f"  d3 fit-success seeds:                          {len(fit)}")
    print(f"  gates[root_idx]['right'] > 0.5 (bypass-leaning): {n_above}/{len(fit)} ({pct:.1f}%)")
    print(f"  range:  min={min(rrs):.4f}  median={statistics.median(rrs):.4f}  max={max(rrs):.4f}")

    # Spot-check one seed's snapped form is canonical d3.
    sample = fit[0]
    sample_form = fmt(
        sample["expression"]["leaves"],
        sample["expression"]["gates"],
        0, 0, DEPTH_D3,
    )
    print(f"  Spot-check: snap-to-formula on seed {sample['seed']} ({sample['strategy']})")
    print(f"    snapped: {sample_form}")
    print(f"    expected: {CANONICAL_D3}")
    spot_ok = sample_form == CANONICAL_D3

    if pct < 90.0:
        raise SystemExit(
            f"\nABORT: Convention check FAILED. Expected ≥90% of d3 fit-success "
            f"seeds to have gates[root_idx]['right'] > 0.5; got {pct:.1f}%.\n"
            f"This strongly suggests the gate-index assumption in this script "
            f"is wrong, OR the saved expression schema has changed since the "
            f"convention was last validated. The diagnostic cannot proceed."
        )
    if not spot_ok:
        raise SystemExit(
            f"\nABORT: Snap-to-formula spot-check FAILED. d3 fit-success "
            f"seed {sample['seed']} ({sample['strategy']}) snapped to:\n"
            f"  {sample_form}\nbut expected:\n  {CANONICAL_D3}\n"
            f"The fmt() walk or LEAF_NAMES convention may be inconsistent "
            f"with the saved schema. The diagnostic cannot proceed."
        )

    print(f"  ✓ Convention check passed ({pct:.1f}% bypass-leaning + snap matches canonical)")


# ─── Step 1: identify d4 canonical form(s) ────────────────────────────


def step1():
    print()
    print("=" * 72)
    print("Step 1: d4 canonical form(s) — symbolic equivalence among fit-success")
    print("=" * 72)
    m = load_latest(D4_BASELINE_GLOB)
    d4_run_dir = os.path.dirname(sorted(glob.glob(D4_BASELINE_GLOB))[-1])
    augment_with_expressions(m, d4_run_dir, DEPTH_D4)
    fit = [r for r in m["runs"] if r["fit_success"]]
    nofit = [r for r in m["runs"] if not r["fit_success"]]
    print(f"  d4 baseline:           {m['n_total']} tuples ({len(fit)} fit, {len(nofit)} no-fit)")
    print(f"  d4 fit-success rate:   {len(fit)}/{m['n_total']} = {100*len(fit)/m['n_total']:.2f}%")

    groups = Counter()
    seed_to_form = {}  # (seed, strategy) -> form string
    for r in fit:
        e = r["expression"]
        f = fmt(e["leaves"], e["gates"], 0, 0, DEPTH_D4)
        groups[f] += 1
        seed_to_form[(r["seed"], r["strategy"])] = f

    print()
    print(f"  Distinct snapped forms among fit-success: {len(groups)}")
    print(f"  Top forms (count, snap):")
    for form, c in groups.most_common(8):
        share = 100 * c / len(fit)
        truncated = form if len(form) <= 90 else form[:87] + "..."
        print(f"    {c:>4}× ({share:>5.1f}%)  {truncated}")

    modal_form, modal_count = groups.most_common(1)[0]
    modal_share = 100 * modal_count / len(fit)
    print()
    print(f"  Modal form share: {modal_count}/{len(fit)} = {modal_share:.1f}%")

    modal_seeds = [r for r in fit if seed_to_form[(r["seed"], r["strategy"])] == modal_form]

    # Root-gate state of modal-form seeds — the question H1 asks
    print()
    print(f"  Root-gate state across modal-form seeds (n={len(modal_seeds)}):")
    rl = [r["expression"]["gates"][-1]["left"] for r in modal_seeds]
    rr = [r["expression"]["gates"][-1]["right"] for r in modal_seeds]
    print(f"    root.left  median={statistics.median(rl):.4f}  → {'BYPASS' if statistics.median(rl) > 0.5 else 'use'}")
    print(f"    root.right median={statistics.median(rr):.4f}  → {'BYPASS' if statistics.median(rr) > 0.5 else 'use'}")
    n_rl_bypass = sum(1 for v in rl if v > 0.5)
    n_rr_bypass = sum(1 for v in rr if v > 0.5)
    print(f"    root.left bypass-leaning:  {n_rl_bypass}/{len(modal_seeds)} ({100*n_rl_bypass/len(modal_seeds):.1f}%)")
    print(f"    root.right bypass-leaning: {n_rr_bypass}/{len(modal_seeds)} ({100*n_rr_bypass/len(modal_seeds):.1f}%)")

    # H1 verdict
    print()
    print("  H1 (\"d4 canonical has root.right at use, opposite of d3\"):")
    if 100 * n_rr_bypass / len(modal_seeds) >= 90:
        print("    → REJECTED. d4 canonical has root.right at BYPASS (≥90% bypass-leaning).")
        print("    → The d3-tuned intervention should NOT have hurt d4 canonical seeds via this mechanism.")
        print("    → Investigate: why was Run 1 negative if root.right bypass IS the canonical state?")
    elif 100 * n_rr_bypass / len(modal_seeds) <= 10:
        print("    → CONFIRMED. d4 canonical has root.right at USE (≤10% bypass-leaning).")
        print("    → The d3-tuned intervention destroys d4-canonical-bound seeds — direct mechanism for the negative result.")
    else:
        print("    → AMBIGUOUS. Modal-form seeds have a transitional root.right state.")
        print("    → Step 3's per-gate analysis becomes more important.")

    return m, modal_form, modal_seeds, groups


# ─── Step 2: joint root-gate distribution ────────────────────────────


def step2(d4_metrics):
    print()
    print("=" * 72)
    print("Step 2: Joint root-gate distribution at d4 (fit vs no-fit)")
    print("=" * 72)
    fit = [r for r in d4_metrics["runs"] if r["fit_success"]]
    nofit = [r for r in d4_metrics["runs"] if not r["fit_success"]]

    def cell(r):
        g = r["expression"]["gates"][-1]
        l = "B" if g["left"] > 0.5 else "u"
        rr = "B" if g["right"] > 0.5 else "u"
        return f"({l},{rr})"

    fit_dist = Counter(cell(r) for r in fit)
    nofit_dist = Counter(cell(r) for r in nofit)

    print("  Cell format: (root.left, root.right) where B=bypass-leaning, u=use-leaning.")
    print(f"  {'cell':>10}  {'fit-success':>16}  {'no-fit':>16}")
    for c in ["(u,u)", "(u,B)", "(B,u)", "(B,B)"]:
        fc = fit_dist.get(c, 0)
        nc = nofit_dist.get(c, 0)
        fpct = 100 * fc / len(fit) if fit else 0
        npct = 100 * nc / len(nofit) if nofit else 0
        print(f"  {c:>10}  {fc:>5} ({fpct:>5.1f}%)   {nc:>5} ({npct:>5.1f}%)")


# ─── Step 3: dominant stuck gate at d4 failure modes ──────────────────


def step3(d4_metrics, modal_seeds):
    print()
    print("=" * 72)
    print("Step 3: Dominant stuck gate at d4 failure modes")
    print("=" * 72)
    nofit = [r for r in d4_metrics["runs"] if not r["fit_success"]]
    if not modal_seeds:
        print("  Skipped: no modal canonical seeds available from Step 1.")
        return

    n_internal = (1 << DEPTH_D4) - 1  # 15 for d4

    # Reference gate pattern: take a sample modal-form seed and snap each gate.
    ref = modal_seeds[0]
    ref_gates = ref["expression"]["gates"]
    ref_pattern = []  # list of (left_snap, right_snap) per gate index
    for k in range(n_internal):
        g = ref_gates[k]
        ref_pattern.append((snap_gate(g, "left"), snap_gate(g, "right")))

    # For each gate, count how many no-fit seeds differ from canonical at left or right.
    # We tally per-side mismatches separately because that's the actionable unit
    # (an intervention forces ONE side of ONE gate, not the joint).
    diff_left = [0] * n_internal
    diff_right = [0] * n_internal
    for r in nofit:
        gs = r["expression"]["gates"]
        for k in range(n_internal):
            cl = snap_gate(gs[k], "left")
            cr = snap_gate(gs[k], "right")
            if cl != ref_pattern[k][0]:
                diff_left[k] += 1
            if cr != ref_pattern[k][1]:
                diff_right[k] += 1

    # Rank gate-sides by mismatch frequency. The intervention candidate is
    # the side with the highest mismatch rate.
    rows = []
    for k in range(n_internal):
        rows.append((f"gates[{k}].{gate_label(DEPTH_D4, k)}.left", diff_left[k], 100 * diff_left[k] / len(nofit), ref_pattern[k][0]))
        rows.append((f"gates[{k}].{gate_label(DEPTH_D4, k)}.right", diff_right[k], 100 * diff_right[k] / len(nofit), ref_pattern[k][1]))
    rows.sort(key=lambda x: -x[1])

    print(f"  Reference: {len(modal_seeds)} modal-form seeds (full gate pattern from sample seed {ref['seed']} {ref['strategy']})")
    print(f"  No-fit population: {len(nofit)} tuples")
    print()
    print(f"  Top 10 gate-sides by mismatch frequency vs canonical:")
    print(f"  {'rank':>4}  {'gate-side':<28}  {'#mismatch':>10}  {'pct':>6}  {'canonical':>10}")
    for i, (lbl, n, pct, ref_state) in enumerate(rows[:10], 1):
        ref_str = "BYPASS" if ref_state == 1 else "use"
        print(f"  {i:>4}  {lbl:<28}  {n:>5}/{len(nofit):>4}  {pct:>5.1f}%  {ref_str:>10}")

    # Identify dominant
    print()
    if rows[0][2] >= 50:
        print(f"  → Dominant stuck gate-side: {rows[0][0]} ({rows[0][2]:.1f}% of no-fit seeds)")
        print(f"    Canonical state: {('BYPASS' if rows[0][3] == 1 else 'use')}.")
        print(f"    Intervention candidate: force this side at iter 7100 to its canonical state.")
    elif rows[0][2] >= 30:
        print(f"  → Multiple candidate stuck gates (top: {rows[0][0]} at {rows[0][2]:.1f}%).")
        print(f"    No single dominant gate; multi-gate intervention may be needed.")
    else:
        print(f"  → No dominant stuck gate (top: {rows[0][0]} at only {rows[0][2]:.1f}%).")
        print(f"    d4 failure modes are heterogeneous; single-gate forcing won't transfer the d3 mechanism.")


# ─── Main ─────────────────────────────────────────────────────────────


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--through", type=int, default=1, help="run steps 0..N (default 1 = sanity + Step 1 only)")
    parser.add_argument("--step", type=int, default=None, help="run a specific step only (1, 2, 3)")
    args = parser.parse_args()

    # Step 0 always runs first.
    step0()
    schema_cross_check()

    if args.step is not None:
        if args.step == 1:
            step1()
        elif args.step in (2, 3):
            d4_metrics = load_latest(D4_BASELINE_GLOB)
            _, _, modal_seeds, _ = step1() if args.step == 3 else (None, None, [], None)
            if args.step == 2:
                step2(d4_metrics)
            else:
                step3(d4_metrics, modal_seeds)
        else:
            raise SystemExit(f"--step {args.step} not implemented (valid: 1, 2, 3)")
        return

    # Default: --through N (Step 0 already done)
    if args.through >= 1:
        d4_metrics, modal_form, modal_seeds, groups = step1()
    if args.through >= 2:
        step2(d4_metrics)
    if args.through >= 3:
        step3(d4_metrics, modal_seeds)


if __name__ == "__main__":
    main()
