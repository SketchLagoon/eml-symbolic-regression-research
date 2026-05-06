# Campaign findings

Consolidation document: what the EML symbolic regression campaign has
established as research output, what remains open, and what was ruled
out along the way.

This document is the integrated narrative — the per-experiment
[OUTCOME.md](../experiments/) files contain the raw evidence. When in
conflict, the per-experiment file is authoritative.

> **Status: working draft.** The structure is settled; specific claims
> may shift as the campaign continues. Anything load-bearing should
> cite the experiment(s) that produced it.

## TL;DR

A single 1-iter trainer-side intervention — forcing the root's right
gate to bypass at iter 7100 — produces **241/800 fit-success at d3
(32.62%)** vs. baseline's **122/800 (15.25%)**. That's a 2× improvement
from a one-line CLI flag, captured at essentially zero added compute.

This is the headline finding from a structured campaign that
established several mechanism claims about the d3 optimization
landscape and ruled out a roughly equal number of plausible-looking-
but-wrong intervention directions.

The mechanism work is what makes the headline number actionable:
without the temporal-readiness mapping (Ablation 6), we wouldn't
know that the 1000-iter override window was overkill, and without
the within-strategy diagnostic, we wouldn't know that init-strategy
isn't a fundamental constraint. Whether the same intervention
recipe carries to other depths is the next-priority empirical
question — see "What's still speculation."

## What's established

These claims are supported by the per-experiment evidence on file
and have not been contradicted by later results.

### About the d3 optimization landscape

1. **Canonical-visiting is binary at eval-point granularity.** Every
   fit-success seed visits the canonical form
   `exp(e − log(exp(y) − log(x)))` at some eval point during training
   (122/122). No no-fit seed ever does (0/678). The trainer evaluates
   every 200 iters; a seed that touched canonical between two evals
   and drifted off before the next would be invisible to this
   measurement, but the data is consistent with binary at the
   eval-point level. There is no "almost-reached canonical"
   trajectory visible at this granularity in the d3 landscape.
   *Source: [Diagnostic 1](../experiments/diagnostic_01_within_strategy/DIAGNOSTIC.md), Crisp Finding 1.*

2. **Active-path bypass count is a structurally-meaningful
   failure-mode discriminator.** The metric distinguishes canonical
   (mean 2.14) from cc-to-0 (mean 2.87) with a signal-to-noise ratio
   of 5.61. Penalizing it with `lam_active_bypass = 5.0` eliminated
   the cc-to-0 basin completely (452 seeds → 0). Validated as a
   *mechanism*; ineffective as a *standalone intervention*.
   *Source: [Ablation 1](../experiments/ablation_01_active_bypass_lam5/OUTCOME.md).*

3. **The 22 "near-miss" seeds never visited canonical.** Their final
   formula contains canonical as a sub-expression, but trajectory
   inspection across 40 eval points shows root.right stayed in "use"
   for all 22 throughout training. They occupy a different basin
   that happens to share inner structure with canonical, not a
   "drifted past canonical" trajectory.
   *Source: [Ablation 3](../experiments/ablation_03_trajectory_inspection/OUTCOME.md).*

4. **A substantial fraction of d3's no-fit seeds are
   schedule-recoverable rather than landscape-limited.** Under a
   1-bit override of the root's right gate during late hardening,
   139 of the 678 no-fit seeds (20.5%) reach canonical (122 → 261
   total fit-success). The 22 near-miss seeds convert at 100% under
   the override. The remaining 539 no-fit seeds collapse to
   trivial-e under the intervention (their root.left was already
   at bypass): their failure isn't addressable by this specific
   intervention; whether other interventions (e.g., a second-stage
   root.left forcing) might recover some fraction of them is open
   and not addressed by this campaign. So d3's failure rate is
   *partially* schedule-dependent, not fully — but the
   schedule-recoverable fraction is large enough that a single
   targeted intervention takes the fit-success rate from 15.25%
   to 32.62%.
   *Source: [Ablation 4](../experiments/ablation_04_force_root_right_1000iter/OUTCOME.md).*

5. **Canonical-readiness is temporally heterogeneous and strongly
   front-loaded.** Seeds become "canonical-compatible except for
   root.right" at different iters during late hardening. The
   readiness distribution monotonically declines from iter 7100
   onward (119 → 92 → 73 → 48 caught at probes 7100/7300/7500/7700).
   The seed-overlap structure is strictly nested: every seed caught
   at iter X is also caught at every earlier iter X'<X. **No seed
   enters readiness between 7100 and 7700; seeds only lose it.**
   *Source: [Ablation 6](../experiments/ablation_06_temporal_readiness_probe/OUTCOME.md).*

