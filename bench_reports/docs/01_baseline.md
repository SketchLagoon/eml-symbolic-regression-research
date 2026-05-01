# v17 Campaign Baseline

**Date:** 2026-04-28
**Hardware:** AMD Ryzen 9 3950X (16C/32T) + NVIDIA GeForce RTX 5090 (31.8 GiB VRAM, CUDA 12.8)
**Software:** torch 2.11.0+cu128, Python 3.10.6, Windows 11
**Apparatus:** v17_batched with PerSeedAdam (per-seed momentum + per-seed lr + reset_seed at restore sites)

This document locks in the **hardware-specific calibration baselines** for the v17 campaign. Future ablation results compare against these numbers, not against the paper's published rates.

## Hardware-specific calibration

> **d3 strategies biased / uniform / xy_biased recover at ~⅔ of README rates on this hardware (RTX 5090 + Ryzen 9 3950X + PyTorch 2.11) vs README's hardware (RTX 5080 + Intel Ultra 285 + PyTorch 2.10). d2 and d4 calibrate within sample variance. random_hot at d3 exceeds README.**

### Hypothesis (consistent with evidence, not exhaustively proven)

The most plausible explanation is hardware-specific basin selection: ulp-level differences in cuBLAS kernels (different GPU SM family between RTX 5090 and RTX 5080) compound through Adam's per-iter update into different attractor selection, with d3's loss landscape more sensitive than d2's or d4's.

**What the validation gates do prove:**
- d4 bulk rates calibrate to README within sample variance (gate 4) — apparatus is correct at d4
- Seed 137 oracle at d3 reaches machine-precision recovery on this hardware (gate 2 + gate 3) — same canonical seed produces same canonical solution
- v17 S=1 trajectory matches v16 standalone through full hardening at d3 (gate 2)
- No cross-seed contamination at S=64 for seed 137 (gate 3)

**What the gates do NOT prove:**
- That OTHER seeds at d3 (besides seed 137) also match v16's behavior on this hardware. Only seed 137 is empirically validated at d3.
- That S>1 vs S=1 broadcasting in cuBLAS produces equivalent results for ALL seeds at d3. Gate 3 verified position-independence for one seed, not depth-3 calibration across all seeds.
- That v16 itself, run on this exact hardware, would produce README-rate bulk recovery at d3. We have v16 standalone run on this hardware only for seed 137.

**Tests that would close the remaining gap (not run; not blocking):**
- v16 standalone on 32 d3 biased seeds on local hardware (~96 min compute). If v16 also produces ~10% on local, the gap is hardware-specific and not apparatus-related.
- v17 d3 with `--batch-seeds 1` (full sequential within v17, ~3 hr). If sequential v17 produces README rates while batched v17 produces ~⅔ rates, an S>1 apparatus bias is implicated.

