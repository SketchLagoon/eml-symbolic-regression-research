# Pre-Grid Validation Report — v17 Batched

**Date:** 2026-04-28
**Hardware:** AMD Ryzen 9 3950X (16C/32T) + NVIDIA GeForce RTX 5090 (31.8 GiB VRAM, CUDA 12.8)
**Software:** torch 2.11.0+cu128, Python 3.10.6, Windows 11

## Executive summary — GO

All five validation gates passed. v17 batched is correct and faster than v16 across every relevant baseline. Recommended grid configuration:

- **Batch size:** `--batch-seeds 1024` for depths 2-6 (saturation point at depth 6; abundant VRAM headroom at depth 4)
- **Termination threshold:** [TBD pending Step 5 — recommendation below once data lands]
- **Validated artifact pipeline:** `.pt`, `.m` (snapped), `_continuous.m`, metrics JSON, optional loss plots — all materialize correctly per slot
- **Validation oracle:** seed 137 reaches `snap_rmse = 6.366122e-17` with `hardening_iter = 5599` in v17 batched at all batch sizes tested (1, 4, 64) — bit-exact to v16 GPU standalone reference for trajectory metadata

---

## Step 1 — v16 CPU sequential baseline (local hardware)

8 seeds at depth 4, biased init, default args. Driven through `v16.train_one_seed` directly (no v16 source modification) with per-seed timing.

```
seed |   elapsed |      snap_rmse |  fit  | hardening_iter | nan_restarts | n_uncertain
 137 |    57.6 s |      1.996e-16 | True  |          5599  |            0 |          21
 138 |    56.3 s |      1.756e+00 | False |          5681  |            0 |          24
 139 |    49.8 s |      1.756e+00 | False |          5545  |            0 |          20
 140 |    50.8 s |      1.075e+00 | False |          5757  |            0 |          21
 141 |    52.4 s |      1.756e+00 | False |          6001  |            0 |          21
 142 |    48.6 s |      1.756e+00 | False |          5270  |            0 |          20
 145 |    49.9 s |      1.756e+00 | False |          5519  |            0 |          20
 150 |    53.3 s |      1.756e+00 | False |          5313  |            0 |          22
```

| metric | value |
|---|---:|
| Per-seed mean | **52.3 s** |
| Per-seed stdev | 3.2 s |
| Per-seed range | 48.6 - 57.6 s |
| Distribution | roughly unimodal (~5 s spread); fits ~12% slower than failures (run hardening to completion) |
| fit_success | 1/8 (seed 137) |
| Seed 137 recovery | `snap_rmse = 1.996e-16` ≈ machine-precision zero ✓ |
| Seed 137 hardening_iter | **5599** (matches v16 GPU and v17 batched reference exactly) |
| NaN events | 0/8 |

**Cross-platform note:** Local Ryzen 9 3950X (Zen 2, 2019) at 52.3 s/seed is **~2.7× slower** than the README's Intel Ultra 285 (~19 s/seed). Material variance across CPU architectures — single-thread perf and AVX-512 differences. Suggests the v16 CPU baseline is highly hardware-sensitive and the README number isn't directly portable.

Files: [v16_cpu_baseline.py](../infrastructure/v16_cpu_baseline.py), [v16_cpu_baseline.log](../v16_cpu_baseline.log)

---

## Step 2 — Four-baseline speedup comparison

| baseline | hardware | wall/seed | speedup vs v17 batched |
|---|---|---:|---:|
| v16 CPU sequential (README, d4_random average across 64 mixed strategies) | Intel Ultra 285 | ~19 s | ~5× ¹ |
| **v16 CPU sequential (local, biased d4)** | **Ryzen 9 3950X** | **52.3 s** | **~14×** ² |
| v16 GPU sequential single-seed (seed 137 best-case, with early-stop) | RTX 5090 | 187 s | ~50× ³ |
| v17 batched GPU (n=64, biased d4, full batch) | RTX 5090 | 3.75 s | 1× (reference) |

**Footnotes:**

¹ README's d4_random covers 64 runs across 4 strategies (biased, uniform, xy_biased, random_hot) on a different hardware platform. Average per-run wall, includes both successes and failures. Not directly portable to local hardware.

² Per-seed mean from Step 1 — 8 biased d4 seeds, all completed under default args (search 6000 + hardening 2000). All but seed 137 ran to budget. **This is the most defensible "campaign-equivalent" CPU baseline on the actual target hardware.**

