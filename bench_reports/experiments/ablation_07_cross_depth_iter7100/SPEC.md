# Ablation 7: cross-depth validation of iter-7100 single-shock — spec

**Status**: pre-launch spec (awaiting review before any runs trigger)
**Run names** (planned, all under `bench_reports/`):
  - `grid_d4_ablation_force_root_right_1iter_at7100` — d4 single-shock
  - `grid_d4_ablation_force_root_right_v1` — d4 1000-iter window (analog of Ablation 4 at d4)
  - `grid_d5_ablation_force_root_right_1iter_at7100` — d5 single-shock
  - `grid_d6_ablation_force_root_right_1iter_at7100` — d6 single-shock
**CLI flags** (no trainer changes — existing flags only):
  - Single-shock: `--force-root-right-bypass-from-iter 7100 --force-root-right-bypass-until-iter 7101`
  - Window: `--force-root-right-bypass-from-iter 7000` (no `--until`)
**Expected compute**: ~40–60 min total (4 runs × ~10–15 min each at S=1024 batched on RTX 5090)

## What this experiment establishes (and what it does NOT)

**Establishes**: whether the iter-7100 single-shock mechanism (Ablation 6) transfers to depths 4, 5, and 6.

**Does NOT establish**: whether transfer (if observed) is governed by absolute iter, hardening-fraction, or some depth-specific property of the gate-commitment trajectory.

**Reason for the limitation**: all baseline runs (d2–d6) share the same schedule — search 6000 + hardening 2000 = 8000 total. So hypothesis (a) "absolute iter 7100" and hypothesis (b) "55% of hardening" make **identical predictions** at d4–d6 with the existing apparatus. Disambiguating (a) vs (b) requires a *modified-schedule* experiment (e.g., re-run d4 at search 4000 + hardening 4000), which is filed as a deferred Phase 2 follow-up.

**The first question is "does it work at d4–d6 at all?"** The "why" question is the natural follow-up if the answer is yes, and is moot if the answer is no.

## Hypothesis

The iter-7100 single-shock mechanism — forcing the root.right gate to bypass for one iter at iter 7100 of late hardening — was established at d3 ([Ablation 6](../ablation_06_temporal_readiness_probe/OUTCOME.md)) to capture 86% of the gain that the 1000-iter override window catches ([Ablation 4](../ablation_04_force_root_right_1000iter/OUTCOME.md)). The mechanism rests on the empirical claim that, at iter 7100, most "failure-mode" seeds at d3 have a parameter state that is canonical-compatible *except* for the root.right gate, which is stuck in "use".

This experiment tests whether the same mechanism operates at d4, d5, and d6.

## Why this matters at d5 and d6 — asymmetric upside

Per-depth baselines (from the canonical `grid_dN_stage1_perseed/` runs):

| Depth | Schedule | Baseline fit-success | Note |
|---|---|---:|---|
| d2 | 6000 + 2000 | 799/800 (99.9%) | Saturated; not a meaningful intervention target. |
| d3 | 6000 + 2000 | 122/800 (15.25%) | Already-tested regime. |
| d4 | 6000 + 2000 | 178/800 (22.25%) | Strong baseline. Main "does it transfer?" run. |
| d5 | 6000 + 2000 | 3/800 (0.4%) | Near-zero. Modest absolute lift = large relative improvement. |
| d6 | 6000 + 2000 | **0/800 (0%)** | **Hard zero.** Any non-zero result reframes the campaign's contribution from "schedule intervention improves the rate" to "schedule intervention makes a previously-impossible depth tractable." |

The cost of including d5 and d6 is essentially zero (~10 min each, validated CLI flags). The upside, particularly at d6, is asymmetric in a way that should be registered explicitly *before* launch — if d6 produces non-zero fit-success post-intervention, that result is qualitatively different from anything else the campaign has produced and should be treated as such, not retroactively dismissed as "small."

## Run plan

### Run 1: d4 single-shock

**Run name**: `grid_d4_ablation_force_root_right_1iter_at7100`
**Purpose**: primary "does it transfer?" test at d4.
**CLI**:
```
python tree_prototype_torch_v17_batched.py \
  --target-fn eml_depth4 --depth 4 --init-strategy all \
  --seed0 137 --n-seeds 200 --batch-seeds 1024 \
  --device cuda --skip-plot --no-history \
  --force-root-right-bypass-from-iter 7100 \
  --force-root-right-bypass-until-iter 7101 \
  --save-prefix .../grid_d4_ablation_force_root_right_1iter_at7100
```

