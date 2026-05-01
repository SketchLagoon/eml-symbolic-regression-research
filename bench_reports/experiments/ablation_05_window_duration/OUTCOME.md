# Ablation 5: window-duration sensitivity — outcome

**Status**: completed 2026-04-30 — established **single-iter shock recovers a specific 73-seed subset**; longer windows catch more seeds because different seeds have canonical-compatible states at different iters
**Run names**: `grid_d3_ablation_force_root_right_300iter` (5a), `grid_d3_ablation_force_root_right_1iter` (5b)
**CLI flag**: `--force-root-right-bypass-until-iter` paired with existing `--force-root-right-bypass-from-iter`
**Analysis script**: [analyze.py](analyze.py)

## Hypothesis being tested

After Ablation 4's 2× improvement (122 → 261 fit-success), the framing
question was: is the 1000-iter override window doing prolonged
co-adaptation work, or is brief commitment at the right moment
sufficient? Two ablations distinguish:
- 5a: 300-iter window (from=7500, until=7800)
- 5b: 1-iter window (from=7500, until=7501)

## Outcome

| Run | Window | Fit-success | New seeds | Same seeds as Ablation 4? |
|---|---|---:|---:|---|
| Baseline | none | 122 | — | — |
| Ablation 5b | iter 7500 only | **195** | **73** | 73 / 139 (subset) |
| Ablation 5a | 7500–7800 | **195** | **73** | 73 / 139 (subset, same 73 as 5b) |
| Ablation 4 | 7000–8000 | 261 | 139 | (reference) |

**5a and 5b produce identical fit-success counts (both 195) and the
same 73 rescued seeds.** The extra 299 iters of forcing in 5a add
zero seeds. The 1-iter shock at iter 7500 is the *complete* mechanism
for those 73 seeds; everything beyond the first iter at iter 7500
is irrelevant for them.

The 66 "extra" seeds in Ablation 4 beyond what 5a/5b catch are seeds
where iter 7500 is too late. They need an EARLIER intervention point.
Iter 7000 catches them; iter 7500 doesn't.

## Mechanistic interpretation

The data falsifies both initial framings:
- **NOT "any commitment-shock helps"**: 1-iter at iter 7500 recovers
  73 seeds (53% of 1000-iter total gain). It helps, but not the full
  amount. So duration / start-time matters somehow.
- **NOT "prolonged co-adaptation matters"**: extending from 1-iter
  to 300-iter at the same start point adds zero seeds. Co-adaptation
  during the override window isn't doing real work.

The data supports a sharper hypothesis:

**Each seed has a specific iter at which its parameter state is
canonical-compatible except for root.right. A single forced gate at
that iter is sufficient to recover it. Different seeds are "ready"
at different iters.**

The 1000-iter override window from iter 7000 catches the *union* of
seeds ready at any iter in [7000, 8000]. The 1-iter / 300-iter from
iter 7500 catches only seeds ready at iter 7500 specifically. The
73-seed overlap and 66-seed gap reflect the temporal heterogeneity
of canonical-readiness.

The recovery mechanism is **"shock at the right moment for each
seed, not prolonged adaptation."**

## Implications

1. **The d3 fit-rate is not schedule-dependent in the way the held
   reframing suggested.** It's *temporal-readiness-distribution-
   dependent*. Different seeds become canonical-compatible at
   different iters; a single forced gate at the right iter for
   each seed is sufficient.

2. **A multi-shock strategy might match or exceed the 1000-iter
   window at lower compute cost.** Apply the override at, say, 5
   strategically spaced iters (7000, 7250, 7500, 7750, 7900). If
   each catches ~73 seeds with mostly disjoint sets, this could
   produce >139 new fits. Worth exploring.

3. **A swept-start ablation could map the temporal-readiness
   distribution.** Run multiple 1-iter overrides at different iters
   (e.g. 7000, 7100, 7200, ... 7900) and count how many seeds each
   recovers. The shape of that distribution tells us whether
   canonical-readiness is concentrated at specific iters or spread.

## Next step

Reinstate [05_failure_modes.md](../../docs/05_failure_modes.md) update with sub-claim 2 reframed
to "temporal-readiness-distribution-dependent" rather than
"schedule-dependent" or "co-adaptation-dependent". Include
Observation 5 about the temporal-readiness-distribution finding.