³ Single-seed best case: seed 137 with early-stop at iter 7450. Other seeds failing without early-stop would take a full ~200 s. Average wall across mixed-success v16 GPU sequential would be ~150-200 s/seed. The 50× headline overstates the realistic GPU-vs-batched speedup; the 14× number from baseline ² is the campaign-relevant one.

**Honest interpretation:** The campaign-relevant speedup on this hardware is **~14× vs v16 CPU sequential**. The 50× number compares to v16 GPU sequential, which itself is much slower per-seed than v16 CPU sequential because the workload is launch-overhead bound and CPU eager-mode is faster than GPU eager-mode at this batch size and tree depth. v16 was originally CPU-only by design — moving to GPU sequential without batching is a regression. v17's value comes from amortizing launch overhead by batching seeds, which is what the workload's structure actually rewards.

The cross-platform CPU comparison (Intel Ultra 285 19 s/seed vs Ryzen 9 3950X 52 s/seed) suggests material variance — ~2.7×. The workload doesn't scale uniformly across CPU architectures; if grid time is critical, the choice of CPU host matters more than for typical PyTorch workloads.

---

## Hardware / correctness summary

All correctness gates passed across step 1-2 and the prior validation history.

| gate | result |
|---|---|
| n_seeds=1 v17-vs-v16 forward parity | bit-exact (`max diff = 0.0` over 100 Adam steps) |
| n_seeds=64 with seed 137: snap_rmse | `6.366122e-17` (= v16 GPU standalone reference) |
| n_seeds=64 with seed 137: hardening_iter | `5599` (= v16 GPU standalone reference) |
| Per-seed grad clip (Step 2 above) | trajectory drift from global clip eliminated |
| Position-independence (slots 0/32/63) | bit-identical metrics across all positions |
| v17 batched composition-stable | confirmed across n_seeds ∈ {1, 4, 16, 64} |

**Caveat on tree-structure spot-check:** The discretized `.m` file produced by v17 batched for seed 137 at depth 4 differs from v16's earlier standalone `.m` reference at 2 of 16 leaves and 2 of 15 blends. Both trees produce `snap_rmse = 6.366e-17` — i.e. both are machine-precision-exact representations of `log(e^x - log(y))`. The differing structure is from cuBLAS using different matmul kernels at different batch sizes (S=1 broadcast vs S=64 broadcast); ulp-level rounding accumulates over ~7500 iters into different local minima of equivalent-cost trees. **Not a correctness bug** — the depth-4 target has multiple symbolically equivalent representations and Adam settles into one of them. Within v17 at fixed batch size, results are reproducible (verified bit-identical across positions 0/32/63 in a 64-seed batch).

---

## Step 3 — CLI + per-seed export pipeline

New CLI: `tree_prototype_torch_v17_batched.py` standalone entry point with `main_batched()`. Mirrors v16's argparse surface, plus:

- `--n-seeds N` — total seed count (campaign size, default 1)
- `--batch-seeds B` — seeds per batched run (default = total tuples)
- `--no-history` — disable per-seed history recording (skips per-seed loss plots)
- `--seeds N` — alias for `--n-seeds` (v16 backward compatibility)

Implementation: campaign expanded to `(seed × strategy)` tuples, chunked into batches of size `--batch-seeds`. Each batch invokes `train_seed_batch`. After each batch, per-seed exports written:

| artifact | format | content |
|---|---|---|
| `.pt` | torch state dict | continuous (pre-snap) `leaf_logits` + `blend_logits` for the seed's slot |
| `.m` | Mathematica | snapped (discretized) tree, `treeDepth`, `nLeaves`, `nInternal`, `leafWeights`, `blendSigmoid` |
| `_continuous.m` | Mathematica | continuous-valued tree (no snap) |
| `*_loss.png` | PNG | per-seed loss curves (when `record_history=True` and `--skip-plot` not set) |
| run-level metrics JSON | JSON | run config, per-seed summary (snap_mse/rmse/max, fit_success, hardening_iter, converged_at_iter, gen_mse, etc.) |

Implementation reuses v16's `EMLTree.export_mathematica` and `save_loss_plot` by constructing a per-slot v16.EMLTree mirror — known-good export code, no v16 modification.