### Run 2: d4 1000-iter window

**Run name**: `grid_d4_ablation_force_root_right_v1`
**Purpose**: upper bound on schedule-recoverable seeds at d4. The single-shock-vs-window comparison measures whether d4's temporal-readiness distribution is front-loaded like d3 or substantively different.
**CLI**: as Run 1, but replace the two `--force-root-right-bypass-*` flags with `--force-root-right-bypass-from-iter 7000` and drop `--until-iter`.

### Run 3: d5 single-shock

**Run name**: `grid_d5_ablation_force_root_right_1iter_at7100`
**CLI**: as Run 1, with `--target-fn eml_depth5 --depth 5` and the depth-appropriate save prefix.

### Run 4: d6 single-shock

**Run name**: `grid_d6_ablation_force_root_right_1iter_at7100`
**CLI**: as Run 1, with `--target-fn eml_depth6 --depth 6` and the depth-appropriate save prefix.

## Acceptance criteria (pre-committed)

### Run 1: d4 single-shock — referenced against d4 baseline (178/800)

| Bucket | Threshold (new fit-success seeds vs baseline) | Interpretation |
|---|---|---|
| **Strong positive** | ≥ +50 | Mechanism transfers cleanly. The d3 finding generalizes from "d3 finding" to "EML training finding." |
| **Partial positive** | +20 to +49 | Transfers at reduced effectiveness. Investigate why per-seed yield is lower (different gate dominant? schedule timing slightly off?). |
| **Weak positive** | +5 to +19 | Some transfer, but root.right isn't the dominant stuck gate at d4. Mechanism class transfers; specific intervention does not. |
| **Null** | within ±5 | Mechanism doesn't transfer at iter 7100. Either the dominant gate differs at d4, or the timing differs, or the failure modes don't have the same root.right structure. |
| **Negative** | new fit-success drops | Intervention is harmful at d4. Investigate whether it disrupts existing canonical seeds (the 178 baseline fits). |

### Run 2: d4 window — referenced against Run 1 (single-shot's gain)

This bucket measures the **shape** of d4's temporal-readiness distribution, not the magnitude.

| Bucket | window_gain / single_shot_gain | Interpretation |
|---|---|---|
| **Front-loaded (like d3)** | < 1.3× | d3's mechanism transfers shape-and-magnitude. (Note: d3's own ratio is 139/119 ≈ 1.17×, so this bucket is calibrated to include d3 itself as the reference shape.) Window adds little; single-shock at iter 7100 is the right intervention at d4 too. |
| **Moderately broader** | 1.3× to 2× | Distribution at d4 is broader than d3's; window catches notably more. Single-shock captures partial gain. Suggests probing finer iters. |
| **Substantively different** | > 2× | d4's readiness distribution is shaped differently from d3's. Multi-shock or window remains the right intervention; single-shock misses much of what's recoverable. |

If Run 1 is **null** (no single-shock gain), this bucketing degenerates and Run 2's standalone result becomes the d4 analog of Ablation 4's gain at d3. In that case interpret Run 2 against the d4 baseline directly.

### Runs 3–4: d5 and d6 single-shock — referenced against tiny baselines

Thresholds adjusted because absolute counts are small and the relative scale matters more than the absolute one. Bucketing is identical between d5 and d6.

| Bucket | Threshold (new fit-success seeds vs baseline) | Interpretation |
|---|---|---|
| **Transfer confirmed at depth** | ≥ 5 | The mechanism reaches deeper-depth regimes. **At d6 specifically: this means the intervention made a previously-impossible depth tractable** — qualitatively different from any other campaign result. |
| **Marginal transfer** | 1–4 | Real but small. At d5 (3 baseline) even 1 new seed is meaningful (33% relative improvement); at d6 (0 baseline) any 1 is qualitatively new. |
| **Null** | 0 new seeds | Mechanism doesn't reach this depth. |
| **Negative** | new failure modes appearing that weren't in baseline | Intervention is creating new pathologies, not just failing to help. Investigate via the failure-mode card on the dashboard. |

### Cross-depth pattern (post-hoc reading)

After all four runs complete, the **aggregate** across depths is itself an outcome worth pre-committing to. Per-run buckets answer "did it work at this depth?"; the cross-depth pattern answers "what did the campaign actually establish?" Pre-commit to which scenario the result fits:

