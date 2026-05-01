# Ablation 3: trajectory inspection of 22 near-miss seeds — outcome

**Status**: completed 2026-04-30 — Observation 4 hypothesis FALSIFIED
**Result run**: `grid_d3_trajectory` (d3 baseline with `--save-history`)
**Analysis script**: [analyze.py](analyze.py)
**Hypothesis tested**: did the 22 near-miss seeds (whose final snapped expression contains the canonical fit-success expression embedded inside larger broken structure) reach the canonical form during training and then abandon it?

## Outcome

| trajectory category | count | share |
|---|---:|---:|
| Reached canonical then abandoned | **0** | 0% |
| Never reached canonical | **22** | 100% |
| Reached and kept | 0 | 0% |
| No history available | 0 | 0% |

**Hypothesis FALSIFIED.** None of the 22 near-miss seeds had `exp(e − log(exp(y) − log(x)))` as their full snapped form at any eval point during 8000 iters of training. They went directly to their final near-miss state without traversing canonical.

## Mechanistic interpretation

The "near-miss" framing was misleading. These seeds aren't seeds that *almost* converged and then drifted past canonical — they're seeds that **found the right inner sub-expression but committed to a structurally different output**.

Concrete example: seed 161 (random_hot) ended at `exp(e − log(exp(y) − log(x))) − log(e − log(exp(x) − log(y)))`. The left subtree IS canonical's outer expression. The right subtree is non-trivial. To collapse into canonical, root's right gate would need to snap to bypass (replacing R with `1`). For all 22 seeds across all 40 eval points throughout training, the root.right gate stayed in "use" state. They never visit canonical — they're parked next to it.

## Strategy distribution of near-miss

- random_hot: 19 of 22 (86%)
- xy_biased: 2
- biased: 1

The random_hot bias is even stronger than in the overall fit-success population. **Random_hot's init geometry tends to find the canonical sub-expression** even when the optimizer doesn't fully reach canonical.

## Implications

1. **Complexity penalty (the natural Observation 4 follow-up) is unlikely to help.** The "over-fit-past-canonical" mechanism isn't operating. Penalizing tree depth or expression complexity would penalize these seeds for their current state, not pull them toward canonical.

2. **The cc-to-0 and near-miss failure modes have genuinely different mechanisms.** cc-to-0 is "the optimizer settles in a wholly degenerate basin"; near-miss is "the optimizer commits to a non-canonical topology that happens to share a sub-expression with canonical." A single intervention is unlikely to address both.

3. **Schedule / tau-decay interventions deserve more attention.** The structural issue is that root-level gates don't snap to bypass for these 22 seeds. More aggressive late-training tau decay could force gate commitment, but that's a blunt instrument — it doesn't choose WHICH way to commit.

4. **Init-strategy is the dominant factor in d3 fit-success.** With both ablations showing only random_hot survives any positive bypass penalty, AND 19 of 22 near-miss seeds being random_hot, the picture isn't "the optimizer finds canonical from any init" — it's "random_hot init places seeds where canonical is reachable; other strategies don't." This is a substantive finding about EML's optimization landscape that wasn't visible from outcome metrics alone.

## Verdict on the original near-miss hypothesis

Observation 4 in [05_failure_modes.md](../../docs/05_failure_modes.md) reads:

> "These seeds did the hard part — found the right symbolic sub-structure — and then kept optimizing past it, layering extra `− log(...)` terms that destroyed the answer."

The first half is correct (they found the right sub-structure). The second half is **wrong** — they didn't optimize *past* canonical, they optimized to a different shape that happens to contain the canonical sub-expression. The doc should be updated to reflect this; doing so will make the trajectory finding part of the analytical record rather than buried in this ablation log.
