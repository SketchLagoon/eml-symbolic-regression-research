"""Bench complex128 on GPU only (CPU skipped per request).

Two benches:
  A. torch.exp / torch.log on a complex128 tensor of shape (10000, 100), GPU,
     20 iters, median wall time.
  B. Realistic per-iter cost of the EML trainer: builds the default grid (~440
     real-domain pts after filtering), constructs a depth-4 EMLTree on GPU,
     runs forward + backward + optimizer.step() in a tight loop. Reports
     time-per-step and projects full-grid wall time.
"""
from __future__ import annotations

import importlib.util
import statistics
import sys
import time
from pathlib import Path

import torch


TRAINER = Path(
    r"E:/code/2026/eml-machine-learning-reasearch/SymbolicRegressionPackage"
    r"/EML_toolkit/EmL_training/PyTorch_v16_final/tree_prototype_torch_v16_final.py"
)


def load_trainer():
    spec = importlib.util.spec_from_file_location("trainer_mod", TRAINER)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["trainer_mod"] = mod
    spec.loader.exec_module(mod)
    return mod


SHAPE = (10000, 100)
WARMUP_A = 3
ITERS_A = 20

WARMUP_B = 5
ITERS_B = 50


def bench_op(op) -> tuple[float, float, float]:
    g = torch.Generator(device="cpu").manual_seed(42)
    real = torch.randn(*SHAPE, generator=g, dtype=torch.float64) * 4.0
    imag = torch.randn(*SHAPE, generator=g, dtype=torch.float64) * 4.0
    x = torch.complex(real, imag).to("cuda")
    samples: list[float] = []
    for _ in range(WARMUP_A):
        op(x)
        torch.cuda.synchronize()
    for _ in range(ITERS_A):
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        op(x)
        torch.cuda.synchronize()
        samples.append(time.perf_counter() - t0)
    return statistics.median(samples), statistics.mean(samples), statistics.stdev(samples)


def run_microbench() -> None:
    print("=" * 70)
    print(f"A. complex128 ops at shape {SHAPE} (= {SHAPE[0] * SHAPE[1]:,} elements) on GPU")
    print("=" * 70)
    for op_name, op in [("torch.exp", torch.exp), ("torch.log", torch.log)]:
        med, mean, sd = bench_op(op)
        elem = SHAPE[0] * SHAPE[1]
        print(
            f"  {op_name:<12} median={med * 1e3:8.3f} ms  mean={mean * 1e3:8.3f} ms  "
            f"sd={sd * 1e3:6.3f} ms   ({elem / med / 1e9:.3f} Gelem/s)"
        )


def bench_trainer_step(trainer, depth: int = 4) -> tuple[float, float, float, int]:
    target_fn, _ = trainer.TARGET_FUNCTIONS["eml_depth4"]
    x_train, y_train, t_train = trainer.make_grid_data(target_fn, lo=1.0, hi=3.0, step=0.1)
    x_train = x_train.to("cuda")
    y_train = y_train.to("cuda")
    t_train = t_train.to("cuda")

    torch.manual_seed(137)
    tree = trainer.EMLTree(depth=depth, init_strategy="biased").to("cuda")
    opt = torch.optim.Adam(tree.parameters(), lr=1e-2)
    batch = x_train.shape[0]

    def step():
        opt.zero_grad()
        out, _, _, _ = tree(x_train, y_train, tau_leaf=2.5, tau_gate=2.5)
        loss_real = ((out.real - t_train.real) ** 2).mean()
        loss_imag = ((out.imag - t_train.imag) ** 2).mean()
        loss = loss_real + loss_imag
        loss.backward()
        opt.step()

    for _ in range(WARMUP_B):
        step()
        torch.cuda.synchronize()

    samples: list[float] = []
    for _ in range(ITERS_B):
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        step()
        torch.cuda.synchronize()
        samples.append(time.perf_counter() - t0)

    return (
        statistics.median(samples),
        statistics.mean(samples),
        statistics.stdev(samples) if len(samples) > 1 else 0.0,
        batch,
    )


def run_trainer_bench(trainer) -> None:
    print()
    print("=" * 70)
    print("B. depth-4 fwd + bwd + Adam.step on GPU (default grid)")
    print("=" * 70)
    med, mean, sd, batch = bench_trainer_step(trainer)
    print(f"  batch={batch}  median={med * 1e3:8.3f} ms  mean={mean * 1e3:8.3f} ms  sd={sd * 1e3:6.3f} ms")
    per_seed = med * 8000
    print(f"  Projected per seed-strategy at 8000 iters (6000 search + 2000 hardening):")
    print(f"    GPU = {per_seed:6.1f} s = {per_seed / 60:.2f} min")
    seeds = 200
    tgt = 5
    strat = 4
    total = seeds * tgt * strat
    print(f"  Full grid (200 seeds * 5 target_fns * 4 strategies = {total:,} runs):")
    print(f"    GPU sequential : {per_seed * total / 3600:8.2f} h = {per_seed * total / 86400:.2f} days")


def main() -> int:
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1
    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}  cuda_rt={torch.version.cuda}")
    print(f"warmup A={WARMUP_A} iters A={ITERS_A}   warmup B={WARMUP_B} iters B={ITERS_B}")
    print()
    run_microbench()
    trainer = load_trainer()
    run_trainer_bench(trainer)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
