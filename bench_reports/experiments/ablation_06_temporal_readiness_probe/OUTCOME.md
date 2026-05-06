# Ablation 6: 3-point swept-start probe (1-iter shocks at 7100, 7300, 7700) — outcome

**Status**: completed 2026-04-30 — established **front-loaded readiness with strict nested-subset structure**; iter-7100 single shock captures 86% of the 1000-iter window's gain
**Run names**: `..._1iter_at7100`, `..._1iter_at7300`, `..._1iter_at7700`
**Analysis**: [analyze.py](analyze.py)

## Outcome

| iter | fit-success | new fits | % of Ablation-4 new |
|---|---:|---:|---:|
| 7100 | 241 | **119** | **85.6%** |
| 7300 | 214 | 92 | 66.2% |
| 7500 | 195 | 73 | 52.5% |
| 7700 | 170 | 48 | 34.5% |

## Pairwise seed-overlap matrix

|  | 7100 | 7300 | 7500 | 7700 |
|---|---:|---:|---:|---:|
| 7100 | 119 | 92 | 73 | 48 |
| 7300 | 92 | 92 | 73 | 48 |
| 7500 | 73 | 73 | 73 | 48 |
| 7700 | 48 | 48 | 48 | 48 |

**Strict nested-subset chain**: 7700 ⊂ 7500 ⊂ 7300 ⊂ 7100. Every seed caught at iter X is also caught at every earlier iter X' < X. **No seed enters canonical-readiness between 7100 and 7700.** Seeds only LOSE readiness as iter advances.

## Drop-off rate: when each seed loses readiness

- 119 seeds entered readiness at or before iter 7100
- 27 of them dropped out of readiness in (7100, 7300]
- 19 dropped out in (7300, 7500]
- 25 dropped out in (7500, 7700]
- 48 still ready at 7700 (continue beyond probe)

## Mechanistic interpretation

The temporal-readiness distribution is **strongly front-loaded**: most seeds enter canonical-readiness at or before iter 7100 (shortly after entering hardening at iter 6000). They progressively drift out as training continues. A single shock at iter 7100 catches 86% of the seeds the 1000-iter window catches.

## Practical implication

A single 1-iter shock at iter 7100 produces 241/800 fit-success, vs the 1000-iter window's 261/800. **The single shock captures 86% of the 1000-iter window's gain (119 of 139 new fits) at essentially zero added compute.** This is a much cheaper intervention than continuous override.

The 20 missing seeds (caught by 1000-iter but not by any 4-point probe) become ready in iters not in our probe set OR require prolonged gradient pressure. These are a smaller follow-up question.

## Decision-relevant outcome

The probe was designed to discriminate between concentrated / smooth / front-loaded distributions:
- **Front-loaded** confirmed (119 → 92 → 73 → 48, monotone declining).
- **Multi-shock direction NOT NEEDED** — the four-probe union equals iter 7100 alone. Multi-shocks at later iters add nothing beyond a single shock at 7100.
- **Single-shock at iter 7100 is the recommended intervention**.
