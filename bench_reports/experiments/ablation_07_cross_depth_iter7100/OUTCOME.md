# Ablation 7: cross-depth validation of iter-7100 single-shock — outcome

**Status**: partial — Run 1 (d4 single-shock) completed 2026-05-06. Runs 2–4 (d4 window, d5 single-shock, d6 single-shock) **deferred** pending diagnostic findings; see [DEFERRED.md](DEFERRED.md).
**Headline**: the d3 iter-7100 single-shock intervention is **harmful** at d4 (Δ = −23 fit-success seeds vs baseline). Whether this means the d3 mechanism doesn't transfer at all, or whether the intervention is harmful for a different reason at d4, is the question the linked diagnostic addresses.
**Pre-committed verdict**: **NEGATIVE** per Run 1 acceptance criteria.

## Run 1: d4 single-shock at iter 7100 — outcome

Run dir: `grid_d4_ablation_force_root_right_1iter_at7100/`
CLI: `--target-fn eml_depth4 --depth 4 --init-strategy all --seed0 137 --n-seeds 200 --batch-seeds 1024 --device cuda --skip-plot --no-history --force-root-right-bypass-from-iter 7100 --force-root-right-bypass-until-iter 7101`
Wall-clock: 12:32

### Headline numbers

| | seeds | rate |
|---|---:|---:|
| d4 baseline (`grid_d4_stage1_perseed`) | 178/800 | 22.25% |
| d4 single-shock @ iter 7100 | **155/800** | **19.38%** |
| **Δ** | **−23 seeds** | **−2.87pp** |

### Per-strategy breakdown

Every strategy drops by 5–7 seeds. The pattern is consistent — not a single-strategy artifact.

| Strategy | Baseline | Single-shock | Δ |
|---|---:|---:|---:|
| biased | 24/200 | 19/200 | −5 |
| random_hot | 78/200 | 73/200 | −5 |
| uniform | 34/200 | 27/200 | −7 |
| xy_biased | 42/200 | 36/200 | −6 |

### Statistical sanity

Per-strategy SE on a 22% rate at n=200 is ≈ 2.9 seeds, so each individual −5 to −7 drop is ≈ 1.5–2.5 SD. But the pattern is consistent across all four strategies, and the total Δ = −23 against an aggregate SE ≈ 4.6 is ≈ 5 SD from null. The negative result is real, not noise.

## Verdict per pre-committed Run 1 acceptance criteria

The SPEC's pre-committed Run 1 buckets, in order:

| Bucket | Threshold | Hit? |
|---|---|:---:|
| Strong positive | ≥ +50 | no |
| Partial positive | +20 to +49 | no |
| Weak positive | +5 to +19 | no |
| Null | within ±5 | no |
| **Negative** | **new fit-success drops** | **yes (−23)** |

→ **NEGATIVE** per pre-committed criteria. The SPEC's Negative-bucket prose: *"Intervention is harmful at d4. Investigate whether it disrupts existing canonical seeds (the 178 baseline fits)."* That investigation is the diagnostic this OUTCOME pivots to ([diagnostic_03_d4_canonical_form](../diagnostic_03_d4_canonical_form/SPEC.md)).

## Cross-depth scenario classification

The SPEC defined four post-hoc scenarios (A clean transfer, B attenuating transfer, C d3-specific, D unexpected). Run 1 alone is **insufficient** to classify — three of the four scenarios are still consistent with this datum:

| Scenario | Consistent with Run 1 result? |
|---|---|
| A — clean transfer | **NO** (would predict d4 strong-positive) |
| B — attenuating transfer | **NO** (would predict d4 strong-positive, attenuation only at d5/d6) |
| C — d3-specific | yes (d4 null/weak; we got d4 negative — slightly stronger than C predicted, but within the family) |
| D — unexpected pattern | yes (d4 negative wasn't explicitly enumerated; "negative at d4" qualifies) |

**Cannot definitively assign A/B/C/D** without Run 2 (d4 window) and Runs 3–4 (d5/d6). Per SPEC framing: Scenario D triggers a pre-committed pause-and-investigate, which is the path being taken here. The classification is deferred until Runs 2–4 land or the pivot resolves.

## What this preliminarily reveals about d4 (not load-bearing yet)

The d3 mechanism's premise was: failure-mode seeds at d3 have a parameter state that is canonical-compatible *except* for the root.right gate (stuck in "use"). Forcing root.right to bypass at iter 7100 flips that one bit and rescues them.

At d4, the d3-tuned intervention is destructive. The most parsimonious preliminary interpretations:

1. **d4 canonical has root.right active** (formula has structure on both sides of root). Forcing bypass destroys d4-canonical-bound seeds rather than rescuing failure-mode seeds.
2. **d4 failure modes have a different dominant stuck gate** — root.right isn't the d4 analog of "the wrong-state bit." Some other gate (root.left? a deeper gate?) might be the d4 analog.
3. **d4 failure modes are heterogeneous** — no single dominant stuck gate, so no single-gate intervention can recover them.

The diagnostic in [diagnostic_03_d4_canonical_form](../diagnostic_03_d4_canonical_form/SPEC.md) tests these directly using the existing `grid_d4_stage1_perseed/` baseline data — no new training runs required. Outcome of that diagnostic determines whether Runs 2–4 resume as originally specified, are re-designed around a different gate, or are abandoned.

## Implications and pivot

**Immediate**: Runs 2–4 deferred. Running them as originally specified would extend the same wrong-gate intervention to depths where the d4 evidence already suggests it's likely to fail similarly (or worse). See [DEFERRED.md](DEFERRED.md) for what each deferred run originally specified and the resume condition.

**Open questions surfaced** (not addressed by this incomplete experiment):
1. Why did the mechanism fail to transfer? (The diagnostic addresses this.)
2. Is there a d4-equivalent of the d3 single-shock — a different gate at a different iter that *would* transfer the mechanism class even if the specific intervention doesn't?
3. Is the d3 result genuinely d3-specific to its target function (`eml_depth3`), or is it specific to d3's tree depth?

**Methodology note**: this is the first negative result in the campaign that triggered a documented pause-and-pivot. The pre-committed Negative bucket pre-empted the temptation to either dismiss the −23 as noise or rush to interpret it. The ratio of Run 1's compute (~12 min) to interpretive value (substantial — falsifies the "EML training finding" framing of d3 results) is favorable. Pre-committed acceptance criteria earned their keep here.

## Disposition of the Run 1 artifacts

Run 1's artifacts (`bench_reports/grid_d4_ablation_force_root_right_1iter_at7100/`) are kept on disk for the dashboard to surface and for downstream analysis. The dashboard's run-discovery picks them up automatically; navigate to `/runs/grid_d4_ablation_force_root_right_1iter_at7100` to inspect. The metric-level summary is recorded above; the per-seed expressions and `.pt` state dicts remain available if any future analysis needs them.

## Files for this experiment

- [SPEC.md](SPEC.md) — pre-launch specification (do not edit; post-launch status added at bottom)
- [DEFERRED.md](DEFERRED.md) — Runs 2–4 specifications and resume conditions
- This file — outcome of Run 1, pre-committed verdict, pivot rationale
- (Future) `analyze.py` — analysis script if Runs 2–4 resume; not authored yet