- **Scenario A — clean transfer.** d4 strong-positive, d5 transfer-confirmed, d6 transfer-confirmed.
  Campaign contribution generalizes from "d3 finding" to "schedule intervention works across the depth-scaling cliff." Reframes the next research move from "what is this mechanism" to "where does it stop."

- **Scenario B — attenuating transfer.** d4 strong-positive, d5 marginal/null, d6 null.
  Mechanism is real but loses force at deeper depths. Findings extend to "moderate-depth EML training" but stop short of generalizing across the cliff. Disambiguation experiment becomes more important — characterizing *why* the mechanism attenuates is the natural next direction.

- **Scenario C — d3-specific.** d4 null/weak, d5/d6 null.
  Mechanism doesn't generalize. Campaign contribution localizes to d3 with the `eml_depth3` target. The d3 result remains shipping-grade but is not a property of EML training generally. Next-direction shifts to "what is *the* dominant gate at d4-d6" via diagnostic work.

- **Scenario D — unexpected pattern.** Results don't fit A/B/C cleanly (examples: d4 null but d6 strong, weak transfer at d4 with strong at d5, transfer at d4 + d6 but null at d5, mechanism transfers but only with reduced absolute lift everywhere).
  Indicates the mechanism's applicability has structure the campaign hasn't predicted. **Pre-commit to pause and investigate before committing to next moves.** The temptation to retrofit an unexpected pattern into a familiar narrative is strong; this bucket exists explicitly to guard against that.

## Deferred follow-ups (Phase 2)

These are conditional on Phase 1 results and are **not** included in this experiment:

1. **d5 window analog (upper-bound check).** If d5 single-shock confirms transfer (≥5 new seeds), run the 1000-iter window analog at d5 to upper-bound recoverable seeds. The window/single-shock ratio characterizes d5's readiness distribution shape — the d5 analog of Run 2's question.
2. **d6 window analog (robustness verification).** Higher information value than d5's: if d6 single-shock produces non-zero results, that result is categorically new and the window analog establishes whether the categorical-new finding is robust or a fluke. A small d6 result that *doesn't* increase under a 1000-iter window would be much weaker evidence than a small d6 result that *does* hold up under wider intervention. Treat as separate from #1, not as an extension of it.
3. **Modified-schedule disambiguation.** If transfer is confirmed at d4 (Run 1 strong/partial positive), run a special d4 at `search=4000+hardening=4000` and probe at *both* iter 6200 (hardening-fraction-invariant prediction = 55% of hardening) and iter 7100 (absolute-iter-invariant prediction). Whichever produces the larger gain disambiguates hypothesis (a) vs (b) in [07_findings.md](../../docs/07_findings.md).
4. **Probe sweep at d4.** Triggered if Run 2 shows "substantively different" (window_gain / single_shot_gain > 2×). A 4-point probe at d4 (e.g., 7100, 7300, 7500, 7700) maps the distribution shape directly, mirroring Ablation 6's d3 probe.

These are recorded so they're anticipated rather than remembered late. Each becomes a separate experiment dir if it lands.

## Pre-launch verification

Before any of the four runs trigger:

1. **Confirm regression v5 still passes** against the current trainer state. Property is depth-independent (the trainer's flag-default-off behavior doesn't depend on `--depth`), so one run is sufficient. Sanity-checks for environmental drift since v5 last passed. Cost: ~10 min.
2. **Smoke test the override at d4** — 4-seed micro-run with `--force-root-right-bypass-from-iter 7100`, verify the extracted expressions at iter 7101+ show `root.right ≈ 1.0`. If the override behaves correctly at d4, assume it works at d5/d6 (deeper trees use the same root indexing — root is the last internal node regardless of depth, and the existing `tree.blend_logits[:, n_internal-1, 1].fill_(args.init_k)` pattern is depth-invariant).

If either check fails, **stop and surface** rather than proceeding.

## Run order and parallelism

**Launch parallel by default.** The four runs are genuinely independent, total wall-clock drops from ~50 min serial to ~15 min parallel, and surfacing results faster means analysis can begin sooner. The "early termination if pathology appears" argument for serial launch is weaker than it sounds — the pathologies that warrant stopping (NaN cascades, divergent loss) are visible in the per-iter eval output during the run, not after completion.

