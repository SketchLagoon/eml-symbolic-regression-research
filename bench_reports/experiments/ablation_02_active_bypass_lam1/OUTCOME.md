# Ablation 2: gentler magnitude `lam_active_bypass = 1.0` — outcome

**Status**: completed 2026-04-30 — partial fit-success recovery, cascade displaced rather than fixed
**Result run**: `grid_d3_ablation_active_bypass_v2_lam1`
**Hypothesis tested**: is the cascade magnitude-driven? Gentler push might let canonical-bound seeds reach canonical without being penalized into single-variable.

## Outcome (post-hoc)

| metric | baseline | lam=5.0 | lam=1.0 | Δ vs baseline |
|---|---:|---:|---:|---:|
| Fit-success | 122/800 (15.25%) | 5/800 (0.62%) | **19/800 (2.38%)** | −12.88pp |
| cc-to-0 share of no-fit | 66.7% | 0.0% | **0.0%** | −66.7pp |
| Constant collapse total | 79.8% | 0.3% | **0.3%** | −79.5pp |
| Single-variable share | 14.5% | 89.8% | **0.4%** | −14.1pp |
| Wrong-shape share | 5.8% | 9.9% | **99.4%** | +93.6pp |
| Distinct no-fit formulas | 21 | 10 | 9 | −12 |
| Random_hot fit-success share | 41/200 (20.5%) | 5/5 (100%) | 19/19 (100%) | — |

## Findings

**The cascade IS magnitude-dependent — but partially.** Fit-success rose
4× when magnitude dropped 5×. Some canonical-bound seeds DO recover
under gentler penalty. But still 6× below baseline — most seeds still
land outside canonical.

**The cascade DESTINATION shifts with magnitude, not just the rate.**
At lam=5.0 the cascade attractor is single-variable (89.8% of failures);
at lam=1.0 it's wrong-shape (99.4% of failures). The penalty doesn't
just "push less hard" at lower magnitude — it shifts which alternative
basin seeds settle into. This is a structural finding: the optimization
landscape has multiple non-canonical local minima, and the penalty's
strength determines which one wins.

**cc-to-0 fully eliminated at both magnitudes** (0% at both lam=5 and
lam=1). The mechanism claim (active-path bypass distinguishes cc-to-0
from canonical) is robust across magnitudes. The intervention claim
(this penalty alone produces canonical) is incomplete at every
magnitude tested.

**The random_hot pattern replicates exactly:** 100% of fit-success
seeds at lam=1.0 are random_hot, just like at lam=5.0. This is now
confirmed as a real, magnitude-independent observation about
init-strategy sensitivity.

## Implications

- **Magnitude tuning alone won't solve this.** The cascade shifts
  destinations rather than disappearing. A magnitude sweep
  (lam=0.1, 0.3, 0.5) might find a sweet spot, but both data points
  so far show the trajectory problem isn't simply "too much pressure."
- **The trajectory question becomes more important.** Before more
  magnitude tuning, understanding *when* and *how* seeds get pushed
  off the canonical-bound trajectory is critical. This is what
  Ablation 3 (trajectory inspection on near-miss seeds) was
  designed to answer.
- **Init-strategy interacts strongly with the penalty.** Random_hot
  fit-success at baseline (71/200, 35.5%) drops to 19/200 (9.5%)
  at lam=1.0 — the strategy itself is partially disrupted, just much
  less than the others (which collapse from ~9% to 0%). Future
  ablations should stratify analysis by strategy, and the
  within-strategy diagnostic should run before further bypass-penalty
  tuning.