6. **A single 1-iter shock at iter 7100 captures 86% of the
   1000-iter override window's gain.** 241/800 fit-success vs the
   1000-iter window's 261/800. The four-probe union equals iter 7100
   alone — multi-shock at later iters adds nothing.
   *Source: [Ablation 6](../experiments/ablation_06_temporal_readiness_probe/OUTCOME.md).*

### About init strategies

7. **All four strategies reach canonical at baseline.** Per-strategy
   baseline fit-success: random_hot 71/200 (35.5%), xy_biased 19/200,
   biased 17/200, uniform 15/200. Random_hot is 3-4× more frequent
   than the others, but no strategy is at zero. The earlier "only
   random_hot reaches canonical" framing was unsupported by the
   baseline data.
   *Source: cross-cut of [Ablation 1 OUTCOME](../experiments/ablation_01_active_bypass_lam5/OUTCOME.md) "Replicated finding" section.*

8. **Random_hot's distinguishing feature at init is gate
   non-commitment, not proximity-to-canonical.** Random_hot's gate
   extremity at iter 200 is ~0.70; the other three strategies are
   ~0.83. Init-level metrics (bypass share, leaf max-prob) do not
   predict within-strategy outcome (SNRs all below 0.3 except
   biased's leaf max-prob at 0.88). The actionable property is
   "init doesn't commit gates strongly," which lets the optimizer
   explore more trajectories.
   *Source: [Diagnostic 1](../experiments/diagnostic_01_within_strategy/DIAGNOSTIC.md), Findings 2 and 4.*

9. **Init-strategy is dominated by schedule intervention.** Under
   the Ablation 4 override, all four strategies more than doubled
   their fit-success rate; uniform had the largest *relative* gain
   (+233%). Random_hot's previous "uniqueness" was a property of
   the un-intervened schedule.
   *Source: [Ablation 4 OUTCOME](../experiments/ablation_04_force_root_right_1000iter/OUTCOME.md), per-strategy table.*

### About targeted schedule interventions

10. **The active-path-bypass mechanism (Ablation 1) and the
    targeted-gate mechanism (Ablation 4) address different failure
    modes.** The active-path-bypass penalty kills cc-to-0 by
    *moving the gradient*; the targeted gate flip rescues
    near-miss-and-similar seeds by *bypassing the optimizer's stuck
    gate*. Both are real mechanism findings; only the second
    converts into a fit-success improvement.

11. **Once a seed reaches its canonical-readiness window, a 1-iter
    shock is sufficient — prolonged override adds nothing.**
    Identical 195-seed counts and identical seed-sets between the
    300-iter and 1-iter overrides at iter 7500 establish this
    claim for the 73 seeds the iter-7500 shock catches. (The 66
    additional seeds the 1000-iter window catches need an *earlier*
    shock, not a *longer* one; they're a different population, not
    a counterexample to this finding.) The recovery mechanism is
    "shock at the right moment per seed," not "prolonged adaptation."
    *Source: [Ablation 5](../experiments/ablation_05_window_duration/OUTCOME.md).*

### Apparatus and reproducibility

12. **The v17_batched trainer is bit-exact reproducible.** Two
    identical-config runs of d4 stage 1 produce identical per-tuple
    metrics. The campaign's regression v1-v5 each confirmed bit-exact
    behavior when their respective new feature flag is at its default
    (off) value, across 800 tuples × 18 numeric/integer/boolean fields.
    *Source: [docs/01_baseline.md](01_baseline.md) Gate 5; [verify_regression_bit_exact.py](../tools/verify_regression_bit_exact.py).*

13. **GPU vs CPU divergence is bounded.** Forward output agreement
    between v16 CPU and v16 GPU is ~4 float64 ulps. PerSeedAdam vs
    `torch.optim.Adam` op-order differences produce ~1.86e-3 leaf_diff
    by end of training but both reach machine-precision recovery.
    Documented as expected, not as a bug.
    *Source: [docs/00_overview.md](00_overview.md), [docs/01_baseline.md](01_baseline.md) "Validation methodology."*

## Headline result and recommendation

The deliverable that's ready to recommend at d3, with appropriate
caveats:

```
--force-root-right-bypass-from-iter 7100 \
--force-root-right-bypass-until-iter 7101
```

Applied to a d3 training run on the campaign target function with
the campaign apparatus, this produces **241/800 fit-success (32.62%)**
vs the un-intervened baseline's **122/800 (15.25%)**. Cost: zero
added compute (one iter of one tensor write). No effect on other
depths' apparatus — the flag is opt-in and defaults off.

The intervention is not magical; it works because at iter 7100 most
"failure-mode" seeds have a parameter state that is canonical-compatible
*except* for the root.right gate, which is stuck in "use." Forcing
that one bit during late hardening converts them. The cost-benefit
ratio comes from the temporal-readiness mapping that established
86% of the gain happens at this single iter.

**Caveats** worth surfacing to anyone considering this recipe:
- Validated at d3 only. Cross-depth behavior is open (see
  "What's still speculation").
- Validated against the campaign's specific target function
  (`eml_depth3`). Behavior on other targets is untested.
- The iter-7100 timing is calibrated to the campaign's specific
  schedule (search 6000 + hardening 2000). At other schedules,
  the analogous timing may differ; the schedule-relative
  position vs. the absolute iter is itself an empirical question.
- Hardware-specific calibration not characterized. The iter-7100
  timing was calibrated on RTX 5090. Bit-exact reproducibility holds
  across runs on the same hardware, but ulp-level numerical
  differences on other hardware might shift gate-commitment timings
  enough to move the optimal probe iter. Probably small, not
  measured.

## What's still speculation

These are open questions the campaign has flagged but not answered.
They are not failures of the campaign; they are the natural
follow-on directions.

### Generalization beyond d3

- **Does the iter-7100 single-shock generalize to d4/d5/d6?** d4-d6
  baselines have lower fit rates than d3 (per [01_baseline.md](01_baseline.md)).
  The mechanism — "root.right is the dominant stuck gate" — is a
  property of d3's expression structure, not a depth-invariant claim.
  At d4/d5/d6 the dominant gate may be elsewhere, or there may be
  multiple dominant gates that interact. Cross-depth probing is the
  highest-value next direction.

- **Does the temporal-readiness front-loading (iter ~7100) generalize,
  and along which axis?** Iter 7100 sits 1100 iters into the 2000-iter
  hardening phase — i.e. about **55% of the way through hardening**
  on the campaign's standard schedule (search 6000 + hardening 2000,
  shared by all depths d2–d6). There are at least three candidate
  invariants the front-loading might track: (a) absolute iter (iter
  7100 maps directly), (b) hardening-fraction (~55% of hardening,
  whatever its absolute iter), or (c) some property of the
  gate-commitment trajectory that varies by depth, target function,
  or trainer hyperparameters in ways the campaign hasn't characterized.
  Because all baseline runs share the 6000+2000 schedule, (a) and (b)
  make **identical predictions at d4-d6** with the existing apparatus
  — distinguishing them requires running a probe at a depth with a
  *different* schedule (e.g., re-run d4 at search 4000 + hardening 4000
  and check whether the optimal probe iter shifts to 6200 [hardening-
  fraction] or stays at 7100 [absolute iter]).
  The campaign has not done this experiment; it's the natural
  follow-up to cross-depth validation.