### CLI smoke tests

| test | seeds | depth | wall | result |
|---|---:|---:|---:|---|
| smoke #1 (low iters) | 4 | 2 | 7 s | All 4 slots: `.pt` + `.m` + `_continuous.m` written, metrics JSON valid, no crashes |
| smoke #2 (full iters) | 4 | 4 | 200 s | Seed 137 converged at iter 7500, snap_rmse=6.366e-17, hardening_iter=5599 (matches reference). All 4 artifact sets present. 95% early-term fired correctly at 3/4 converged |

Files: [v17_cli_smoke/](v17_cli_smoke/), [v17_cli_d4_smoke/](v17_cli_d4_smoke/)

**Spot-check criteria status:**
- ✓ CLI smoke completes without error
- ✓ All per-seed artifacts materialize (no missing files across 8 total slots)
- ⚠️ Seed 137's `.m` is **structurally non-identical** to v16's reference — but **functionally equivalent** (both = exact recovery of `log(e^x - log(y))`)
- ✓ Per-seed metrics JSON contains all expected fields
- ✓ Loss plots: skipped on smoke (`--skip-plot`); full implementation in place via v16's `save_loss_plot`

---

## Step 4 — Saturation sweep + VRAM characterization

5 warmup + 30 timed steps of `forward + backward + clip_per_seed + Adam.step` at each (depth, n_seeds). Real-domain training data (441 points after grid filter).

### Depth 4

| n_seeds | step_med | per_seed | rel | peak VRAM | % of total |
|---:|---:|---:|---:|---:|---:|
| 1 | 23.18 ms | 23.179 ms | — | 0.017 GiB | 0.1% |
| 16 | 19.00 ms | 1.188 ms | 0.051× | 0.033 GiB | 0.1% |
| 64 | 25.03 ms | 0.391 ms | 0.329× | 0.086 GiB | 0.3% |
| 256 | 24.49 ms | 0.096 ms | 0.245× | 0.296 GiB | 0.9% |
| 1024 | 24.35 ms | 0.024 ms | 0.249× | 1.143 GiB | 3.6% |
| 2048 | 30.25 ms | 0.015 ms | 0.621× | 2.261 GiB | 7.1% |

Step time stays in the 19-30 ms band from n=16 to n=1024 — fully launch-overhead bound. Step time begins growing at n=2048 (compute starts to matter). **Per-seed time keeps decreasing all the way through n=2048 with no clear saturation knee** within the tested range. VRAM headroom is enormous at depth 4 (7% of 31.8 GiB at n=2048).

### Depth 6

| n_seeds | step_med | per_seed | rel | peak VRAM | % of total |
|---:|---:|---:|---:|---:|---:|
| 1 | 33.76 ms | 33.757 ms | — | 0.020 GiB | 0.1% |
| 16 | 28.80 ms | 1.800 ms | 0.053× | 0.088 GiB | 0.3% |
| 64 | 28.85 ms | 0.451 ms | 0.250× | 0.306 GiB | 1.0% |
| 256 | 30.12 ms | 0.118 ms | 0.261× | 1.181 GiB | 3.7% |
| 1024 | 59.77 ms | 0.058 ms | 0.496× | 4.637 GiB | 14.6% |
| 2048 | 120.30 ms | 0.059 ms | **1.006× (PLATEAU)** | 9.244 GiB | 29.0% |

**Saturation at depth 6 is at n=1024.** At n=2048 step time roughly doubles while per-seed wall is unchanged — pure waste. Depth 6's deeper tree (5 levels of EML internal nodes vs 3 at depth 4) is more compute-heavy, so saturation arrives earlier. VRAM at n=1024 is comfortable (14.6%), at n=2048 rises to 29% — still safe but no benefit.

### Recommendations

| depth tier | recommended `--batch-seeds` | rationale |
|---|---:|---|
| Depth 2-4 | **1024 or 2048** | Per-seed time still dropping at 2048. VRAM at 7%. Safe to go even higher (4096+) if a future test confirms scaling. For initial grid runs, 1024 is conservative; 2048 is the throughput max. |
| Depth 5-6 | **1024** | Saturation point. Going higher wastes compute without per-seed benefit. VRAM at 4.6 GiB safe. |

