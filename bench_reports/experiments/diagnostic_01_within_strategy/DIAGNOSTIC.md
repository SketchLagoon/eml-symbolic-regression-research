# Diagnostic 1: within-strategy comparison of fit-success vs no-fit

**Status**: completed 2026-04-30 — data captured below
**Source**: [analyze.py](analyze.py)
**Inputs**: `grid_d3_trajectory` (d3 baseline with `--save-history`)

## Method

For each strategy, split fit-success seeds from no-fit seeds. Compute
metrics at the first eval point (iter 200, closest-to-init proxy
since true init-state isn't preserved) and at the last eval point
(iter 8000). Within-strategy comparison isolates the canonical-
reaching property, controlling for everything that varies between
strategies.

## Crisp Finding 1: canonical-visiting is the bright-line predictor

| Strategy | Fit-success seeds visiting canonical | No-fit seeds visiting canonical |
|---|---:|---:|
| biased | 17/17 (100%) | 0/183 (0%) |
| random_hot | 71/71 (100%) | 0/129 (0%) |
| uniform | 15/15 (100%) | 0/185 (0%) |
| xy_biased | 19/19 (100%) | 0/181 (0%) |
| **TOTAL** | **122/122 (100%)** | **0/678 (0%)** |

**Every fit-success seed visits canonical at some eval point during
training. No no-fit seed ever does.** This generalizes the 22-near-
miss-seed finding from Ablation 3: the optimization landscape has no
"almost-reached canonical" trajectory. The visit is binary.

## Crisp Finding 2: init-level metrics don't predict outcome within-strategy

| Metric (at iter 200) | Largest within-strategy SNR | Strategy |
|---|---:|---|
| Uniform bypass_share | 0.21 | xy_biased |
| Active-path bypass | 0.23 | xy_biased |
| Gate extremity | 0.32 | xy_biased |
| Leaf max-prob | 0.88 | biased |

Most SNRs below 0.3 — within noise. Only biased's leaf max-prob
shows a moderate signal (0.88), and even that's modest. **Whatever
distinguishes fit-success from no-fit within a strategy is not a
simple init property visible at iter 200.** It's a property that
emerges during optimization, or a complex multi-dimensional pattern
not captured by single-axis metrics.

## Crisp Finding 3: endpoint metrics strongly separate outcomes

At iter 8000, active-path bypass is ~2.1 for fit-success and ~2.7-2.85
for no-fit, across all strategies. Within-strategy SNR up to 7.36
(biased). This is the same finding from Ablation 1's calibration
analysis — the metric works at the endpoint. The novelty here is
that the same metric at the start of training has no predictive
power, and the property emerges during training.

## Crisp Finding 4: random_hot's init geometry IS structurally different

| Property at iter 200 | random_hot | biased / uniform / xy_biased |
|---|---:|---:|
| Uniform-mean bypass | ~0.64 | ~0.91 |
| Active-path bypass | ~2.85 | ~2.13 |
| Gate extremity | ~0.70 | ~0.83 |

Random_hot's gates start *less committed* (extremity 0.70 vs 0.83).
The other three start with gates strongly committed to one side (most
near 0 or 1). This explains the penalty-robustness mystery: random_hot's
continuous trajectory is in the "low-bypass" region from the start, so
the active-path-bypass penalty doesn't have to displace it much. The
other three start with high bypass values that the penalty fights.

## Implications

The "init-strategy as cause of canonical-reaching" interpretation gets
sharpened: it's not that random_hot's init places seeds *closer to
canonical* (the within-strategy diagnostic shows init-level metrics
don't predict outcome). Random_hot's distinguishing feature is that its
init *doesn't commit gates strongly* — the optimizer has more freedom
to explore. The other strategies commit gates early, limiting which
optimization trajectories are reachable.

This re-frames the schedule intervention: rather than forcing specific
gates to bypass at specific times, the targeted intervention might be
*resetting* gates of stuck seeds to a less-committed state mid-training,
mimicking random_hot's init profile. That's a different mechanism than
the targeted "force root's right gate" the original framing proposed.

Both are worth testing. The "force root's right gate" intervention has
a sharp falsifiable prediction (do the 22 near-miss seeds reach
canonical?); the "reset gates to less-committed state" intervention is
broader but has weaker per-seed predictions.