### Unexplained recoverable seeds

- **20 of the 139 seeds recovered by Ablation 4's 1000-iter window
  are not caught by any probe in {7100, 7300, 7500, 7700}.** Three
  hypotheses, untested: (a) they become ready at iters between
  the probes (less likely given the strict-nested-subset structure
  showing seeds only *lose* readiness), (b) they become ready before
  iter 7100 and the probe range missed them, (c) they require
  prolonged gradient pressure across multiple iters. A finer-grained
  early sweep (e.g. 6500, 6800, 6900, 7000, 7050) would distinguish
  (a)/(b) from (c).

- **538 trivial-e seeds in Ablation 4** (root forced to bypass on both
  sides → `eml(1,1) = e`). Their root.left was already at bypass
  before the intervention. A second-stage intervention forcing
  root.left to *use* for these specific seeds could in principle
  convert some of them to canonical, but the gate-state distribution
  at iter 7100 has not been characterized for this subset.

### Untested intervention classes

- **Reset stuck gates to a less-committed state** (per
  [Diagnostic 1](../experiments/diagnostic_01_within_strategy/DIAGNOSTIC.md)
  Implications). Random_hot's distinguishing property is low gate
  extremity at init; mid-training resets that mimic this could be
  more general than the targeted forced-bypass. Falsifiable
  prediction is weaker (no specific seed-conversion target), so
  it was deprioritized in favor of Ablation 4.

- **Combined penalty** (active-path-bypass + uniform-mean-bypass at
  smaller weights). The uniform-mean metric *does* distinguish
  trivial-e (contrast 0.52) where the active-path metric does not.
  A combined formulation could in principle address the trivial-e
  basin that Ablation 1 left untouched. Untested.

- **Magnitude sweep at lower lam values** (0.1, 0.3, 0.5). Both
  Ablation 1 (5.0) and Ablation 2 (1.0) showed cascade-displacement
  rather than fit-success recovery. A finer sweep might find a
  sweet spot, though Ablation 2's structural finding (the cascade
  *destination* shifts with magnitude) suggests this is unlikely
  to produce a clean win.

