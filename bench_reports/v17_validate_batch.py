"""Step-1 validation: 64-seed batch with seed 137 included must let seed 137
still recover the depth-4 target to machine precision (snapped_rmse < 1e-15).

This exercises every multi-seed code path in train_seed_batch:
  - per-seed phase tracking (search vs hardening at different iters)
  - per-seed tau, lam_ent, lam_bin tensors
  - per-seed lr_mult applied via gradient scaling
  - convergence mask + grad zeroing for converged slots
  - aggregated .cpu() sync per iter (no per-seed .item() calls in inner loop)
  - 95%-of-batch early termination
  - per-seed best-state snapshot + restore

Wall-clock budget for 64 seeds at depth 4 is unknown but bounded by the
sequential baseline of 64 * ~190s = ~3.4 hours. Batched run should be much
faster — that's the point.

Pass condition for step 1: seed 137 (slot 0) ends with snapped_rmse < 1e-15.
"""
from __future__ import annotations

import argparse
import importlib.util
import sys
import time
from pathlib import Path

import torch


V16 = Path(
    r"E:/code/2026/eml-machine-learning-reasearch/SymbolicRegressionPackage"
    r"/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py"
)
V17 = Path(
    r"E:/code/2026/eml-machine-learning-reasearch/SymbolicRegressionPackage"
    r"/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py"
)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def make_args(device: str) -> argparse.Namespace:
    """Mirror v16 default parse_args() values, with --device routed."""
    return argparse.Namespace(
        # target / shape
        target_fn="eml_depth4",
        depth=4,
        init_scale=1.0,
        init_strategy="biased",
        init_expr="",
        init_blend="",
        init_leaves="",
        init_k=32.0,
        init_noise=0.0,
        # data
        data_lo=1.0,
        data_hi=3.0,
        data_step=0.1,
        # optimization
        search_iters=6000,
        hardening_iters=2000,
        lr=0.01,
        tau_search=2.5,
        tau_hard=0.01,
        hardening_tau_power=2.0,
        hardening_lr_floor=0.01,
        patience=4200,
        patience_threshold=1e-2,
        plateau_rtol=1e-3,
        lam_ent_hard=2e-2,
        lam_bin_hard=2e-2,
        lam_inter=1e-4,
        inter_threshold=50.0,
        eml_clamp=1e300,
        # diagnostics
        eval_every=200,
        tail_eval_every=50,
        tail_eval_tau=0.2,
        early_stop_count=10,
        hard_trigger_mse=1e-20,
        hard_trigger_count=3,
        nan_restart_patience=50,
        max_nan_restarts=100,
        # success
        fit_success_thr=1e-6,
        success_thr=1e-20,
        snap_threshold=0.01,
        max_uncertain_success=0,
        # device
        device=device,
    )


def main():
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1
    device = "cuda"
    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}")

    v16 = load("v16", V16)
    v17 = load("v17", V17)

    args = make_args(device)

    # 64 seeds starting at 137 — seed 137 occupies slot 0
    SEED_START = 137
    N_SEEDS = 64
    seeds = list(range(SEED_START, SEED_START + N_SEEDS))
    strategy = "biased"
    pairs = [(s, strategy) for s in seeds]
    print(f"\nbatch: {N_SEEDS} seeds {seeds[0]}..{seeds[-1]}  strategy={strategy}  depth={args.depth}")

    # data prep (same as v16 main)
    target_fn, target_desc = v16.get_target_fn(args.target_fn)
    print(f"target: {args.target_fn} = {target_desc}")
    x_train, y_train, t_train = v16.make_grid_data(
        target_fn, lo=args.data_lo, hi=args.data_hi, step=args.data_step
    )
    x_train = x_train.to(device)
    y_train = y_train.to(device)
    t_train = t_train.to(device)
    print(f"batch={x_train.shape[0]}\n")

    t0 = time.perf_counter()
    tree, snapped_tree, summaries = v17.train_seed_batch(
        args, pairs, x_train, y_train, t_train, manual_init_fn=None,
        log_prefix="  ",
    )
    elapsed = time.perf_counter() - t0
    print(f"\nbatched run elapsed: {elapsed:.1f} s = {elapsed / 60:.2f} min")

    # ---- step-1 oracle: seed 137 (slot 0) recovery ----
    print()
    print("=" * 70)
    print("Step-1 validation oracle: seed 137 in 64-seed batch")
    print("=" * 70)
    s137 = summaries[0]
    print(f"  seed             = {s137['seed']}")
    print(f"  strategy         = {s137['strategy']}")
    print(f"  snap_mse         = {s137['snap_mse']:.6e}")
    print(f"  snap_rmse        = {s137['snap_rmse']:.6e}")
    print(f"  snap_max_real    = {s137['snap_max_real']:.6e}")
    print(f"  snap_max_imag    = {s137['snap_max_imag']:.6e}")
    print(f"  fit_success      = {s137['fit_success']}")
    print(f"  symbol_success   = {s137['symbol_success']}")
    print(f"  stable_symbol    = {s137['stable_symbol_success']}")
    print(f"  n_uncertain      = {s137['n_uncertain']}")
    print(f"  hardening_iter   = {s137['hardening_iter']}")
    print(f"  converged        = {s137['converged_during_train']}")
    print(f"  nan_skips        = {s137['nan_skips']}")

    # v16 reference: snapped_rmse = 6.366e-17 with seed 137 standalone
    PASS_THR = 1e-15
    pass_137 = s137["snap_rmse"] < PASS_THR
    print()
    print(f"  v16 reference:   snapped_rmse = 6.366e-17")
    print(f"  v17 batch slot 0: snapped_rmse = {s137['snap_rmse']:.3e}")
    print(f"  -> Step-1 oracle: {'PASS' if pass_137 else 'FAIL'} (threshold < {PASS_THR:.0e})")

    # ---- aggregate batch stats ----
    print()
    print("=" * 70)
    print("Aggregate batch stats (informational)")
    print("=" * 70)
    n_fit = sum(1 for s in summaries if s["fit_success"])
    n_sym = sum(1 for s in summaries if s["symbol_success"])
    n_stable = sum(1 for s in summaries if s["stable_symbol_success"])
    rmses = sorted(s["snap_rmse"] for s in summaries)
    print(f"  fit_success:      {n_fit}/{N_SEEDS}")
    print(f"  symbol_success:   {n_sym}/{N_SEEDS}")
    print(f"  stable_symbol:    {n_stable}/{N_SEEDS}")
    print(f"  snap_rmse min:    {rmses[0]:.3e}")
    print(f"  snap_rmse median: {rmses[len(rmses) // 2]:.3e}")
    print(f"  snap_rmse max:    {rmses[-1]:.3e}")

    # v16 reference for d4 random with biased init: 2/16 fits per the README
    # In a 64-seed sweep with biased init, expectation is ~8/64 fit successes
    # if probabilities are similar.
    print()
    print(f"  per-seed wall-clock (batched): {elapsed / N_SEEDS:.2f} s/seed")
    print(f"  v16 reference (sequential):    ~187 s/seed (best case, early-stop)")
    if elapsed > 0:
        print(f"  observed speedup vs sequential v16: {187 * N_SEEDS / elapsed:.1f}x")

    return 0 if pass_137 else 2


if __name__ == "__main__":
    raise SystemExit(main())
