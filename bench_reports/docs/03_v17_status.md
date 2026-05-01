# v17 Batched — Validation Gate Status

**Date:** 2026-04-28
**Hardware:** NVIDIA GeForce RTX 5090 (compute capability 12.0, Blackwell), CUDA 12.8
**Software:** torch 2.11.0+cu128

## Status: validation gate PASSED — bit-exact parity at n_seeds=1

v17 at `n_seeds=1` with `seed=137`, `strategy=biased`, `depth=4` is structurally equivalent to v16 across initial parameters, forward output, all loss components, and 100 Adam steps with grad-clip.

Files:

- v17 module: [tree_prototype_torch_v17_batched.py](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py)
- Validation script: [v17_validate.py](../infrastructure/v17_validate.py)
- Validation log: [v17_validate.log](../v17_validate.log)

---

## Validation results

Target: depth 4, init_strategy=biased, seed=137, default grid (441 real-domain points), GPU, complex128.

### Gate G1 — static parity

| Check | Max abs diff | Status |
|---|---:|---|
| **G1.a** initial `leaf_logits` (16, 3) | `0.000e+00` | bit-exact |
| **G1.a** initial `blend_logits` (15, 2) | `0.000e+00` | bit-exact |
| **G1.b** forward `pred` (441 complex) | `0.000e+00` | bit-exact |
| **G1.b** `leaf_probs` (16, 3) | `0.000e+00` | bit-exact |
| **G1.b** `gate_probs` (15, 2) | `0.000e+00` | bit-exact |
| **G1.b** `eml_outputs[0]` (441, 8) | `0.000e+00` | bit-exact |
| **G1.b** `eml_outputs[1]` (441, 4) | `0.000e+00` | bit-exact |
| **G1.b** `eml_outputs[2]` (441, 2) | `0.000e+00` | bit-exact |
| **G1.b** `eml_outputs[3]` (441, 1) | `0.000e+00` | bit-exact |
| **G1.c** loss components (search phase, lam_ent=0, lam_bin=0) | `0.000e+00` | all components |
| **G1.c** loss components (late-hardening phase, lam_ent=lam_bin=0.02) | `0.000e+00` | all components |

### Gate G2 — trajectory parity over 100 Adam steps with grad-clip

| step | v16 loss | v17 loss | abs diff | max param diff |
|---:|---:|---:|---:|---:|
| 1 | `4.347676e+00` | `4.347676e+00` | `0.000e+00` | `0.000e+00` |
| 2 | `4.279455e+00` | `4.279455e+00` | `0.000e+00` | `0.000e+00` |
| 5 | `4.082345e+00` | `4.082345e+00` | `0.000e+00` | `0.000e+00` |
| 10 | `3.777206e+00` | `3.777206e+00` | `0.000e+00` | `0.000e+00` |
| 25 | `3.007570e+00` | `3.007570e+00` | `0.000e+00` | `0.000e+00` |
| 50 | `2.070630e+00` | `2.070630e+00` | `0.000e+00` | `0.000e+00` |
| 100 | `1.007682e+00` | `1.007682e+00` | `0.000e+00` | `0.000e+00` |

> **`max |loss diff|` over 100 steps: `0.000e+00`**
> **`max |param diff|` over 100 steps: `0.000e+00`**
> Targets were `loss < 1e-12` and `param < 1e-13`; actual is bit-exact.

### Why bit-exact, not just ulp-level

Expected ulp-level noise from the matmul shape change: v16 does `(batch, 3) @ (3, n_leaves)`, v17 does `(batch, 3) @ (1, 3, n_leaves)`. On Blackwell with cuBLAS, the broadcasted version uses an identical kernel — the leading stride-zero dim is a free broadcast. All other ops are element-wise or reductions on identical leading axes, so they bit-match too.

## Validation oracle confirmed