## Negative results filed

Documented to prevent re-litigation:

| Direction | Status | Source |
|---|---|---|
| `lam_active_bypass = 5.0` (active-path penalty, aggressive magnitude) | NEGATIVE per pre-committed criteria; mechanism validated, intervention failed | [Ablation 1](../experiments/ablation_01_active_bypass_lam5/OUTCOME.md) |
| `lam_active_bypass = 1.0` (gentler magnitude) | Partial recovery (19/800), cascade displaced rather than fixed | [Ablation 2](../experiments/ablation_02_active_bypass_lam1/OUTCOME.md) |
| Observation 4 over-shoot hypothesis ("near-miss seeds reached canonical and drifted past") | FALSIFIED by trajectory inspection | [Ablation 3](../experiments/ablation_03_trajectory_inspection/OUTCOME.md) |
| Complexity penalty as a near-miss intervention | Unlikely to help (the over-shoot mechanism it would address isn't operating). Not formally tested but follow-up motivation removed. | [Ablation 3 Implications](../experiments/ablation_03_trajectory_inspection/OUTCOME.md) |
| Multi-shock at multiple late iters | Not needed — four-probe union equals iter 7100 alone | [Ablation 6](../experiments/ablation_06_temporal_readiness_probe/OUTCOME.md) |
| Uniform-mean-bypass formulation as cc-to-0 discriminator | Mathematically bounded contrast (~0.143 max); observed contrast 0.006 | [pre_launch_calibration/CALIBRATION.md](../experiments/pre_launch_calibration/CALIBRATION.md) |

## Methodology lessons

These are the practices that made the above findings tractable;
worth carrying into the next campaign phase.

1. **Pre-committed acceptance criteria with N-bucket frameworks.**
   Each ablation's `SPEC.md` locked in hypothesis, predicted outcomes,
   and verdict thresholds before launch. This prevented post-hoc
   re-interpretation and made surprising results (Ablation 4's broad
   effect beyond the 22 near-miss seeds) clearly readable as
   "stronger than predicted" rather than "lucky exploration."

2. **Bit-exact regression gate before each new feature.** Every CLI
   flag added to the trainer (lam_anti_bypass, lam_active_bypass,
   --save-history, --force-root-right-bypass-{from,until}-iter)
   was preceded by a regression run confirming default-off behavior
   was bit-exact equivalent to the prior baseline. Five gates
   passed (regression v1-v5). This caught nothing in this campaign
   but is the kind of insurance that pays off rarely and catastrophically.

3. **Trajectory parity gate before short-iter parity gate.** The
   100-step parity gate (Gate 1) passed bit-exactly even with two
   bugs present (Adam-state-not-reset, lr_mult-grad-scaling). The
   full-trajectory parity gate (Gate 2) caught both. **A bit-exact
   gate is only as comprehensive as the iter range it covers.**
   Test the full training trajectory through the phase transitions
   that change behavior, not just the first 100 steps that don't.

4. **Within-strategy diagnostic as the way to isolate
   canonical-reaching property.** Cross-strategy comparison
   (random_hot vs biased) confounds everything that varies across
   strategies. Within-strategy comparison (canonical-visiting vs
   not, holding strategy fixed) revealed the binary nature of
   canonical-visiting that no cross-strategy summary statistic
   would have surfaced.

5. **Sharp predictions become more valuable as the campaign matures.**
   Earlier in the campaign (Ablation 1), broad investigation was
   appropriate — the failure mode wasn't yet characterized, so a
   targeted prediction would have been speculation, not a test. By
   Ablation 4 the mechanism was characterized enough to support a
   sharp prediction: "for these 22 specific seeds, force this
   specific gate at this specific iter, and predict ≥ 18/22
   conversion." The result was 22/22 plus 117 surprising converts.
   The sharpness made the surprise readable as "stronger than
   predicted" rather than "lucky exploration"; a broad parameter
   sweep at the same point in the campaign would have produced
   numbers without a clear story. The lesson is **about the
   progression**, not the universal preference: as mechanisms
   get characterized, sharp ablations earn their keep.

6. **Stash + diff before destructive document splits.** Phase 2
   of the docs refactor stashed `ABLATION_LOG.md` before splitting
   into per-experiment files; the concat tool then reconstructs
   a comparable document for diff verification. The stash is
   gitignored and removed once equivalence is confirmed. This
   pattern generalizes to any reformatting that changes structure
   without intent to change content.

---

*Four files in [experiments/](../experiments/) are stubs — three
ablation `SPEC.md` files (02, 03, 05) and `diagnostic_02`'s
`DIAGNOSTIC.md`. The experiments happened and the analyses are on
file; only the narrative back-fill is missing. None of the
findings above depend on the missing narratives.*