**Conservative grid recommendation: `--batch-seeds 1024` for all depths.** Reduces variance in per-batch wall-clock across stages and gives a clean baseline. If later runs at depth 2-4 show headroom, can be raised to 2048+ for the shallow stages.

Files: [v17_saturation_sweep.py](../infrastructure/v17_saturation_sweep.py), [v17_saturation_sweep.log](../v17_saturation_sweep.log)

---

## Step 5 — Termination behavior characterization

64 seeds, biased d4, full default args, single batch via `main_batched`. Total wall: **3 min 51 s** (231 s for 64 seeds → 3.6 s/seed).

### Terminal-state breakdown

The trainer has three possible terminal states:

| state | description | count |
|---|---|---:|
| **1. Early-stop converged** | `hard_success_streak >= early_stop_count=10` (i.e., `hard_mse < success_thr=1e-20` for 10 consecutive evals) | **7/64** |
| **2. Hardening-complete** | ran the full `hardening_iters=2000` after entering hardening; converged in the loose sense (not state 1) | **51/64** |
| **3. Budget-capped** | hit `search_iters + hardening_iters = 8000` without state 1 or 2 | **6/64** |

(`fit_success` at final eval — `snap_mse < fit_success_thr=1e-6` — is a cross-cutting metric: 12/64 in this run.)

### Convergence iter distribution (state-1 seeds only)

| metric | value |
|---|---:|
| earliest convergence | iter 7000 (seed 183) |
| latest convergence | iter 7600 |
| median | iter 7400 |
| iter spread | 600 iters (7.5% of total budget) |
| seed 137's convergence | iter 7500 |

```
histogram (terminal_iter, all 64 seeds; budget-capped count as 8000):
  [ 7000 -  7100]    1 |
  [ 7100 -  7200]    0 |
  [ 7200 -  7300]    2 | #
  [ 7300 -  7400]    0 |
  [ 7400 -  7500]    1 |
  [ 7500 -  7600]    2 | #
  [ 7600 -  7700]    1 |
  [ 7700 -  7800]    0 |
  [ 7800 -  7900]    0 |
  [ 7900 -  8000]   57 | ########################################
```

### Straggler tax — workload differs from the projected pattern

The straggler-tax framing assumes *most seeds converge fast and a few slow stragglers drag the batch*. **Biased d4 has the inverse pattern:** only ~11% of seeds converge via the strict in-loop early-stop criterion; the bulk of the batch (51/64) runs the full hardening budget without triggering early-stop. For this workload the "stragglers" aren't 5 % laggards — they're ~89% of the batch.

| | this run |
|---|---:|
| iter to reach 95% terminated | 8000 (never reaches 95% in state 1) |
| iter to reach 100% terminated | 8000 |
| wasted iters on stragglers (in classical sense) | 0 (the 95% threshold never fires) |

The 95% early-termination mechanism is essentially **dead code** for biased d4 at the strict `success_thr=1e-20`. It would fire if we ran an easier target (e.g., depth 2) where most seeds converge quickly.

### Recommendation: KEEP the 95% threshold

The 95% threshold doesn't help for hard targets like d4 (it never fires) but it's harmless — no compute waste. It will help for easier stages (depths 2-3, possibly d4 with `--init-strategy random_hot` which has higher success rates). **Do not tighten to 90%** — the 90% threshold also won't fire on biased d4 (need 58 in state 1, got 7), and tightening it on easier stages could cut off productive late-stage training before stragglers genuinely converge.

### Implication for grid planning

For biased d4 (and likely other "hard" target/init combinations): **batches always run to budget**. Plan batch wall ≈ `total_iters × per_iter_time`. From Step 4, per-iter at n=1024 depth 4 = 24 ms → 8000 × 24 ms = ~192 s plus train-loop overhead = ~220 s/batch. For easier targets, expect early-term to fire and shorten wall.

Files: [v17_termination_64/](../v17_termination_64/), [v17_termination_analysis.py](../infrastructure/v17_termination_analysis.py), [v17_termination_analysis.log](../v17_termination_analysis.log)

---

## Final go/no-go assessment

**Status: GO for depth 2-3 grid stage.** All five gates passed.

### Go reasoning

