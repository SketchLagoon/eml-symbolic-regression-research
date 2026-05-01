"""Diagnostic: can the EML trainer's tree forward + backward run on CUDA?

Imports tree_prototype_torch_v16_final.py as a module, builds a small tree,
moves it to CUDA, runs a forward pass on synthetic complex128 inputs, then a
backward. Reports the failure mode if any.

This isolates the three failure modes the user laid out:
  1. No device parameterization -> mostly handled by .to('cuda') on the module
  2. Stray CPU tensor creation in forward -> we will see device-mismatch error
  3. ComplexDouble kernel not implemented on Blackwell -> we will see
     'NotImplementedError' / 'CUDA error: ... no kernel image'
"""
from __future__ import annotations

import importlib.util
import sys
import traceback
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


def section(title: str) -> None:
    print()
    print("=" * 60)
    print(title)
    print("=" * 60)


def report(label: str, fn) -> bool:
    try:
        fn()
        print(f"  [OK]    {label}")
        return True
    except Exception as exc:
        print(f"  [FAIL]  {label}")
        print(f"          {type(exc).__name__}: {exc}")
        # Extract last frame for a hint at where it died
        tb = traceback.extract_tb(exc.__traceback__)
        if tb:
            last = tb[-1]
            print(f"          @ {Path(last.filename).name}:{last.lineno} in {last.name}")
        return False


def main() -> int:
    print(f"torch {torch.__version__}  cuda_available={torch.cuda.is_available()}")
    if torch.cuda.is_available():
        print(
            f"device={torch.cuda.get_device_name(0)}  "
            f"capability={torch.cuda.get_device_capability(0)}  "
            f"cuda_rt={torch.version.cuda}"
        )

    section("0. Standalone: complex128 exp/log on CUDA")
    z = torch.complex(
        torch.randn(1024, dtype=torch.float64),
        torch.randn(1024, dtype=torch.float64),
    )
    if torch.cuda.is_available():
        z_cu = z.to("cuda")
        report("torch.exp(complex128) on cuda", lambda: torch.exp(z_cu))
        report("torch.log(complex128) on cuda", lambda: torch.log(z_cu))
        report(
            "exp - log composition on cuda",
            lambda: (torch.exp(z_cu) - torch.log(z_cu)).sum().item(),
        )

    if not torch.cuda.is_available():
        print("\nNo CUDA — bailing.")
        return 1

    section("1. Load trainer module")
    trainer = load_trainer()
    print(f"  DTYPE       = {trainer.DTYPE}")
    print(f"  REAL_DTYPE  = {trainer.REAL_DTYPE}")
    print(f"  _BYPASS_THR = {trainer._BYPASS_THR}")

    section("2. Build tree (depth 4) and check default device")
    tree = trainer.EMLTree(depth=4, init_strategy="biased")
    p0 = next(tree.parameters())
    print(f"  default param device = {p0.device}  shape = {tuple(p0.shape)}")

    section("3. Move tree to CUDA")
    tree_cu = tree.to("cuda")
    p0 = next(tree_cu.parameters())
    print(f"  param device after .to('cuda') = {p0.device}  dtype = {p0.dtype}")

    section("4. Forward on CUDA inputs (depth 4)")
    batch = 256
    x = torch.randn(batch, dtype=trainer.REAL_DTYPE, device="cuda") * 2.0
    y = torch.randn(batch, dtype=trainer.REAL_DTYPE, device="cuda") * 2.0
    fwd_holder: dict = {}

    def run_forward():
        out, lp, gp, _ = tree_cu(x, y)
        fwd_holder["out"] = out
        fwd_holder["lp"] = lp
        fwd_holder["gp"] = gp

    ok_fwd = report("tree(x, y) on cuda", run_forward)
    if ok_fwd:
        out = fwd_holder["out"]
        print(
            f"  out.device={out.device}  out.dtype={out.dtype}  "
            f"out.shape={tuple(out.shape)}  "
            f"any_nan={torch.isnan(out.real).any().item()}  "
            f"any_inf={torch.isinf(out.real).any().item()}"
        )

    section("5. Backward on CUDA loss")
    if ok_fwd:
        target = torch.randn(batch, dtype=trainer.REAL_DTYPE, device="cuda")

        def run_backward():
            loss = ((fwd_holder["out"].real - target) ** 2).mean()
            loss.backward()

        ok_bwd = report("loss.backward() on cuda", run_backward)
        if ok_bwd:
            g = tree_cu.leaf_logits.grad
            print(
                f"  leaf_logits.grad.device={g.device}  "
                f"any_nan={torch.isnan(g).any().item()}  "
                f"any_inf={torch.isinf(g).any().item()}  "
                f"grad_norm={g.norm().item():.4e}"
            )

    section("6. CPU vs CUDA forward agreement")
    tree_cpu = trainer.EMLTree(depth=4, init_strategy="biased")
    # Match parameter values
    with torch.no_grad():
        tree_cpu.leaf_logits.copy_(tree_cu.leaf_logits.detach().cpu())
        tree_cpu.blend_logits.copy_(tree_cu.blend_logits.detach().cpu())
    x_cpu = x.cpu()
    y_cpu = y.cpu()

    def run_compare():
        out_cu, _, _, _ = tree_cu(x, y)
        out_cpu, _, _, _ = tree_cpu(x_cpu, y_cpu)
        diff = out_cu.cpu() - out_cpu
        max_re = diff.real.abs().max().item()
        max_im = diff.imag.abs().item() if diff.imag.numel() == 1 else diff.imag.abs().max().item()
        max_mag = diff.abs().max().item()
        ref_mag = out_cpu.abs().max().item()
        print(
            f"  max |Re diff| = {max_re:.3e}   max |Im diff| = {max_im:.3e}   "
            f"max |diff| = {max_mag:.3e}   |out_cpu|_max = {ref_mag:.3e}   "
            f"rel = {max_mag / max(ref_mag, 1e-300):.3e}"
        )

    report("CPU vs CUDA numerical agreement", run_compare)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
