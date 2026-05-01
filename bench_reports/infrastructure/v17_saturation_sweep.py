"""Step 4: saturation sweep + VRAM characterization.

For each (depth, n_seeds) pair, measure:
  - per-step wall-clock (forward + backward + Adam.step), median over N timed iters
  - per-seed wall-clock (= per-step / n_seeds)
  - peak VRAM during the timed loop

Pairs:
  depths       in [4, 6]
  n_seeds      in [1, 16, 64, 256, 1024, 2048]

Curve shape question: at what n_seeds does per-seed wall stop dropping?
That's the saturation point; choosing a batch size near (but below) that is
the right grid setting.

Uses train_seed_batch's underlying step pattern but with a synthetic loop —
no convergence tracking, no eval, no phase transitions. Pure compute.
"""
from __future__ import annotations

import argparse
import importlib.util
import statistics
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


WARMUP = 5
ITERS = 30


def bench_one(v16_mod, v17_mod, depth: int, n_seeds: int, batch_size_data: int = 441):
    """Returns (median_step_s, peak_vram_bytes) or None if OOM."""
    target_fn, _ = v16_mod.TARGET_FUNCTIONS[f"eml_depth{depth}"]
    x_train, y_train, t_train = v16_mod.make_grid_data(target_fn, lo=1.0, hi=3.0, step=0.1)
    x_train = x_train.to("cuda")
    y_train = y_train.to("cuda")
    t_train = t_train.to("cuda")

    seeds = list(range(137, 137 + n_seeds))
    strategies = ["biased"] * n_seeds

    torch.cuda.empty_cache()
    torch.cuda.reset_peak_memory_stats()

    try:
        tree = v17_mod.EMLTreeBatched(
            depth=depth, seeds=seeds, strategies=strategies,
            init_scale=1.0,
        ).to("cuda")
    except torch.cuda.OutOfMemoryError as ex:
        return None, str(ex)
    opt = torch.optim.Adam(tree.parameters(), lr=0.01)

    LAM_INTER = 1e-4

    def step():
        opt.zero_grad()
        pred, lp, gp, eml = tree(x_train, y_train, tau_leaf=2.5, tau_gate=2.5)
        total, *_ = v17_mod.compute_losses_batched(
            pred, t_train, lp, gp, eml,
            lam_ent=0.0, lam_bin=0.0,
            lam_inter=LAM_INTER, inter_threshold=50.0,
            lam_sparse=0.0, uncertainty_power=1.0,
        )
        total.sum().backward()
        v17_mod.clip_grad_norm_per_seed(tree, max_norm=1.0)
        opt.step()

    # Warmup
    try:
        for _ in range(WARMUP):
            step()
        torch.cuda.synchronize()
    except torch.cuda.OutOfMemoryError as ex:
        return None, str(ex)

    samples = []
    try:
        for _ in range(ITERS):
            torch.cuda.synchronize()
            t0 = time.perf_counter()
            step()
            torch.cuda.synchronize()
            samples.append(time.perf_counter() - t0)
    except torch.cuda.OutOfMemoryError as ex:
        return None, str(ex)

    median = statistics.median(samples)
    peak_vram = torch.cuda.max_memory_allocated()
    # Free
    del tree, opt
    torch.cuda.empty_cache()
    return median, peak_vram


def main():
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1
    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}")
    total_vram = torch.cuda.get_device_properties(0).total_memory
    print(f"total VRAM = {total_vram / 1024**3:.1f} GiB")
    print(f"warmup={WARMUP}  iters={ITERS}\n")

    v16_mod = load("v16", V16)
    v17_mod = load("v17", V17)

    DEPTHS = [4, 6]
    N_SEEDS = [1, 16, 64, 256, 1024, 2048]

    results = []
    for depth in DEPTHS:
        print("=" * 70)
        print(f"depth = {depth}")
        print("=" * 70)
        print(
            f"  {'n_seeds':>8} | {'step_med':>10} | {'per_seed':>10} | "
            f"{'rel_persd':>10} | {'peak VRAM':>11} | {'rel/total':>9}"
        )
        prev_per_seed = None
        for n in N_SEEDS:
            med, vram_or_err = bench_one(v16_mod, v17_mod, depth, n)
            if med is None:
                print(f"  {n:>8} | OOM: {vram_or_err[:40]}")
                results.append({"depth": depth, "n_seeds": n, "oom": True})
                break
            per_seed = med / n
            rel = "" if prev_per_seed is None else f"{per_seed / prev_per_seed:.3f}"
            vram_gib = vram_or_err / 1024**3
            rel_total = vram_or_err / total_vram
            print(
                f"  {n:>8} | {med * 1e3:>8.2f}ms | {per_seed * 1e3:>8.3f}ms | "
                f"{rel:>10} | {vram_gib:>8.3f}GiB | {rel_total:>8.1%}"
            )
            results.append({
                "depth": depth, "n_seeds": n, "step_s": med, "per_seed_s": per_seed,
                "vram_bytes": vram_or_err, "vram_gib": vram_gib,
            })
            prev_per_seed = per_seed
        print()

    # Saturation analysis
    print("=" * 70)
    print("Saturation analysis")
    print("=" * 70)
    for depth in DEPTHS:
        rows = [r for r in results if r.get("depth") == depth and not r.get("oom")]
        if len(rows) < 2:
            continue
        # Saturation: where per_seed stops decreasing significantly
        print(f"  depth {depth}:")
        sat_n = None
        for i in range(1, len(rows)):
            improvement = (rows[i - 1]["per_seed_s"] - rows[i]["per_seed_s"]) / rows[i - 1]["per_seed_s"]
            arrow = "->" if improvement > 0.05 else "PLATEAU"
            print(
                f"    n={rows[i - 1]['n_seeds']:>5} -> n={rows[i]['n_seeds']:<5}  "
                f"per_seed: {rows[i - 1]['per_seed_s'] * 1e3:.3f}ms -> {rows[i]['per_seed_s'] * 1e3:.3f}ms  "
                f"({arrow}, {improvement * 100:+.1f}%)"
            )
            if improvement < 0.05 and sat_n is None:
                sat_n = rows[i - 1]["n_seeds"]
        # Also report best per-seed
        best = min(rows, key=lambda r: r["per_seed_s"])
        print(f"    best per-seed: n={best['n_seeds']}  {best['per_seed_s'] * 1e3:.3f}ms  "
              f"(VRAM {best['vram_gib']:.2f} GiB)")
        # Recommended grid batch size: largest tested below saturation knee, with VRAM headroom
        # Default heuristic: pick n where per-seed is within 10% of best AND VRAM < 50% total
        candidates = [
            r for r in rows
            if r["per_seed_s"] <= best["per_seed_s"] * 1.10 and r["vram_bytes"] < 0.5 * total_vram
        ]
        rec = max(candidates, key=lambda r: r["n_seeds"]) if candidates else None
        if rec is not None:
            print(
                f"    grid recommendation: batch-seeds = {rec['n_seeds']}  "
                f"(per-seed {rec['per_seed_s'] * 1e3:.3f}ms, VRAM {rec['vram_gib']:.2f} GiB "
                f"= {rec['vram_bytes'] / total_vram:.1%} of {total_vram / 1024**3:.1f} GiB)"
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