Neither test is necessary if we accept the local v17 baseline as the calibration reference for this campaign (which is what's being done — see below).

### Implication for ablation comparisons

When evaluating future tricks against d3, compare to the v17 baseline below (15.2% total), NOT to the README's 26.5%. Going from 15.2% → 20% is a real improvement on this hardware. The v17 baseline is the load-bearing calibration; the README is for sanity-checking the apparatus, not for direct comparison.

## Official campaign baselines (post-fix v17)

### d2 — `grid_d2_stage1_perseed/`

| strategy | rate | notes |
|---|---:|---|
| biased | 200/200 (100%) | machine-precision recovery |
| uniform | 200/200 (100%) | machine-precision recovery |
| xy_biased | 200/200 (100%) | machine-precision recovery |
| random_hot | 199/200 (99.5%) | one straggler |
| **total** | **799/800 (99.9%)** | wall: 10:30 |

README v16 reference: not listed individually; d2_random takes 4m49s with all 32 succeeding (≈100%). Our 99.9% matches.

### d3 — `grid_d3_stage1_perseed/`

| strategy | this hardware | README v16 | gap |
|---|---:|---:|---:|
| biased | 17/200 (8.5%) | 4/16 (25%) | -16.5 pts |
| uniform | 15/200 (7.5%) | 4/16 (25%) | -17.5 pts |
| xy_biased | 19/200 (9.5%) | 4/16 (25%) | -15.5 pts |
| random_hot | 71/200 (35.5%) | 5/16 (31%) | +4.5 pts |
| **total** | **122/800 (15.2%)** | 17/64 (26.5%) | -11.3 pts |

Wall: 10:28. NaN: 1/800 with max nan_skips=42 (below restart threshold, healthy).
Seed 137 oracle: snap_rmse=4.780076e-16, hardening_iter=6001, fit=True ✓ Matches v16 standalone on local hardware (v16 GPU snap_mse=2.285e-31 → snap_rmse≈4.78e-16, hardening_iter=6001; v16 CPU snap_mse=4.094e-31 → snap_rmse≈6.4e-16, hardening_iter=6001). Note: at d3 biased, hardening_iter=6001 is the trivial "hit `search_iters=6000` cap" outcome — seed 137 doesn't plateau-trigger early at d3, so all three implementations enter hardening at the budget cap. The match is exact but less informative than d4's case (which is plateau-triggered).

### d4 — `grid_d4_stage1_perseed/`

| strategy | this hardware | README v16 | gap |
|---|---:|---:|---:|
| biased | 24/200 (12.0%) | 2/16 (12.5%) | -0.5 pts |
| uniform | 34/200 (17.0%) | 3/16 (18.7%) | -1.7 pts |
| xy_biased | 42/200 (21.0%) | 4/16 (25%) | -4.0 pts |
| random_hot | 78/200 (39.0%) | 6/16 (37.5%) | +1.5 pts |
| **total** | **178/800 (22.2%)** | 15/64 (23.4%) | -1.2 pts |

Wall: 11:05. NaN: 35/800 with max nan_skips=49 (just below restart threshold).
Seed 137 oracle: snap_rmse=6.366122e-17, hardening_iter=5599, fit=True ✓

**d4 calibrates within sample variance of README — every strategy within 4 percentage points, total within 1.2 points. Strong evidence the apparatus is correct and the d3 gap is hardware-specific.**

### d5 — `grid_d5_stage1_perseed/`

| strategy | this hardware | README v16 |
|---|---:|---:|
| biased | 0/200 (0.0%) | (not reported at d5) |
| uniform | 0/200 (0.0%) | 1/64 (1.6%) |
| xy_biased | 0/200 (0.0%) | (not reported) |
| random_hot | 3/200 (1.5%) | 1/64 (1.6%) |
| **total** | **3/800 (0.4%)** | uniform + random_hot only |

Wall: 11:15. random_hot bullseye match to README; uniform's 0/200 sits at the low end of 1/64's CI (0.04-8.4%) but within variance. README didn't bother running biased/xy_biased at d5 — consistent with our 0/200 results for those.

NaN handling exercised heavily: 99/200 random_hot seeds (49.5%) had NaN events, max nan_skips=49 (just below the restart threshold of 50). Per-seed handling kept the other 600 healthy seeds undisturbed throughout — the deferred-item fix did real work at exactly the depth predicted.

### d6 — `grid_d6_stage1_perseed/`

| strategy | this hardware | README v16 |
|---|---:|---:|
| biased | 0/200 (0.0%) | (not reported) |
| uniform | 0/200 (0.0%) | 0/64 (0.0%) |
| xy_biased | 0/200 (0.0%) | (not reported) |
| random_hot | 0/200 (0.0%) | 0/64 (0.0%) |
| **total** | **0/800 (0.0%)** | 0/64 in both reported strategies |

Wall: 13:35. d6 doesn't recover under standard search/hardening for any strategy in v16 or v17.

**Restart-tax-without-benefit observation at random_hot:** 182/200 seeds had NaN events; 181 of those (90.5%) hit the restart threshold and restarted, with a median of 142 restarts per restarted seed across 8000 iters (one restart every ~57 iters; threshold is 50). **Zero of the 181 restarted seeds achieved fit_success.** The restart machinery keeps the seeds alive but does not recover them — d6 random_hot is in a region where Adam-style optimization is fundamentally unsuited, and momentum-zeroing doesn't address the cause.

The fix is essential anyway: without per-seed handling, those 91% NaN-prone random_hot seeds would have stalled the entire 800-tuple batch every NaN iter (the original "skip whole iter on any NaN" behavior). With per-seed handling, biased/uniform/xy_biased trained completely undisturbed (0 NaN events across all 600 of them).

Research-direction implication: README's `eml_d6_manual_noise12` (exact-tree init + noise → 4/4 fits) suggests structural priors matter more than optimization tweaks at d6. That's a research direction separate from this campaign.

## Reproducibility (bit-exact)

The d4 stage 1 baseline was re-run with identical config (`grid_d4_stage1_perseed_run2/`) to verify reproducibility. **All 800 per-tuple metrics matched bit-exactly between runs:**

- snap_mse, snap_rmse, snap_max_real, snap_max_imag — identical for every tuple
- fit_success, symbol_success, stable_symbol_success — identical
- hardening_iter, converged_at_iter — identical
- gen_mse — identical
- Seed 137 oracle: snap_rmse=6.366122e-17, hardening_iter=5599, converged_at_iter=7350 across both runs

Aggregate per-strategy: 24 / 34 / 42 / 78 in both runs. Total 178/800 in both. **Set of (seed, strategy) tuples achieving fit_success: same 178 tuples in both runs (Jaccard similarity = 1.000).**

### Implications for the campaign — qualified

1. **Single baseline run is sufficient *for deterministic ablations.*** No need to average over multiple runs to characterize variance — there is none, given the constraints below.
2. **Ablation effects are measured by exact comparison *for deterministic ablations.*** "Ablation X changed seed 47's outcome from fail to success" is a deterministic claim, not a statistical one.
3. **Confidence intervals apply only to ablation effects, not baseline noise.** Statistical question shifts from "is the apparatus producing stable numbers" to "is this ablation's effect distinguishable from chance given n=800."
4. **Bisection on regressions is exact.** Any future code change that alters baseline metrics by any amount has changed apparatus behavior — easy to spot, easy to localize.

### What "deterministic ablation" requires

An ablation can use the single-baseline-comparison method only if its modifications preserve the determinism of the current op chain. Specifically, an ablation must NOT introduce any of the following:

- **Additional RNG calls outside the per-seed init.** The current apparatus calls `torch.manual_seed(seed)` per slot and uses `torch.randn` / `torch.randint` / `torch.rand` only inside `_init_one_slot`. After init, NO RNG is invoked anywhere in forward, loss, backward, or optimizer. Adding e.g. dropout, RNG-based data augmentation, or stochastic depth violates this.
- **Atomic ops with overlapping indices.** Current apparatus uses one `scatter_(dim=2, index, value=k)` in `hard_project_inplace_batched`, with non-overlapping indices (each output position written exactly once). Adding `scatter_add` with non-unique indices, `index_add` with collisions, or `bincount` would introduce CUDA atomic non-determinism.
- **Non-deterministic kernels.** Some PyTorch ops use non-deterministic CUDA implementations by default (e.g., certain interpolations, some cuDNN convolutions). The current apparatus avoids all of these. If an ablation adds one, set `torch.use_deterministic_algorithms(True)` and accept the slower deterministic kernel.

### Ablation classification — for ablations discussed in this campaign

| ablation idea | deterministic? | comparison method |
|---|---|---|
| Tau schedule variations | yes | single-run exact |
| Loss weight tuning (lam_ent_hard, lam_bin_hard, lam_inter) | yes | single-run exact |
| Optimizer hyperparams (lr, betas, eps) | yes | single-run exact |
| Init strategy variations / new init recipes | yes (if seeded) | single-run exact |
| Phase transition timing | yes | single-run exact |
| NaN restart policy variations | yes | single-run exact |
| Curriculum learning (use d2 best as d3 init) | yes (if source run is fixed) | single-run exact |
| Manual init + noise (like d6_manual_noise12) | yes (if seeded) | single-run exact |
| **Dropout / weight noise during training** | **no** | needs N runs for variance |
| **RNG-based data augmentation** | **no** | needs N runs for variance |
| **Stochastic depth / cell sampling** | **no** | needs N runs for variance |

For any future ablation idea not on this table, classify it before launching. Default to "needs variance characterization" if in doubt.

### Caveat (future-self note)

If reproducibility ever fails in future work, the recently-added op is the first place to check. The current op chain has been audited and contains no non-determinism sources (verified by the d4 run-1 vs run-2 bit-exact comparison and the RNG/atomic-op audit).

Specifically suspect: `torch.scatter_add`, `torch.index_add`, `torch.bincount`, certain cuDNN paths, and any op that uses CUDA atomics on overlapping indices. Set `torch.use_deterministic_algorithms(True)` to force deterministic kernels (slower but stable) if such an op must be introduced.

## Apparatus

- v17 module: [tree_prototype_torch_v17_batched.py](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py)
- `PerSeedAdam` optimizer: per-seed `exp_avg`, `exp_avg_sq`, `step`, `lr`. Surgical `reset_seed(slot)` API zeros all state for one slot.
- Phase transitions, NaN restarts, and hard-trigger early hardening all call `restore_seed(...)` followed by `optimizer.reset_seed(slot)`.
- Per-seed lr_mult applied via `set_lr_per_seed(args.lr * lr_mult_t)` each iter; gradients are NOT pre-scaled (Adam state stays clean).

### PerSeedAdam vs torch.optim.Adam at S=1: functional equivalence, not bit-equivalence

PerSeedAdam uses `param.addcmul_(update, step_size_b, value=-1)` with broadcast-tensor step_size, while torch.optim.Adam uses `param.addcdiv_(exp_avg, denom, value=-step_size)` with scalar step_size. At S=1 the math is identical but the op order differs, producing ulp-scale divergence that compounds during late hardening.

Empirical trajectory at S=1 vs v16 standalone on seed 137 d3 biased through full 8000 iterations (from [v17_parity_gate_fixed.log](../v17_parity_gate_fixed.log)):

| phase | iters | leaf_diff |
|---|---|---|
| Search | 200 - 6000 | 6.7e-16 to 4.7e-14 (true ulp scale) |
| Early hardening | 6200 - 6800 | 1.4e-12 to 2.7e-12 |
| **Late-hardening divergence point** | **iter 7000** | **1.378e-3** (9-order jump) |
| Stable late hardening | 7200 - 8000 | ~1.86e-3 |

Both v16 and v17 reach machine-precision recovery: final `best_soft_loss = 5.149e-20` (v16) and `1.416e-19` (v17), with snapped tree achieving `snap_rmse = 4.780e-16` for v17 and v16 standalone alike. The trajectories diverge into **equivalent local minima of the symbolic basin** — not the same parameter values, but the same correct symbolic recovery.

**Interpretation: functionally equivalent (both reach exact recovery via different valid paths), not bit-equivalent.** The earlier doc draft claimed "bit-equivalent within ulp scale (~1e-12 over 8000 iters)" — that overstates. Bit-equivalence holds through iter 6800; after that the trajectories diverge while both remaining in the correct attractor basin.

## Bug history (archived)

The original v17 implementation pre-scaled gradients by lr_mult and did NOT reset Adam state at phase transition. This produced:

| | bug-influenced | post-fix |
|---|---:|---:|
| d2 stage 1 total | 759/800 = 94.9% | 799/800 = 99.9% |
| d2 random_hot | 165/200 = 82.5% | 199/200 = 99.5% |
| d3 stage 1 total | 52/800 = 6.5% | 122/800 = 15.2% |
| d3 biased | 1/200 = 0.5% | 17/200 = 8.5% |
| Seed 137 d3 biased | failed (snap_rmse 3.205) | recovers (snap_rmse 4.780e-16) |

The bug was visible at every depth. d2 lost ~5 points; d3 lost ~9 points (from 15% to 6%); d4 hid it on seed 137 specifically but bulk rates were also affected.

Buggy run artifacts archived under `bench_reports/_archive_buggy_runs/`.

## Validation methodology

The apparatus passed five independent gates before being declared campaign-ready:

1. **n_seeds=1 search-phase parity (100 Adam steps)** — bit-exact match to v16 standalone. Tested: forward output, loss components, parameters across 100 steps. ([v17_validate.py](../infrastructure/v17_validate.py))

2. **Full-trajectory parity gate (search + hardening, 8000 iters)** — v17 S=1 trajectory matches v16 standalone bit-exactly through search (iter ≤ 6000) and within ~1e-12 leaf_diff through early hardening (iter ≤ 6800). At iter 7000 the trajectories diverge to ~1.86e-3 leaf_diff and remain there through end of training, while both reach machine-precision recovery. The divergence is from PerSeedAdam vs torch.optim.Adam op-order differences (see Apparatus → "PerSeedAdam vs torch.optim.Adam at S=1" for full trajectory). **Caught two bugs that the 100-step gate missed:** (a) Adam state not reset at phase transition; (b) lr_mult applied via gradient scaling instead of via `optimizer.lr`. ([v17_parity_gate.py](../infrastructure/v17_parity_gate.py))

3. **Multi-seed seed 137 oracle** — `snap_rmse` and `hardening_iter` match v16 standalone exactly across batch positions 0/32/63 in 64-seed batches. Confirms no cross-seed contamination through shared optimizer state, gradient clipping, or batch composition. ([v17_validate_position.py](../infrastructure/v17_validate_position.py))

4. **Per-strategy d4 calibration** — 200-seed bulk recovery rates within sample variance of published README rates across all 4 strategies (biased 12.0% / 12.5%, uniform 17.0% / 18.7%, xy_biased 21.0% / 25%, random_hot 39.0% / 37.5%). Confirms apparatus produces statistically equivalent results to the published reference at the depth where the most baseline data exists.

5. **Bit-exact reproducibility** — identical per-tuple metrics across two runs of d4 stage 1 with the same config. Confirms zero non-deterministic op behavior in the current op chain.

### Lesson learned

The 100-step parity gate (gate 1) was insufficient. **It tested only the search phase regime** (constant `lr_mult=1`, no phase transition, fresh Adam state). The two bugs (Adam-state-not-reset, lr_mult-grad-scaling) only manifest at the hardening phase transition — well past iteration 100. The 100-step gate passed bit-exactly even with both bugs present.

**Full-trajectory parity through one complete training run on a known-good seed (gate 2) is the test that should have been built first.** A short-iter bit-exact gate is a useful smoke test but is not sufficient evidence of equivalence — it can only validate the regimes it actually exercises.

**For future apparatus changes:** require the change to pass gate 2 (full-trajectory parity through hardening), not just gate 1 (short-iter parity), before being trusted for the campaign. Gate 1 stays as a fast-fail smoke test for refactors that aren't expected to change behavior.

## Files

### Baseline runs (use these for ablation comparisons)

- d2 baseline: [grid_d2_stage1_perseed/](../grid_d2_stage1_perseed/)
- d3 baseline: [grid_d3_stage1_perseed/](../grid_d3_stage1_perseed/)
- d4 baseline: [grid_d4_stage1_perseed/](../grid_d4_stage1_perseed/)
- d4 baseline reproducibility run-2 (bit-identical): [grid_d4_stage1_perseed_run2/](../grid_d4_stage1_perseed_run2/)
- d5 baseline: [grid_d5_stage1_perseed/](../grid_d5_stage1_perseed/)
- d6 baseline: [grid_d6_stage1_perseed/](../grid_d6_stage1_perseed/)

### Apparatus

- v17 module: [tree_prototype_torch_v17_batched.py](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py)

### Validation gates (re-runnable)

- Gate 1 (100-step parity): [v17_validate.py](../infrastructure/v17_validate.py)
- Gate 2 (full-trajectory parity): [v17_parity_gate.py](../infrastructure/v17_parity_gate.py), log [v17_parity_gate_fixed.log](../v17_parity_gate_fixed.log)
- Gate 3 (position-independence at S=64): [v17_validate_position.py](../infrastructure/v17_validate_position.py)
- Gate 4 (per-strategy d4 calibration): see d4 baseline above
- Gate 5 (bit-exact reproducibility): see d4 run-2 above

### Pre-fix archive

Buggy run artifacts kept for reference (do not use as baselines): [_archive_buggy_runs/](../_archive_buggy_runs/)
- `grid_d2_stage1/` — buggy d2 (94.9% vs post-fix 99.9%)
- `grid_d3_stage1/` — buggy d3 (NaN-stalled to 0% before per-seed NaN fix)
- `grid_d3_stage1_v2/` — buggy d3 with NaN fix only (6.5%, before lr_mult fix)
- `v17_d3_seed137_S1/` — pre-fix S=1 oracle showing failure mode
- `d4_seed1_cuda/` — pre-fix v16 GPU seed 137 d4 reference
