"""Step 1: local v16 CPU sequential baseline at depth 4, biased init.

Drives v16's train_one_seed in a loop, timing each seed individually. Does
not modify v16. Reports per-seed wall-clock, snap_rmse, fit_success,
hardening_iter, and NaN events. Mean/stdev/min/max across the seed set.

Seed 137 is included — its individual time is reported separately as the
canonical recovery oracle.
"""
from __future__ import annotations

import argparse
import importlib.util
import statistics
import sys
import time
from pathlib import Path

import numpy as np
import torch


V16 = Path(
    r"E:/code/2026/eml-machine-learning-reasearch/SymbolicRegressionPackage"
    r"/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py"
)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def make_args(device: str) -> argparse.Namespace:
    return argparse.Namespace(
        target_fn="eml_depth4", depth=4, init_scale=1.0,
        init_strategy="biased", init_expr="", init_blend="", init_leaves="",
        init_k=32.0, init_noise=0.0,
        data_lo=1.0, data_hi=3.0, data_step=0.1,
        gen_lo=0.5, gen_hi=5.0, generalization_points=4000,
        search_iters=6000, hardening_iters=2000,
        lr=0.01, tau_search=2.5, tau_hard=0.01,
        hardening_tau_power=2.0, hardening_lr_floor=0.01,
        patience=4200, patience_threshold=1e-2, plateau_rtol=1e-3,
        lam_ent_hard=2e-2, lam_bin_hard=2e-2,
        lam_inter=1e-4, inter_threshold=50.0, eml_clamp=1e300,
        eval_every=200, tail_eval_every=50, tail_eval_tau=0.2,
        early_stop_count=10, hard_trigger_mse=1e-20, hard_trigger_count=3,
        nan_restart_patience=50, max_nan_restarts=100,
        fit_success_thr=1e-6, success_thr=1e-20,
        snap_threshold=0.01, max_uncertain_success=0,
        lbfgs_steps=0, lbfgs_lr=0.6,
        skip_plot=True,
        save_prefix="v16_cpu_baseline_unused",
        export_m="unused.m",
        plot_dpi=300,
        plot_title="", plot_title_fontsize=13.0, plot_label_fontsize=15.0,
        plot_tick_fontsize=12.0, plot_legend_fontsize=13.0,
        loss_y_min=1e-16, loss_y_max=1e1,
        device=device,
    )


def main():
    print(f"torch={torch.__version__}")
    print(f"device target: cpu  (intra-op threads: {torch.get_num_threads()})")
    print()

    v16 = load("v16", V16)
    args = make_args("cpu")

    # data prep on CPU
    target_fn, target_desc = v16.get_target_fn(args.target_fn)
    print(f"target: {args.target_fn} = {target_desc}")
    x_train, y_train, t_train = v16.make_grid_data(
        target_fn, lo=args.data_lo, hi=args.data_hi, step=args.data_step
    )
    # CPU mode: tensors stay on CPU
    print(f"data points: {x_train.shape[0]} (real-domain)\n")

    SEEDS = [137, 138, 139, 140, 141, 142, 145, 150]  # 8 seeds, includes 137
    print(f"seeds: {SEEDS}  strategy={args.init_strategy}\n")

    rows = []
    overall_t0 = time.perf_counter()
    for i, seed in enumerate(SEEDS, 1):
        print(f"--- {i}/{len(SEEDS)}: seed={seed} ---")
        t0 = time.perf_counter()
        tree, snapped_tree, hist, summary = v16.train_one_seed(
            seed, args.init_strategy, args, x_train, y_train, t_train,
            manual_init_fn=None,
        )
        elapsed = time.perf_counter() - t0
        rows.append({
            "seed": seed,
            "elapsed": elapsed,
            "snap_rmse": summary["snap_rmse"],
            "snap_mse": summary["snap_mse"],
            "fit_success": summary["fit_success"],
            "symbol_success": summary["symbol_success"],
            "hardening_iter": summary["hardening_iter"],
            "nan_restarts": summary["nan_restarts"],
            "n_uncertain": summary["n_uncertain"],
        })
        print(
            f"  elapsed={elapsed:7.1f}s  snap_rmse={summary['snap_rmse']:.3e}  "
            f"fit={summary['fit_success']}  hardening_iter={summary['hardening_iter']}  "
            f"nan_restarts={summary['nan_restarts']}\n"
        )
    overall = time.perf_counter() - overall_t0

    # ---- aggregate ----
    elapsed_list = [r["elapsed"] for r in rows]
    n_fit = sum(1 for r in rows if r["fit_success"])
    n_nan = sum(1 for r in rows if r["nan_restarts"] > 0)
    print("=" * 72)
    print("v16 CPU sequential baseline summary")
    print("=" * 72)
    print(f"  CPU              : AMD Ryzen 9 3950X 16-Core (32 threads)")
    print(f"  torch threads    : {torch.get_num_threads()}")
    print(f"  seeds run        : {len(rows)}")
    print(f"  total wall       : {overall:.1f}s ({overall / 60:.2f} min)")
    print(f"  per-seed mean    : {statistics.mean(elapsed_list):.1f}s")
    print(f"  per-seed stdev   : {statistics.stdev(elapsed_list):.1f}s")
    print(f"  per-seed min     : {min(elapsed_list):.1f}s  "
          f"(seed={[r['seed'] for r in rows if r['elapsed'] == min(elapsed_list)][0]})")
    print(f"  per-seed max     : {max(elapsed_list):.1f}s  "
          f"(seed={[r['seed'] for r in rows if r['elapsed'] == max(elapsed_list)][0]})")
    print(f"  fit_success      : {n_fit}/{len(rows)}")
    print(f"  any nan_restart  : {n_nan}/{len(rows)}")

    print()
    print("  Per-seed table:")
    print(
        f"  {'seed':>4} | {'elapsed':>9} | {'snap_rmse':>14} | "
        f"{'fit':>4} | {'hardening_iter':>15} | {'nan_restarts':>12} | "
        f"{'n_uncertain':>11}"
    )
    for r in rows:
        print(
            f"  {r['seed']:>4} | {r['elapsed']:>7.1f}s | "
            f"{r['snap_rmse']:>14.3e} | "
            f"{str(r['fit_success'])[:4]:>4} | "
            f"{str(r['hardening_iter']):>15} | "
            f"{r['nan_restarts']:>12} | "
            f"{r['n_uncertain']:>11}"
        )

    s137 = next((r for r in rows if r["seed"] == 137), None)
    if s137 is not None:
        print()
        print(f"  Seed 137 (canonical oracle):")
        print(f"    elapsed       = {s137['elapsed']:.1f}s")
        print(f"    snap_rmse     = {s137['snap_rmse']:.6e}  "
              f"(target: ~6.366e-17 for exact recovery)")
        print(f"    hardening_iter = {s137['hardening_iter']}  (v16 GPU ref: 5599)")
        print(f"    fit_success   = {s137['fit_success']}")

    # Bimodality sanity check
    print()
    fast = [e for e, r in zip(elapsed_list, rows) if r["fit_success"]]
    slow = [e for e, r in zip(elapsed_list, rows) if not r["fit_success"]]
    if fast and slow:
        print(f"  Bimodality check:  fast (fit) mean = {statistics.mean(fast):.1f}s  "
              f"slow (no-fit) mean = {statistics.mean(slow):.1f}s")
    elif fast:
        print(f"  All seeds fit; mean = {statistics.mean(fast):.1f}s")
    else:
        print(f"  No seeds fit; mean = {statistics.mean(slow):.1f}s")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
