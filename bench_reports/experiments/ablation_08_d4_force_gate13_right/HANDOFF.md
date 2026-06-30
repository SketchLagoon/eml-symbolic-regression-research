# Ablation 8 — session handoff / kickoff note

> **Transient file.** This is a re-entry note written 2026-05-06 to let the
> working session compact its context cleanly. It is **superseded by
> `SPEC.md`** once Track D (below) is done — delete it then. Until then it
> is the single source of truth for "what Ablation 8 is and what's been
> decided." The experiment directory itself is permanent; this file is not.

## One-line status

Ablation 8 is **defined and unblocked but not started.** No trainer code
written, no SPEC finalized, no runs launched. Next action is Track D.

## What Ablation 8 tests

Whether the d3 single-shock **mechanism class** transfers to d4 when
targeted at the diagnostic-identified gate instead of the d3-specific one.

- Ablation 7 Run 1 applied the *d3 recipe* (force `root.right` bypass) at d4
  → NEGATIVE (−23 seeds). d4 canonical occupies the opposite root-gate state.
- Diagnostic 3 identified d4's actual dominant stuck gate: **`gates[13].right`**
  (level-1 right child of root, right input) — at "use" in 93.4% of d4 no-fit
  seeds while canonical has it at "bypass." 581 of 622 no-fit seeds mismatch here.
- Ablation 8 forces **`gates[13].right`** to bypass for one iter at iter 7100
  and measures recovery against the d4 baseline (178/800).

Full mechanistic context:
[diagnostic_03_d4_canonical_form/DIAGNOSTIC.md](../diagnostic_03_d4_canonical_form/DIAGNOSTIC.md).
Why this is a new ablation rather than Ablation 7 Run 5:
[ablation_07_cross_depth_iter7100/DEFERRED.md](../ablation_07_cross_depth_iter7100/DEFERRED.md).

## Planned run

- **Run name**: `grid_d4_ablation_force_gate13_right_1iter_at7100`
- **Target gate**: flat index 13, side `right`, window `[7100, 7101)` (1-iter shock)
- **Config**: `--target-fn eml_depth4 --depth 4 --init-strategy all --seed0 137
  --n-seeds 200 --batch-seeds 1024 --device cuda --skip-plot --no-history`
- **Intervention CLI** (new flag, see Track A): `--force-gate-bypass 13:right:7100:7101`
- **Expected compute**: ~12 min on RTX 5090.

## The four tracks (in execution order, per decisions below)

1. **Track D — finish the SPEC** *(do this FIRST, per decision 3)*.
   Promote this note's content into a full `SPEC.md` following the campaign
   convention: hypothesis, what-it-establishes/does-NOT, pre-committed
   N-bucket acceptance criteria, deferred follow-ups, pre-launch verification,
   "what this cannot answer." **Criteria must be pre-committed before any
   trainer code is written.** Carry the Diagnostic-3 caveat into the criteria:
   the +50 "strong positive" estimate assumes the 581 stuck-gate seeds are
   otherwise canonical-compatible (single-bit-wrong); the diagnostic did NOT
   characterize the single-bit-wrong vs multi-bit-wrong split, so the empirical
   ceiling is genuinely unknown. A null/negative result does not falsify the
   mechanism-class hypothesis (could be wrong timing or multi-bit-wrong seeds).

2. **Track A — trainer flag** *(after Track D)*.
   Add `--force-gate-bypass <flat_idx>:<side>:<from_iter>:<until_iter>` to
   `SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/
   tree_prototype_torch_v17_batched.py`. Parse the colon-delimited spec;
   validate `flat_idx ∈ [0, n_internal)` and `side ∈ {left,right}`; apply in
   the per-iter loop with the existing
   `with torch.no_grad(): tree.blend_logits[:, flat_idx, side_idx].fill_(args.init_k)`
   pattern. **Generic flag lands ALONGSIDE the existing
   `--force-root-right-bypass-*` flags** (decision 1) — do not deprecate or
   remove them; Ablations 4-7 reference them. This is a trainer modification,
   so it breaks the "git-clean since v5" property and mandates Track B.
   **PAUSE + surface the trainer diff for review before Track B** (decision 2).

3. **Track B — bit-exact regression** *(after Track A)*.
   Fresh d3 trainer run with the new flag at default (None/off); confirm
   metrics match `grid_d3_stage1_expr` baseline bit-exactly via
   `tools/verify_regression_bit_exact.py`. ~10 min compute.
   **PAUSE + surface regression result before Track C** (decision 2).

4. **Track C — smoke test** *(after Track B)*.
   d4 micro-run: `--n-seeds 4 --save-history --force-gate-bypass 13:right:7100:7101`.
   Verify `gates[13].right` saturates to bypass at the first post-7100 snapshot.
   Use `--save-history` because `restore_seed` masks the override in the final
   saved expression (lesson from Ablation 7's smoke). ~3-4 min compute.
   **PAUSE + confirm gate is correctly targeted before Run 1** (decision 2).

Then: **launch Run 1** → analyze → `OUTCOME.md` → update `07_findings.md` →
classify result → commit/push. Single run, trivially serial.

## Open decisions — RESOLVED 2026-05-06

1. **Flag design**: generic `--force-gate-bypass` lands **alongside** the
   existing root.right flags (not a replacement). Backward compatibility
   preserved.
2. **Pause cadence**: **pause and surface after each of Tracks A, B, and C**
   before Run 1. Three review gates.
3. **SPEC timing**: **finish Track D (full SPEC) before touching trainer
   code.** Criteria pre-committed first — campaign discipline.

## Repo state at handoff

- Branch `master` clean, `HEAD = 2794d75`, in sync with `origin/master`.
- All prior work (docs refactor, dashboard surface viz, Ablation 7, Diagnostic 3,
  07_findings.md claims 14-17) committed and pushed.
- The existing root.right intervention flags live in the v17 trainer's
  `parse_args_batched()` (~line 1328) and are applied in the main training loop.
