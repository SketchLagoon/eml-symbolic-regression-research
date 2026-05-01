"""Profile a depth-4 trainer step on GPU with torch.profiler.

Runs warmup + a few profiled steps of forward + backward + Adam.step on the
same workload as bench_complex128.py task B. Reports:
  - top aten:: ops by self CUDA time and self CPU time
  - top user-space functions by self CPU time
  - aggregate: total CUDA self time, total CPU self time
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import torch
from torch.profiler import ProfilerActivity, profile, record_function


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


def main() -> int:
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1

    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}")

    trainer = load_trainer()
    target_fn, _ = trainer.TARGET_FUNCTIONS["eml_depth4"]
    x_train, y_train, t_train = trainer.make_grid_data(target_fn, lo=1.0, hi=3.0, step=0.1)
    x_train = x_train.to("cuda")
    y_train = y_train.to("cuda")
    t_train = t_train.to("cuda")
    print(f"batch={x_train.shape[0]}  depth=4")

    torch.manual_seed(137)
    tree = trainer.EMLTree(depth=4, init_strategy="biased").to("cuda")
    opt = torch.optim.Adam(tree.parameters(), lr=1e-2)

    def step():
        opt.zero_grad()
        with record_function("forward"):
            out, _, _, _ = tree(x_train, y_train, tau_leaf=2.5, tau_gate=2.5)
        with record_function("loss"):
            loss = ((out.real - t_train.real) ** 2).mean() + ((out.imag - t_train.imag) ** 2).mean()
        with record_function("backward"):
            loss.backward()
        with record_function("optim"):
            opt.step()

    # Warmup
    for _ in range(20):
        step()
    torch.cuda.synchronize()

    PROFILE_STEPS = 10
    with profile(
        activities=[ProfilerActivity.CPU, ProfilerActivity.CUDA],
        record_shapes=False,
        with_stack=False,
    ) as prof:
        for _ in range(PROFILE_STEPS):
            step()
        torch.cuda.synchronize()

    print()
    print("=" * 80)
    print(f"Top 20 ops by SELF CUDA time (across {PROFILE_STEPS} steps)")
    print("=" * 80)
    print(prof.key_averages().table(sort_by="self_cuda_time_total", row_limit=20))

    print()
    print("=" * 80)
    print(f"Top 20 ops by SELF CPU time (across {PROFILE_STEPS} steps)")
    print("=" * 80)
    print(prof.key_averages().table(sort_by="self_cpu_time_total", row_limit=20))

    print()
    print("=" * 80)
    print("Aggregate (sum across all events)")
    print("=" * 80)
    total_cpu_self = 0
    total_cuda_self = 0
    n_kernel_launches = 0
    for ev in prof.key_averages():
        total_cpu_self += ev.self_cpu_time_total
        total_cuda_self += ev.self_cuda_time_total
        if ev.cuda_time_total > 0:
            n_kernel_launches += ev.count
    # Convert microseconds -> ms
    print(f"  Total self CPU time : {total_cpu_self / 1e3:10.2f} ms ({total_cpu_self / 1e3 / PROFILE_STEPS:.3f} ms/step)")
    print(f"  Total self CUDA time: {total_cuda_self / 1e3:10.2f} ms ({total_cuda_self / 1e3 / PROFILE_STEPS:.3f} ms/step)")
    print(f"  CUDA / CPU self     : {total_cuda_self / max(total_cpu_self, 1):.3f}")
    print(f"  Kernel-launching events: {n_kernel_launches}  ({n_kernel_launches // PROFILE_STEPS} per step)")
    print()

    if total_cuda_self < total_cpu_self / 3:
        print("  VERDICT: Python / launch overhead DOMINATES (CUDA self < 1/3 CPU self).")
        print("           Batching seeds across the tree dim will collapse this overhead massively.")
    elif total_cuda_self < total_cpu_self:
        print("  VERDICT: Mixed — Python overhead is a significant fraction.")
        print("           Batching will help meaningfully but not 10x.")
    else:
        print("  VERDICT: Real GPU compute dominates.")
        print("           Batching helps less; consider larger batches or higher depth instead.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