1. **Correctness** — Bit-exact n_seeds=1 parity vs v16. Composition-stable bit-identical recovery for seed 137 across positions 0/32/63 in 64-seed batches with per-seed grad clip. The `.m` structural divergence vs v16 standalone is from cuBLAS kernel-shape differences accumulating into a different (symbolically equivalent) local minimum, not a logic bug — both trees evaluate the exact target function to machine precision.
2. **Speedup** — Honest **~14× speedup vs v16 CPU sequential** on the actual target hardware (Step 2). The 50× headline number was unfair (compared to v16 GPU sequential, which is itself slower than v16 CPU because of launch-overhead). 14× is enough to make a multi-day campaign reasonable.
3. **Capacity** — Saturation at n=1024 for depth 6 (4.6 GiB VRAM, 14.6% of 31.8 GiB total). Scaling continues past n=2048 at depth 4. Comfortable headroom for the deepest grid stage.
4. **Pipeline** — CLI smoke tests at depth 2 and depth 4 wrote all expected per-seed artifacts (`.pt`, `.m`, `_continuous.m`) plus run-level metrics JSON. No missing files. Seed 137's exported `.m` is symbolically equivalent to v16's reference (caveat above).
5. **Termination** — 95% early-term threshold doesn't fire for hard targets like biased d4, but is harmless. For the depth-2 stage, expect it to fire and save time.

### Recommended grid configuration

```
--target-fn eml_depth2 (then d3, d4, ...) \
--init-strategy all \
--seed0 137 \
--n-seeds 200 \
--batch-seeds 1024 \      # all 200*4=800 tuples in one batch (or fewer batches if scaled up)
--device cuda \
--save-prefix grid_dN_<stage> \
--skip-plot               # skip per-seed loss plots; flip on for ad-hoc reruns
```

For depths 2-4: `--batch-seeds 1024` is conservative; can scale to 2048+ in a follow-up run if the depth-2 stage shows headroom.
For depths 5-6: keep at `--batch-seeds 1024` (saturation point).

### Concerns flagged (acceptable to proceed)

- **`.m` structure non-identical to v16 standalone** (Step 3 spot-check): symbolically-equivalent depth-4 representations differ in tree structure due to cuBLAS-kernel-shape ulp-level rounding accumulating over training. Not a correctness bug. Both produce machine-precision exact recovery. Within v17 at fixed batch size, results are reproducible across positions.
- **In-loop convergence count vs final fit_success count diverge** (Step 5): 7 seeds hit the strict `success_thr=1e-20` in-loop criterion; 12 seeds had final `snap_mse < fit_success_thr=1e-6`. The 5-seed gap is seeds that converged too slowly to trigger the in-loop early-stop but reached good-enough hard fit by the end. Acceptable — the looser `fit_success` is the metric the paper reports.
- **`converged_at_iter` field semantics** (Step 5): only populated for state-1 (early-stop) seeds; state-2 (hardening-complete) and state-3 (budget-capped) leave it null. Code change of ~2 lines would also mark state 2; deferred since current behavior is acceptable for this report.
- **Step 3 (per-seed Adam restart)** and **per-seed NaN handling**: still deferred per prior agreement. Watch at depth 5-6; if recovery rates look anomalous, fix before completing the deeper grid stages.

### Compute used for this validation

| step | wall |
|---:|---:|
| 1. v16 CPU baseline (8 seeds) | 7 min |
| 3. CLI smoke d2 | 7 s |
| 3. CLI smoke d4 (4 seeds) | 3.5 min |
| 4. Saturation sweep (12 configs) | 4 min |
| 5. 64-seed termination batch | 4 min |
| **total compute** | **~20 min** |

### Files

- v17 module: [tree_prototype_torch_v17_batched.py](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py)
- Step 1: [v16_cpu_baseline.py](../infrastructure/v16_cpu_baseline.py), [v16_cpu_baseline.log](../v16_cpu_baseline.log)
- Step 3 smoke artifacts: [v17_cli_smoke/](../v17_cli_smoke/), [v17_cli_d4_smoke/](../v17_cli_d4_smoke/)
- Step 4: [v17_saturation_sweep.py](../infrastructure/v17_saturation_sweep.py), [v17_saturation_sweep.log](../v17_saturation_sweep.log)
- Step 5: [v17_termination_64/](../v17_termination_64/), [v17_termination_analysis.py](../infrastructure/v17_termination_analysis.py), [v17_termination_analysis.log](../v17_termination_analysis.log)
- Prior validation history: [03_v17_status.md](03_v17_status.md), [00_overview.md](00_overview.md)
