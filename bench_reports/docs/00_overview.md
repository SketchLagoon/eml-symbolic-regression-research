# EML Trainer GPU Feasibility Report

**Date:** 2026-04-28
**Hardware:** NVIDIA GeForce RTX 5090 (compute capability 12.0, Blackwell), CUDA 12.8 runtime
**Software:** torch 2.11.0+cu128, Python 3.10.6, Windows 11

## TL;DR

- complex128 GPU kernels work fine on Blackwell — kernel coverage is **not** the issue.
- The trainer was CPU-only by default. **One-line patch** ([line 332](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py#L332): add `device=x.device` to a stray `torch.ones`) makes it GPU-capable. CPU/CUDA forward agreement is ~4 float64 ulps.
- At the trainer's actual workload (depth-4, batch 441), wall time is **16 ms/step on GPU** but **only 1 ms is real GPU compute** — the run is **48x Python/launch-overhead bound**.
- Sequential-GPU baseline for the full grid (200 seeds × 5 target functions × 4 strategies = 4,000 runs at default 8,000 iters): **~5.93 days**.
- **Batching the seed dimension is the right move** — projected ~9-13x speedup, collapsing 5.93 days → ~13 hours. Multiprocessing on CPU is the worse path.

---

## Diagnosis: why the trainer was CPU-only

| Check | Result |
|---|---|
| Standalone complex128 `exp` / `log` / composition on Blackwell | ✅ kernels work |
| `tree.to('cuda')` parameter migration | ✅ |
| Tree forward, depth 4, batch 256, complex128 on CUDA | ✅ no NaN/Inf |
| Tree backward + autograd on CUDA | ✅ no NaN/Inf, grad_norm sane |
| **CPU vs CUDA numerical agreement** | ✅ max diff = **8.88e-16** ≈ 4 float64 ulps |

**Root cause:** zero device parameterization. All `torch.tensor` / `zeros` / `ones` / `randn` calls used only `dtype=`, never `device=`. On top of that, [line 332](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py#L332) created a CPU `torch.ones` mid-forward that, on a CUDA model, would be stacked with CUDA inputs and trigger a device-mismatch error.

**Patch applied:**

```python
# tree_prototype_torch_v16_final.py:332
ones = torch.ones(batch_size, dtype=DTYPE, device=x.device)
```

The numerical-stability code (`torch.nan_to_num` + `.clamp(-1e300, 1e300)` in the EML core, the `_BYPASS_THR` guard, and `torch.where` blends on real-valued sigmoid outputs) is preserved as-is — that machinery is load-bearing for `cexp - clog` going to ±∞ and works identically on GPU.

---

## Task 1 — complex128 microbench at (10000, 100) on GPU

100 elements wide × 10,000 rows = 1,000,000 complex128 elements (16 MB tensor). 3 warmup, 20 timed iterations, median wall time.

| op | median | mean | stdev | throughput |
|---|---:|---:|---:|---:|
| `torch.exp` | **0.096 ms** | 0.134 ms | 0.106 ms | 10.4 Gelem/s |
| `torch.log` | **0.185 ms** | 0.199 ms | 0.103 ms | 5.4 Gelem/s |

**Interpretation.** At 0.1 ms with a 32 MB read+write footprint we sustain ~320 GB/s — roughly 18% of the 5090's ~1.7 TB/s peak DRAM bandwidth. We are **transcendental-throughput limited** (lots of `exp`/`log` ALU ops on the Special Function Units), not memory-bandwidth limited. Kernel coverage is healthy. The 5090 is doing real work and can absorb much more per launch.

---

## Task 2 — torch.profiler on a single depth-4 step (GPU)

10 warmup steps + 10 profiled steps; `forward + loss + backward + Adam.step` on the trainer's default grid (441 real-domain points after filtering). Activities: CPU + CUDA. Wrapper `record_function` marks for the four phases.

### Aggregate

| metric | total (10 steps) | per step |
|---|---:|---:|
| Self **CPU** time (Python + dispatch + autograd) | 506 ms | **50.6 ms** |
| Self **CUDA** time (actual kernel execution) | 10.5 ms | **1.05 ms** |
| **CPU / CUDA ratio** | | **48x** |
| `cudaLaunchKernel` calls | 4,710 | **471 per step** |

**Verdict: extreme Python / launch-overhead bound.** Real GPU compute is 2% of the wall-clock step.

### Where CPU time goes (top 5)

| event | self CPU | % CPU | calls (10 steps) |
|---|---:|---:|---:|
| `backward` (autograd graph walk) | 214.2 ms | **42.3%** | 10 |
| `cudaLaunchKernel` (launch syscall) | 91.8 ms | **18.1%** | 4,710 |
| `forward` | 14.0 ms | 2.8% | 10 |
| `aten::where` (dispatch) | 12.7 ms | 2.5% | 720 |
| `aten::mul` (dispatch) | 12.3 ms | 2.4% | 730 |

### Where CUDA time goes (top 5)

| op | self CUDA | % CUDA | calls (10 steps) | avg per call |
|---|---:|---:|---:|---:|
| `aten::mm` (leaf-prob × candidate stack) | 3.67 ms | **34.9%** | 20 | 184 µs |
| `aten::mul` | 0.89 ms | 8.5% | 730 | 1.3 µs |
| `aten::log` | 0.76 ms | 7.2% | 40 | 19 µs |
| `aten::sum` | 0.75 ms | 7.1% | 240 | 3.1 µs |
| `aten::fill_` | 0.64 ms | 6.1% | 880 | 0.7 µs |

The only "chunky" kernel is `aten::mm`. Everything else is sub-microsecond per call — pure dispatch friction.

---

## Task 3 — depth-4 single-seed end-to-end projection

**Note:** the trainer's `main()` does not yet have a `--device cuda` flag (would need ~10 lines of plumbing — input tensors, EMLTree creation, optional generalization-data move). Instead I timed `forward + backward + Adam.step` at the trainer's actual default workload and projected from per-step time. The wall-clock of a real `main()` run on GPU may differ slightly due to per-iter eval/snapshotting overhead, but should be within 5-10%.

**Bench setup:** depth 4, init `biased`, default grid `[1.0, 3.0]` step `0.1` → 441 real-domain points, complex128, Adam lr 1e-2, 5 warmup + 50 timed steps.

| metric | value |
|---|---:|
| GPU per step (median) | **16.0 ms** |
| GPU per step (mean ± sd) | 18.5 ± 4.7 ms |
| Iters per seed-strategy (default 6000 search + 2000 hardening) | 8,000 |
| **GPU per seed-strategy** | **128 sec ≈ 2.13 min** |
| Full grid (200 seeds × 5 target_fns × 4 strategies) | 4,000 runs |
| **GPU sequential full-grid baseline** | **142 h = 5.93 days** |

The 16 ms/step matches the profiler aggregate: 50 ms self-CPU minus the portion that overlaps with kernel-queue concurrency, plus ~1 ms compute, lands at ~16 ms wall-clock.

---

## Recommendation: batch the seed dimension

Both signals point the same way:

1. **Microbench says GPU is healthy** (10 Gelem/s on `exp`, hitting the SFUs). It can absorb much more work per launch.
2. **Profiler says we are 48x Python-overhead bound at the current per-seed batch.** Of every 16 ms step, ~1 ms is real compute; the rest is launch + dispatch + autograd graph walk.

Each seed-strategy is an independent tree; the input data (x, y, t) is identical across seeds. Stack `leaf_logits` and `blend_logits` along an extra `seed` axis (e.g. `(n_seeds, n_leaves, 3)`), broadcast through the forward, and compute per-seed losses with a final reduction over the batch axis only. Python overhead (471 launches × ~80 µs ≈ 38 ms) stays roughly fixed; GPU compute scales linearly with seed count until kernels saturate.

### Back-of-envelope batching ceiling

| seeds in batch | CPU overhead | GPU compute | wall / step | per-seed | speedup |
|---:|---:|---:|---:|---:|---:|
| 1 (current) | 50 ms | 1 ms | 16 ms | 16.0 ms | 1.0× |
| 64 | 50 ms | 64 ms | 114 ms | 1.78 ms | **~9×** |
| 256 | 50 ms | 256 ms | 306 ms | 1.20 ms | **~13×** |

Pushing per-seed wall from 16 ms → ~1.5 ms collapses the full-grid baseline:

> **5.93 days → ~13 hours**

### Why CPU multiprocessing is the worse path

16 cores at ~3-4× slower per core than the 5090 for these complex128 ops, with all 32 threads simultaneously burning Python dispatch overhead, gets you ~50× throughput vs single-threaded CPU. But that is still well below batched-GPU, which adds 9-13× on top of the GPU's already-faster baseline. CPU multiprocessing also takes the entire workstation hostage; batched GPU leaves the CPU free.

---

## Files

- [diag_cuda.py](../infrastructure/diag_cuda.py) + [diag_cuda_after_patch.log](../diag_cuda_after_patch.log) — the GPU readiness diagnosis
- [bench_complex128.py](../infrastructure/bench_complex128.py) + [bench_complex128.log](../bench_complex128.log) — Task 1 microbench + Task 3 per-step bench
- [profile_depth4.py](../infrastructure/profile_depth4.py) + [profile_depth4.log](../profile_depth4.log) — Task 2 torch.profiler dump

## Patches applied

- [tree_prototype_torch_v16_final.py:332](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py#L332): `torch.ones(batch_size, dtype=DTYPE)` → `torch.ones(batch_size, dtype=DTYPE, device=x.device)`

## Open follow-ups

- ~~**A.** Add a `--device cuda` flag to `main()` and run a real timed end-to-end depth-4 single-seed run on GPU to validate the 128 sec / seed-strategy projection.~~ **Done — see Task 3 update below.**
- **B.** Implement seed-axis batching in the EMLTree forward — the actual ~10× lives here. The per-step bench already maps the territory.

---

## Task 3 update — real end-to-end depth-4 single-seed run on GPU

`--device` flag added to `main()`; full plumbing:

| Patch | File:line |
|---|---|
| `--device` argparse arg + auto-resolution | [tree_prototype_torch_v16_final.py:1066-1085](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py) |
| Move `x_train/y_train/t_train` and `x_gen/y_gen/t_gen` to device | `main()` after data construction |
| `tree.to(args.device)` after manual init | `train_one_seed()` |
| `best_tree = EMLTree(...).to(args.device)` | `main()` reconstruction |
| Device-aware `inter_penalty` in `compute_losses` | `compute_losses:557` |
| Device-aware `ones` in tree forward | `EMLTree.forward:332` (already from initial diagnosis) |

Default is `auto` (cuda if available, else cpu); CPU path preserved.

### Measurement

`--target-fn eml_depth4 --depth 4 --init-strategy biased --seed0 137 --seeds 1 --device cuda`, default optimizer args (6000 search + 2000 hardening, eval every 200, early stop when hard RMSE below threshold for 10 consecutive evals).

| metric | value |
|---|---:|
| **Wall-clock** | **3 min 06.7 s = 186.7 s** |
| Iterations executed | 7,450 (early-stopped at success) |
| Per iteration (wall) | **25.1 ms** |
| Result | `success=1/1`, `snapped_rmse = 6.37e-17`, `gen_rmse = 9.59e-17` |

The run **found the exact symbolic solution** — `eml_depth4` recovered to machine-precision zero on both train and generalization grids. The README's headless results show `biased: 2/16` for d4-random; seed 137 is one of the successful seeds.

### Delta vs projection

| | projection | actual |
|---:|---:|---:|
| Per step | 16.0 ms (bench) | **25.1 ms** (1.57×) |
| Per seed-strategy | 128 s | **187 s** (1.46×; or ~200 s if no early stop) |

The 1.5× gap between bench and reality is real-loop overhead beyond `forward + backward + Adam.step`:
- `compute_losses` adds entropy / binarity / inter-penalty / sparse / ambiguity ops (~2× the ops of the bench loss)
- `torch.nn.utils.clip_grad_norm_` adds a reduction over all params each step
- `torch.isfinite(total)`, `data_loss.item()`, `entropy.item()`, `binarity.item()` — **every one of these forces a CUDA synchronization point** every iteration (loss monitoring path)
- Periodic `evaluate()` calls (every 200 iters in search, every 50 in hardening tail) trigger extra forward passes
- Python history-tracking and per-iter print overhead

The `.item()` syncs in particular are launch-overhead amplifiers — they prevent kernel queue concurrency from hiding any of the dispatch cost. Batching seeds will *also* amortize this: one `.item()` call after the per-seed-loss reduction monitors all seeds at once.

### Updated full-grid baseline

Assuming ~190 s mean per seed-strategy (mix of early-stopped successes and full-budget failures, conservative):

| | sequential GPU |
|---|---:|
| Full grid (200 seeds × 5 target_fns × 4 strategies = 4,000 runs) | **211 h = 8.8 days** |

(vs. 5.93 days projected from the synthetic per-step bench — ~50% slower in practice.)

### Implication for batching

The empirical measurement strengthens the case for seed-axis batching:

- We are **more** launch-overhead bound than the bench suggested (~25 ms wall vs ~1 ms compute = **25× CPU-overhead bound**, vs the profiler's 48× at the synthetic-loop level). The real loop adds extra dispatch on top of the already launch-bound forward.
- Forced sync points (`.item()` calls) are per-step overhead that batching trivially amortizes — N seeds give you 1 sync amortized over N-fold compute.
- 8.8 days sequential vs ~13 hours batched is now the gap, not 5.93 days vs 13 hours.

### Files

- [d4_seed1_cuda/](d4_seed1_cuda/) — full run output (model `.pt`, `.m` symbolic export, metrics JSON, run log)
- [d4_seed1_cuda_stdout.log](d4_seed1_cuda_stdout.log) — full stdout transcript
