# Ablation 6: 3-point swept-start probe — spec

**Status**: pre-launch spec (now superseded by [OUTCOME.md](OUTCOME.md))
**Run names**: `grid_d3_ablation_force_root_right_1iter_at7100`, `..._at7300`, `..._at7700`
**CLI flag**: `--force-root-right-bypass-from-iter X --force-root-right-bypass-until-iter X+1`
**Expected compute**: ~30 min total (3 runs × ~10 min)

## Hypothesis being tested

Ablation 5 established that a 1-iter shock at iter 7500 recovers
exactly 73 seeds, and that the 1000-iter window from iter 7000
catches 139 (with the 73 as a strict subset). The 66 extra seeds
become canonical-compatible somewhere in [7000, 7500) — but where?

This 3-point probe asks whether the temporal-readiness distribution
across [7000, 8000] is **concentrated at specific iters** or **smoothly
distributed**. The decision-relevant question:

- If concentrated: a few well-placed shocks could match the 1000-iter
  window's gain at much lower runtime cost. Multi-shock direction
  becomes the next ablation.
- If smooth: a fuller sweep (10+ points) is needed to characterize
  the distribution. Direction 1 of the original three options.

## Predictions

For each iter X in {7100, 7300, 7700}, run a 1-iter override at X
and count fit-success. The seeds caught at each X are subsets of the
1000-iter window's 139.

- **Concentrated**: counts at 7100/7300/7700 vary widely (e.g. one is
  near 73, others much lower or near zero). Indicates specific iters
  matter.
- **Smooth**: counts at 7100/7300/7700 are roughly comparable (e.g.
  all in 50-90 range). Falloff is gradual.
- **Front-loaded**: counts decline from 7100 to 7700 (matching the
  intuition that earlier shocks catch more seeds).
- **Back-loaded** (less likely): counts increase from 7100 to 7700.

## Acceptance criteria

This probe is **information-gathering**, not hypothesis-testing.
It produces a 3-point histogram. The next move depends on the shape:

- If concentrated → run multi-shock at the concentrated iters,
  compare to Ablation 4
- If smooth → run the full 10-point sweep
- If front-loaded → focus subsequent investigation on iters 7000-7300

Recorded outcomes: fit-success counts at each iter, seed-overlap
with Ablation 4's 139 new-fits, seed-overlap between the three
probe points.
