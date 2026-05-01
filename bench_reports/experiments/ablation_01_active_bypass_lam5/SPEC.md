# Ablation 1: `lam_active_bypass` against constant-collapse — spec

**Status**: pre-launch spec (now superseded by [OUTCOME.md](OUTCOME.md))
**Run name**: `grid_d3_ablation_active_bypass_v1`
**Spec written**: 2026-04-29
**Commits this depends on**: `_active_path_bypass` helper added to v17 trainer; bit-exact regression v2 passed at `lam_active_bypass=0.0`.

## Hypothesis being tested

The dominant d3 failure mode (constant-collapse to `e − log(exp(e)) = 0`,
~67% of failures) is mechanistically distinguished from the canonical
fit-success solution by the *active-path bypass count*: 4 active-path
bypasses vs 2. Penalizing active-path bypasses with sufficient magnitude
should shift seeds out of the cc-to-0 basin.

The narrative on why a previous uniform-mean formulation was rejected
during pre-launch calibration — and why the active-path-aware
formulation was adopted instead — lives in
[../pre_launch_calibration/CALIBRATION.md](../pre_launch_calibration/CALIBRATION.md).

## Validation of the metric (pre-launch)

Computed via [validate_active_path_metric.py](../../tools/validate_active_path_metric.py):

| Population | n | mean | stdev |
|---|---:|---:|---:|
| Canonical fit-success | 122 | 2.144 | 0.149 |
| Constant-collapse-to-0 | 452 | 2.874 | 0.111 |
| Trivial-e collapse | 87 | 2.238 | 0.231 |

- **Contrast canonical vs cc-to-0: 0.730** — well above the 0.1 threshold
- **Signal-to-noise ratio: 5.61** — distributions barely overlap
  (canonical max 2.66 vs cc-to-0 min 2.40, ~0.26 gap at extremes)
- **122× larger contrast than the uniform-mean metric (0.006)**

**Known limitation**: trivial-e basin (87 seeds, 13% of failures) has
the same active-path bypass count as canonical (both 2) — this metric
won't push seeds out of that basin. Future combined penalty could
target trivial-e via the simple uniform-mean (which DOES distinguish
trivial-e: contrast 0.52). Not addressed in this ablation.

## Magnitude

`lam_active_bypass = 5.0`

**Calibration logic**:
- At `lam = 1.0`, penalty contrast between basins = 0.73 — comparable to
  data_loss contrast (cc-to-0 ≈ 1.4 vs canonical ≈ 1e-31, contrast ≈ 1.4).
  This is the "moderate" regime per the calibration framework — the
  penalty changes relative attractiveness but doesn't dominate.
- At `lam = 5.0`, penalty contrast = 3.65 — dominates data_loss contrast
  by ~2.6×. This is the "aggressive/extreme" regime — tests whether the
  intervention *can* work at all. Per the calibration framework, this is
  the right starting point for a first ablation: if extreme doesn't move
  the constant-collapse share, the regularization-against-active-path-
  bypass hypothesis is essentially falsified, ruling out a research
  direction in one run.
- Worst-case canonical seed (max bypass = 2.66): penalty 13.3 at lam=5.
  CC-to-0 mean penalty: 14.4. Gap ~1.1 — penalty still favors canonical
  even for the canonical seed most at risk of being pushed into failure.

## Run config

Identical to `grid_d3_stage1_expr` except `--lam-active-bypass 5.0`:

```
--target-fn eml_depth3 --depth 3 --init-strategy all
--seed0 137 --n-seeds 200 --batch-seeds 1024 --device cuda
--skip-plot --no-history --lam-active-bypass 5.0
--save-prefix .../grid_d3_ablation_active_bypass_v1
```

Same seeds → per-seed comparison against baseline is meaningful.

## Acceptance criteria (pre-committed)

The four-bucket framework, with sub-cases for the cascading-degeneracy
case the calibration analysis flagged:

### Strong positive
- Constant-collapse share drops below 50% of failures (baseline: 79.5%)
- Fit-success rate stays at or above baseline (122/800 = 15.25%)
- → Hypothesis fully validated. Direction is correct, magnitude works.

### Interesting positive
- Constant-collapse share drops materially (below 65%)
- Fit-success rate drops or stays flat (within baseline ± 3pp)
- BUT near-miss / wrong-shape category grows
- → Regularization shifts seeds *toward* the success basin without quite
  reaching it. Suggests the bypass penalty is the right direction but
  needs to be combined with a complexity penalty for the near-miss
  problem (Observation 4 hypothesis from [05_failure_modes.md](../../docs/05_failure_modes.md)).

### Cascading-degeneracy outcome
- Constant-collapse share drops materially
- Single-variable share grows by roughly the same amount
- Fit-success rate ≈ baseline
- → Seeds escape the deepest degenerate basin only to fall into the
  next one. Tells us the regularization needs to penalize *all*
  degenerate configurations, not just full-bypass active paths.

### Null outcome
- Constant-collapse share within ±5pp of baseline (74.5–84.5%)
- Fit-success rate within ±3pp of baseline (12.25–18.25%)
- → Hypothesis falsified at this magnitude. Direction may still be
  right but stronger penalty needed; or the optimization landscape
  is structurally robust to this penalty class entirely. Pivot to
  trajectory inspection on the 22 near-miss seeds.

### Negative outcome
- Fit-success rate collapses below 5% (baseline: 15.25%, threshold:
  drop > 10pp)
- AND no meaningful improvement in failure structure
- OR new failure modes appear (NaN incidence rises significantly,
  >5% of seeds with non-zero `nan_total_events`)
- → Penalty is destructive. Pivot or reduce magnitude.

## Tracking these via the failure-mode card

The dashboard's failure-mode card already groups no-fit seeds by
canonical formula and classifies into constant / single-var /
wrong-shape buckets. After ablation completes, point the dashboard
at the new run and use the existing card to read off:
- New constant-collapse share
- New single-variable share
- New wrong-shape (with/without canonical sub-expression) share

The [verify_failure_mode_doc.py](../../tools/verify_failure_mode_doc.py) cross-reference script runs against
any metrics file — useful for verifying the post-ablation distribution
numerically.

## What this ablation cannot answer

Even in the strong-positive case:
- It does not address the trivial-e collapse (87 seeds, 13% of failures)
- It does not address the 22 near-miss seeds (separate hypothesis)
- It does not validate the underlying mechanistic claim that
  active-path-bypass is *the* signal for cc-to-0 — only that penalizing
  it works. A more exhaustive test would also try other formulations
  (e.g., penalize only confident bypasses, penalize bypass-chain length)
  and compare results.

These are follow-up ablations, not blockers.
