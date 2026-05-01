# Ablation 1: `lam_active_bypass` against constant-collapse — outcome

**Status**: completed 2026-04-29 — **mechanism validated, intervention design incomplete**
**Pre-committed verdict**: NEGATIVE per acceptance criteria (fit-success collapsed below 5%)
**Underlying finding**: cc-to-0 basin completely eliminated; cascade to single-variable observed
**Result run**: `grid_d3_ablation_active_bypass_v1`
**Analysis script**: [analyze.py](analyze.py)

## Headline finding (read before the bucket verdict)

This ablation produced a real research finding even though the
pre-committed criteria classify it as negative:

**The active-path bypass count is a structurally-meaningful failure-mode
discriminator at d3.** Penalizing it eliminates the cc-to-0 basin
completely (452 → 0 seeds). This validates the mechanism — the metric
correctly identifies and isolates the dominant failure mode.

What the experiment also surfaced: **the optimization trajectory between
basins doesn't naturally pass through canonical**. Seeds escaping cc-to-0
piled up at the next-deepest degenerate basin (single-variable, ~3
active-path bypasses) rather than reaching canonical (2 active-path
bypasses). The penalty creates a gradient pushing AWAY from the deepest
basin but doesn't help seeds navigate the high-data-loss ridge between
basins.

These are two distinct claims and worth carrying separately:
- **Mechanism claim** (validated): active-path bypass count is the right
  signal for d3 constant-collapse.
- **Intervention claim** (incomplete): a single penalty against this
  metric, at any tested magnitude, doesn't convert basin elimination
  into improved fit-success.

Future ablations build on the mechanism claim without re-establishing
it; they refine the intervention.

## Outcome (post-hoc, full data)

| metric | baseline | ablation | Δ |
|---|---:|---:|---:|
| Fit-success | 122/800 (15.25%) | 5/800 (0.62%) | **−14.62pp** |
| cc-to-0 share of no-fit | 66.7% | **0.0%** | −66.7pp |
| Constant collapse total | 79.8% | 0.3% | −79.5pp |
| Single-variable share | 14.5% | **89.8%** | +75.4pp |
| Wrong-shape share | 5.8% | 9.9% | +4.2pp |
| Canonical-substring | 22 | 0 | −22 |
| Distinct no-fit formulas | 21 | 10 | −11 |
| NaN-affected seeds | 3 | 3 | 0 |

**Verdict per pre-committed criteria**: NEGATIVE — fit-success rate
collapsed below the 5% threshold. But the underlying mechanism shows
strong **cascading-degeneracy** characteristics: the penalty
successfully eliminated the constant-collapse basin (cc-to-0: 452 →
0) but seeds didn't reach canonical — they cascaded into the
next-deepest degenerate basin (single-variable, 3 active-path bypasses
vs canonical's 2 vs cc-to-0's 4).

**Five surviving fit-success seeds** are all `random_hot` strategy
(4× over-representation vs uniform 1/4 chance). Hypothesis: random_hot
init places these seeds near canonical's gradient basin from the
start, where the penalty doesn't displace them.

**Mechanism interpretation**:
- The metric's structural design is validated — it correctly distinguishes
  basin depths (cc-to-0 fully destroyed). But the optimization
  trajectory between basins doesn't naturally pass through canonical;
  seeds get stuck at the next-deepest single-variable attractor.
- The penalty creates a gradient pushing AWAY from high-bypass
  configurations but doesn't help seeds navigate the high-data-loss
  ridge between single-variable and canonical basins.

## Findings (filed for follow-up ablations)

1. **The mechanism is real**. cc-to-0 was completely killed at lam=5.0.
   This validates the active-path-bypass-as-failure-signature hypothesis
   for the constant-collapse mode.

2. **Magnitude was too aggressive**. The penalty also penalizes canonical
   (2 active-path bypasses → penalty 10.7 at lam=5.0), which along with
   the cascade dynamics killed most fit-success seeds.

3. **Failure diversity decreased**, not increased. 21 → 10 distinct
   no-fit formulas. The penalty concentrated failures at a different
   attractor rather than dispersing them.

4. **NaN incidence unchanged**. Penalty is not introducing numerical
   pathologies — destruction is purely landscape-shaping.

## Replicated finding: random_hot is uniquely *robust to the penalty* (not uniquely able to reach canonical)

**All five fit-success seeds at lam=5.0 are `random_hot` strategy.**
**At lam=1.0 (Ablation 2 below), all 19 are also `random_hot`.**
Replicated.

But the careful version of this claim, calibrated to all the data:

| Strategy | Baseline fit-success | At lam=5.0 | At lam=1.0 |
|---|---:|---:|---:|
| random_hot | 71/200 (35.5%) | 5 | 19 |
| xy_biased | 19/200 (9.5%) | 0 | 0 |
| biased | 17/200 (8.5%) | 0 | 0 |
| uniform | 15/200 (7.5%) | 0 | 0 |

All four strategies reach canonical at baseline. random_hot does so
3–4× more often, but biased / uniform / xy_biased are far from zero.
The penalty isn't preventing access to canonical that random_hot
uniquely has — **it's disrupting whatever path biased/uniform/
xy_biased seeds use to find canonical, while random_hot's path
survives.**

The weaker (correct) claim: **random_hot is uniquely robust to the
active-path-bypass penalty.** The stronger claim ("only random_hot
reaches canonical") is *not* supported by this data; baseline has
51 non-random_hot fit-success seeds.

The diagnostic this points to is **within-strategy**: for each strategy,
what distinguishes the seeds that reach canonical from those that don't?
Whatever that property is — and how it interacts with the bypass
penalty — is the canonical-reaching feature. Between-strategy
differences (random_hot vs biased) confound everything that varies
across strategies; within-strategy comparison isolates the property.

## Next moves (proposed, not committed)

A. **Reduce magnitude**: `lam_active_bypass = 1.0` or `0.5`. Tests
   whether the cascade is magnitude-driven (gentler push lets
   canonical-bound seeds reach canonical) or fundamental.

B. **Ramp during training**: lam=0 during search, ramp up during
   hardening. Tests whether the cascade is a "destination" or
   "trajectory" problem.

C. **Combined penalty**: active_path_bypass + uniform_mean_bypass at
   smaller weights. The combined term would push single-variable seeds
   (moderate uniform-mean) toward canonical (lower uniform-mean),
   addressing the cascade directly.

D. **Pivot to the 22 near-miss seeds**: trajectory inspection on those
   seeds to understand whether canonical was internally reached and
   abandoned (Observation 4 hypothesis from [05_failure_modes.md](../../docs/05_failure_modes.md)).