Seed 137 in v17 with `n_seeds=1` reproduces v16 exactly. When we batch more seeds in, seed 137's slot will continue to track exactly **as long as no op mixes across the seed dim before the per-seed loss reduction**. Currently no op does — softmax/sigmoid/log/exp/elementwise-mul/where/nan_to_num/clamp all preserve the seed axis; the only reductions are on the data-batch axis (in `compute_losses_batched`); the matmul broadcasts inputs but multiplies seed-independently.

This gives us a clean bisection target for any future regression: if a batched run breaks seed 137's recovery, the bug is something we just added — not a pre-existing v16 issue.

---

## v17 file summary

[tree_prototype_torch_v17_batched.py](../../SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py) imports v16 for shared helpers (`TARGET_FUNCTIONS`, `eml_exact`, `make_grid_data`, `parse_eml_expr`, etc.) and adds three new symbols.

### `_init_one_slot(n_leaves, n_internal, strategy, init_scale)`

Factored from v16's inline `EMLTree.__init__` body. Reproduces v16's per-strategy init code path 1:1 (same `torch.randn` / `torch.randint` / `torch.rand` call sequence, same scalar offsets). Caller is responsible for `torch.manual_seed(seed)` before invocation, so each slot's init matches v16 with the same seed at the bit level.

### `EMLTreeBatched(depth, seeds, strategies, init_scale, eml_clamp)`

`nn.Module` with a leading seed-batch dim S on both parameters:

- `leaf_logits`: `(S, n_leaves, 3)` — softmax along dim 2
- `blend_logits`: `(S, n_internal, 2)` — sliced along dim 1 per level

Forward signature unchanged from v16: `tree(x, y, tau_leaf, tau_gate)`. Returns:

- `pred`: `(S, batch)` complex128
- `leaf_probs`: `(S, n_leaves, 3)`
- `gate_probs`: `(S, n_internal, 2)`
- `eml_outputs`: list of `(S, batch, n_pairs_at_level)`, one per tree level

Forward changes vs v16 (all mechanical):

| op | v16 | v17 |
|---|---|---|
| softmax over leaf logits | `dim=1` | `dim=2` |
| candidates @ weights matmul | `(batch, 3) @ (3, n_leaves)` | `(batch, 3) @ (S, 3, n_leaves)` (broadcast) |
| level slicing | `current_level[:, 0::2]` | `current_level[:, :, 0::2]` |
| sigmoid blend slice | `blend_logits[i:i+n]` | `blend_logits[:, i:i+n]` |
| `s_left` unsqueeze for batch broadcast | `s[:, 0].unsqueeze(0)` → `(1, n_pairs)` | `s[:, :, 0].unsqueeze(1)` → `(S, 1, n_pairs)` |
| `gate_probs` cat across levels | `dim=0` | `dim=1` |
| `pred` final squeeze | `squeeze(1)` → `(batch,)` | `squeeze(2)` → `(S, batch)` |

Numerical-stability code (`nan_to_num` + `.clamp(±eml_clamp)`, `_BYPASS_THR` guard, real-valued sigmoid blends with `torch.where`) is preserved unchanged. The CPU `torch.ones` device fix from the v16 GPU work is also present in v17 (`device=x.device`).

### `compute_losses_batched(pred, target, leaf_probs, gate_probs, eml_outputs, lam_ent, lam_bin, lam_inter, inter_threshold, lam_sparse, uncertainty_power)`

Mirrors `v16.compute_losses` but reduces only along the data-batch axis. Each returned tensor has shape `(S,)`.

| component | v16 reduction | v17 reduction |
|---|---|---|
| `data_loss` | `.mean()` over batch | `.mean(dim=1)` over batch, keep S |
| `entropy` | `(leaf_ent * leaf_unc).mean()` | `.mean(dim=1)` over leaves, keep S |
| `binarity` | `(gate_bin * gate_unc).mean()` | `.mean(dim=(1, 2))`, keep S |
| `sparse` | `(1 - gate_probs).mean()` | `.mean(dim=(1, 2))`, keep S |
| `inter_penalty` | scalar accumulator over levels | per-seed `(S,)` accumulator |
| `total` | scalar | `(S,)` |
| `ambiguity` | scalar | `(S,)` |