**Pre-parallel-launch check**: VRAM headroom at d6. S=1024 batched at d6 may approach the 31.8 GB VRAM limit. Run a brief size check (single iter at d6, n_seeds=1024) and confirm peak VRAM. If close to the limit, **downscale `--batch-seeds` to 512 for d6 specifically**. This is bit-exact-safe — the per-tuple metrics depend only on the random seeds and target function, not on batch geometry. Document the d6 batch-size in the OUTCOME so future repeats are reproducible.

If serial run is preferred (e.g., to inspect Run 1 before committing compute to Runs 2-4): Run 1 → Run 2 → (Run 3 + Run 4 in parallel). But parallel-by-default is the recommended path.

## What this ablation cannot answer

Even in the strongest possible outcome (transfer + front-loaded ratio at all three depths):

- **The reason for transfer is not established.** Could be absolute timing, hardening-fraction timing, or something else. Phase 2 deferred follow-up #3 (modified-schedule disambiguation) addresses this.
- **The 538 trivial-e seeds at d3** (root.left already bypassed before intervention) have analogs at d4–d6. Whether a second-stage root.left intervention recovers them is a separate ablation, not addressed here.
- **What the dominant stuck gate is at each depth.** Ablation 4/6 found root.right at d3. This experiment tests whether the *same* gate is dominant at d4–d6, but doesn't characterize per-depth dominant gates if it isn't. A null result at d4 leaves "what *is* the dominant gate at d4?" as an open question requiring different investigation.

These are follow-up ablations, not blockers for Phase 1.

---

## Post-launch status (added 2026-05-06)

This section is **appended** post-launch and does not edit the pre-committed
sections above. It records execution status and the launch-sequence pivot
without changing the pre-commitments.

### Execution

- **Run 1 (d4 single-shock)**: completed 2026-05-06 12:44:58 (wall ≈ 12:32). Result classified **NEGATIVE** per pre-committed criteria. Δ vs d4 baseline = −23 fit-success seeds (155/800 vs 178/800). See [OUTCOME.md](OUTCOME.md).
- **Run 2 (d4 window)**: **deferred**. Comparison-against-Run-1 framing was made degenerate by Run 1's negative result. See [DEFERRED.md](DEFERRED.md).
- **Run 3 (d5 single-shock)**: **deferred**. Without diagnostic clarity on why d4 transfer failed, running the same wrong-gate intervention at d5 has low expected information value.
- **Run 4 (d6 single-shock)**: **deferred**. Asymmetric upside argument still holds in principle, but interpretive load at d6 (with d4 already negative) is low until the d4 question is understood.

### Pivot rationale

Run 1's NEGATIVE result triggered the campaign's pause-and-investigate discipline. (The pre-committed Scenario D framing in this SPEC was for **cross-depth aggregate patterns** — i.e., what to do once all four runs landed and the pattern across them didn't fit Scenarios A/B/C. The trigger here is technically different: a per-Run-1 Negative bucket interpretation, before the cross-depth aggregate has been characterized at all. The same discipline applies — a Negative result at the first-launched run is itself an unexpected pattern that warrants pausing before committing more compute — but the framework being borrowed is the spirit, not the literal Scenario D criterion.)

Continuing to Runs 2–4 as originally specified would extend a wrong-gate intervention to depths where the d4 evidence already suggests it is likely to fail similarly. The information value of Runs 2–4 at the original parameters is correspondingly low.

The pivot redirects compute to a [diagnostic on d4's canonical-form gate topology](../diagnostic_03_d4_canonical_form/SPEC.md) using existing `grid_d4_stage1_perseed/` baseline data (no new training runs required). The diagnostic's outcome determines whether Runs 2–4 resume at the originally-specified parameters, resume with a re-designed gate target, or are abandoned for d4/d5/d6 entirely.

### Cross-depth scenario classification (deferred)

Pre-committed Scenarios A/B/C/D **cannot be assigned** with Run 1 alone. See [OUTCOME.md](OUTCOME.md) "Cross-depth scenario classification" for the per-scenario consistency check. Final classification awaits Runs 2–4 (if resumed) or is superseded by the diagnostic's findings.

### What does NOT change in this section

- The pre-committed acceptance criteria buckets for Runs 1–4 (above)
- The cross-depth pattern Scenarios A/B/C/D (above)
- The Phase 2 deferred follow-ups (above)
- The hypothesis under test (above)

These remain pre-committed as written. The post-launch status only records what happened and where the campaign went next.
