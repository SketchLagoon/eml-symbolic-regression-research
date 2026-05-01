# Pre-launch calibration — uniform-mean rejection, active-path adoption

This calibration analysis preceded Ablation 1 and determined which
penalty formulation could plausibly discriminate canonical seeds from
the cc-to-0 basin. It rejected one formulation and adopted another;
the chosen formulation became Ablation 1's `lam_active_bypass`.

## Why the uniform-mean formulation was rejected

The naive uniform-mean-over-all-gates penalty (`lam_anti_bypass`, also
landed in the same trainer commit as the active-path-aware variant)
cannot work for the cc-to-0-vs-canonical hypothesis: dead-branch gates
dilute the signal, and the maximum theoretical contrast between
canonical and cc-to-0 in any uniform-weighted formulation is bounded
at 2/14 ≈ 0.143. Observed contrast was 0.006. The calibration step
caught this before launch — see the ablation-design narrative in
[05_failure_modes.md](../../docs/05_failure_modes.md) Observation 4.

The active-path-aware formulation weights each gate's contribution by
the soft probability that its output reaches the root. Dead-branch
gates have near-zero active probability and contribute negligibly.

## Calibration script

Numerical calibration is reproducible via [calibrate.py](calibrate.py).
The script computes per-population means and contrasts for both
formulations against a fixed baseline metrics file, and emits the
scaled penalty values used in the magnitude-tuning logic in
Ablation 1's [SPEC.md](../ablation_01_active_bypass_lam5/SPEC.md).

## What this calibration did NOT bound

- Trivial-e basin: shares the same active-path bypass count as
  canonical (both 2). The active-path-aware metric was always going
  to be blind to trivial-e. The uniform-mean metric DOES distinguish
  trivial-e (contrast 0.52) and remains a candidate for a future
  combined-penalty intervention.
- Single-variable basin: the calibration didn't have per-strategy
  data on this basin's active-path bypass distribution. Ablation 1's
  cascade observation (cc-to-0 → single-variable) was a post-hoc
  finding; the pre-launch calibration didn't anticipate it.