Scalar fed to `.backward()` is `total.sum()`. Each seed's parameters appear in only their own slot of `total`, so `.sum()` distributes gradient `1.0` to every seed identically — bit-equivalent to running each seed sequentially through v16.

---

## What's intentionally NOT in v17 yet

The forward and per-seed loss are the structural-correctness foundation. Everything below is deferred until forward parity is signed off; they are scale-up engineering on top of a known-correct core.

### Training loop machinery

- **Full `main()` and CLI surface.** Will mirror v16's argparse so existing scripts and configs work unchanged. `--seeds N` will mean *batched* seeds (one batched run with N slots) instead of *sequential* seeds (N independent runs).
- **`train_one_seed` → `train_seed_batch`.** The per-iteration loop with phase transitions (search → hardening), tau annealing, plateau detection, NaN-restart logic, periodic eval, history tracking.
- **Per-seed convergence mask.** Boolean `(S,)` tensor tracking which seeds have hit `success_thr`. Converged seeds get their gradients zeroed before `optimizer.step()` so they freeze. Approach: `for p in tree.parameters(): p.grad *= active_mask.view(S, 1, 1).to(p.grad.dtype)`.
- **Batch-level early termination.** Stop the whole loop when ≥95% of seeds are converged or have hit `max_iters`. Caps wasted compute on stragglers at ~5%.

### Per-seed bookkeeping

- **Per-seed `clip_grad_norm`.** Currently `clip_grad_norm_(tree.parameters(), 1.0)` computes one global norm across all seeds — fine at n_seeds=1, wrong for batched (one bad seed could clip everyone). Need a per-seed norm reshape, then per-seed scaling.
- **Per-seed Adam restart on plateau / NaN.** v16 does `optimizer = torch.optim.Adam(tree.parameters(), lr=...)` to wipe momentum. Batched needs surgical reset of just the converged-seed slot, or a custom Adam that tracks per-seed step state.
- **Aggregated `.item()` calls.** Right now we have N `.item()` syncs per iter (one per seed) — defeats the batching premise. Replace with one batched sync: `losses_per_seed = total.detach().cpu()` once per iter, index into it for prints and history.

### Output / artifact handling

- **Per-seed exports.** v16 writes one `.pt`, `.m` (Mathematica), `_continuous.m` per (seed, strategy). Batched needs to slice each seed's parameters out of the batched tensor and write them per-slot.
- **Per-seed metrics JSON.** Each seed's summary (snap_mse, fit_success, n_uncertain, hardening_iter, nan_restarts) needs to be tracked per-slot and written separately.
- **Per-seed loss plots.** Currently `save_loss_plot` takes one `hist` dict. Will need to pivot history into per-seed slices for plotting, or write a single multi-seed overlay plot.

### Validation extensions

- **`n_seeds > 1` shape testing.** Parity is only proven at `n_seeds=1`. The shape-change codepaths (broadcasting in matmul, sigmoid unsqueeze, level cat) are forced by the leading dim regardless of S, so they should "just work," but no shape > 1 has been exercised.
- **Seed-137 oracle in a multi-seed batch.** The cleanest correctness gate: include seed 137 as one slot in an `n_seeds=64` batch, confirm it still recovers exactly to `snapped_rmse ~ 6.37e-17` and ideally with a similar early-stop iteration count.
- **Saturation bench.** Time `n_seeds ∈ {1, 16, 64, 256, 1024}` per-step and find the point where adding seeds stops reducing per-seed wall time (kernel saturation). Run baseline grid at saturation - 1 batch size.

---

## Hand-off

Validation oracle is now standing infrastructure: any future change can be regression-tested against `seed=137, strategy=biased, depth=4` recovery in ~3 minutes. If a v17 evolution breaks that recovery, the bug is in the new diff, not a pre-existing v16 issue.

Ready for the move-sequence step that follows the structural-correctness gate.
