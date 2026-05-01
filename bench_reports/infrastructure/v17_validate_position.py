"""Step-2 validation + position-independence check.

Three 64-seed batches with seed 137 placed at slots 0, 32, 63 respectively.
The other 63 slots are seeds 138..200, in their natural order with seed 137
inserted at the target position.

Pass conditions:
  - Step-2 (per-seed grad clip): seed 137 at slot 0 must recover
    snapped_rmse < 1e-15 (matches v16 reference 6.366e-17).
  - Position-independence: seed 137 at slots 0, 32, 63 must all recover with
    the same machine-precision snapped_rmse, and ideally with identical
    snap_max_real, snap_max_imag, hardening_iter (or close).

If position has ANY effect on seed 137's outcome, that's a contamination
signal we must understand before grid time.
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
    return argparse.Namespace(
        target_fn="eml_depth4", depth=4, init_scale=1.0,
        init_strategy="biased", init_expr="", init_blend="", init_leaves="",
        init_k=32.0, init_noise=0.0,
        data_lo=1.0, data_hi=3.0, data_step=0.1,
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
        device=device,
    )


def build_pairs(seed_137_slot: int, n_seeds: int = 64) -> list[tuple[int, str]]:
    """Build a 64-seed list with seed 137 at the requested slot.

    Other 63 slots filled with seeds 138..200, all biased.
    """
    other_seeds = list(range(138, 138 + n_seeds - 1))  # 138..200 (63 seeds)
    seeds = list(other_seeds)
    seeds.insert(seed_137_slot, 137)
    assert len(seeds) == n_seeds
    assert seeds[seed_137_slot] == 137
    return [(s, "biased") for s in seeds]


def main():
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1
    device = "cuda"
    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}")

    v16 = load("v16", V16)
    v17 = load("v17", V17)

    args = make_args(device)

    # data prep (same across all three runs)
    target_fn, target_desc = v16.get_target_fn(args.target_fn)
    print(f"target: {args.target_fn} = {target_desc}")
    x_train, y_train, t_train = v16.make_grid_data(
        target_fn, lo=args.data_lo, hi=args.data_hi, step=args.data_step
    )
    x_train = x_train.to(device)
    y_train = y_train.to(device)
    t_train = t_train.to(device)
    print(f"data points = {x_train.shape[0]}\n")

    SLOTS = [0, 32, 63]
    results = []

    V16_REF_RMSE = 6.366e-17
    PASS_RMSE = 1e-15

    for slot in SLOTS:
        print("=" * 70)
        print(f"Run: 64-seed batch with seed 137 at slot {slot}")
        print("=" * 70)
        pairs = build_pairs(slot)
        t0 = time.perf_counter()
        tree, snapped_tree, summaries = v17.train_seed_batch(
            args, pairs, x_train, y_train, t_train, manual_init_fn=None,
            log_prefix="  ",
        )
        elapsed = time.perf_counter() - t0
        s137 = summaries[slot]
        assert s137["seed"] == 137, f"slot {slot} should hold seed 137, got {s137['seed']}"
        results.append({"slot": slot, "elapsed": elapsed, "summary": s137,
                        "n_fit": sum(1 for s in summaries if s["fit_success"]),
                        "n_seeds": len(summaries)})
        print(
            f"\n  slot={slot}  elapsed={elapsed:.1f}s  "
            f"snap_rmse={s137['snap_rmse']:.6e}  "
            f"snap_max_real={s137['snap_max_real']:.6e}  "
            f"hardening_iter={s137['hardening_iter']}\n"
        )

    # ----------------------------------------------------------------
    print("=" * 70)
    print("Step-2 + position-independence summary")
    print("=" * 70)
    print(f"  v16 reference: snapped_rmse = {V16_REF_RMSE:.3e}\n")
    print(
        f"  {'slot':>4} | {'elapsed':>9} | {'snap_rmse':>14} | "
        f"{'snap_max_real':>14} | {'snap_max_imag':>14} | {'hardening_iter':>15} | "
        f"{'n_fit':>6}"
    )
    for r in results:
        s = r["summary"]
        print(
            f"  {r['slot']:>4} | {r['elapsed']:>7.1f}s | "
            f"{s['snap_rmse']:>14.6e} | {s['snap_max_real']:>14.6e} | "
            f"{s['snap_max_imag']:>14.6e} | {str(s['hardening_iter']):>15} | "
            f"{r['n_fit']:>6}/{r['n_seeds']}"
        )

    rmses = [r["summary"]["snap_rmse"] for r in results]
    hardening_iters = [r["summary"]["hardening_iter"] for r in results]
    elapsed_list = [r["elapsed"] for r in results]

    print()
    print(f"  rmse  range: [{min(rmses):.3e}, {max(rmses):.3e}]")
    print(f"  hardening_iter range: [{min(hardening_iters)}, {max(hardening_iters)}]")
    print(f"  elapsed range: [{min(elapsed_list):.1f}, {max(elapsed_list):.1f}]s")

    # ---- pass criteria ----
    step2_ok = all(r["summary"]["snap_rmse"] < PASS_RMSE for r in results)
    rmse_consistency_ok = (max(rmses) - min(rmses)) < 1e-15
    print()
    print(f"  Step-2 (per-seed clip): {'PASS' if step2_ok else 'FAIL'}  "
          f"(all 3 slots have rmse < {PASS_RMSE:.0e})")
    print(f"  Position-independence: {'PASS' if rmse_consistency_ok else 'FAIL'}  "
          f"(rmse spread = {max(rmses) - min(rmses):.3e})")

    if step2_ok and rmse_consistency_ok:
        print()
        print("OK to proceed: per-seed clip works AND seed 137 is composition-")
        print("independent at slots 0, 32, 63. The validation oracle is now")
        print("composition-stable and step-2-validated.")
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
