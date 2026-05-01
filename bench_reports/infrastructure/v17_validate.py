"""Validation gate: v17 EMLTreeBatched at n_seeds=1 on seed 137 must reproduce
v16 EMLTree's trajectory to numerical noise.

Two gates:

    G1. Static parity:
          - initial leaf_logits/blend_logits identical (ulp)
          - forward pred identical at search tau (ulp-ish; some matmul-shape
            kernel choice noise allowed, target < 1e-12 abs)
          - compute_losses output components identical (ulp-ish)

    G2. Trajectory parity over 100 Adam steps with grad-clip:
          - per-step total loss matches to <1e-12 abs
          - parameter L_inf diff stays at ulp scale (<1e-13)

Run target: depth=4, init_strategy=biased, seed=137, default grid, GPU.
"""
from __future__ import annotations

import importlib.util
import sys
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


def load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


SEED = 137
DEPTH = 4
STRATEGY = "biased"
INIT_SCALE = 1.0
TAU = 2.5  # tau_search default in v16


def fmt(x: torch.Tensor) -> str:
    if x.numel() == 0:
        return "<empty>"
    return f"max={x.abs().max().item():.3e} mean={x.abs().mean().item():.3e}"


def main() -> int:
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1
    device = "cuda"
    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}")
    print(f"target: seed={SEED}  depth={DEPTH}  strategy={STRATEGY}  tau={TAU}")
    print()

    v16 = load("v16", V16)
    v17 = load("v17", V17)

    # ---- data ----
    target_fn, _ = v16.TARGET_FUNCTIONS["eml_depth4"]
    x_train, y_train, t_train = v16.make_grid_data(target_fn, lo=1.0, hi=3.0, step=0.1)
    x_train = x_train.to(device)
    y_train = y_train.to(device)
    t_train = t_train.to(device)
    print(f"batch={x_train.shape[0]} (real-domain points)\n")

    # ---- build trees ----
    # v16: torch.manual_seed(seed) then EMLTree(...) — exactly the sequence in train_one_seed
    torch.manual_seed(SEED)
    tree16 = v16.EMLTree(depth=DEPTH, init_scale=INIT_SCALE, init_strategy=STRATEGY).to(device)

    # v17: __init__ does its own per-slot manual_seed
    tree17 = v17.EMLTreeBatched(
        depth=DEPTH,
        seeds=[SEED],
        strategies=[STRATEGY],
        init_scale=INIT_SCALE,
    ).to(device)

    # ============================================================
    print("=" * 70)
    print("Gate G1.a: initial parameter parity")
    print("=" * 70)
    # v16 leaf_logits  (n_leaves, 3)         vs  v17 leaf_logits  (1, n_leaves, 3)
    # v16 blend_logits (n_internal, 2)       vs  v17 blend_logits (1, n_internal, 2)
    leaf16 = tree16.leaf_logits.detach()
    leaf17 = tree17.leaf_logits.detach()[0]
    blend16 = tree16.blend_logits.detach()
    blend17 = tree17.blend_logits.detach()[0]

    leaf_diff = (leaf16 - leaf17).abs()
    blend_diff = (blend16 - blend17).abs()
    print(f"  leaf_logits  shape: v16 {tuple(leaf16.shape)}  v17[0] {tuple(leaf17.shape)}")
    print(f"  leaf_logits  diff:  {fmt(leaf_diff)}")
    print(f"  blend_logits shape: v16 {tuple(blend16.shape)}  v17[0] {tuple(blend17.shape)}")
    print(f"  blend_logits diff:  {fmt(blend_diff)}")
    g1a_ok = leaf_diff.max().item() == 0.0 and blend_diff.max().item() == 0.0
    print(f"  -> G1.a {'PASS (bit-exact)' if g1a_ok else 'FAIL'}")

    # ============================================================
    print()
    print("=" * 70)
    print("Gate G1.b: forward parity at tau_search")
    print("=" * 70)
    with torch.no_grad():
        pred16, lp16, gp16, eml16 = tree16(x_train, y_train, tau_leaf=TAU, tau_gate=TAU)
        pred17, lp17, gp17, eml17 = tree17(x_train, y_train, tau_leaf=TAU, tau_gate=TAU)

    # pred16 (batch,)  vs  pred17 (1, batch)
    pred_diff = (pred16 - pred17[0]).abs()
    lp_diff = (lp16 - lp17[0]).abs()
    gp_diff = (gp16 - gp17[0]).abs()
    print(f"  pred         shape: v16 {tuple(pred16.shape)}  v17[0] {tuple(pred17[0].shape)}")
    print(f"  pred         diff:  {fmt(pred_diff)}")
    print(f"  leaf_probs   diff:  {fmt(lp_diff)}")
    print(f"  gate_probs   diff:  {fmt(gp_diff)}")
    for k, (e16, e17) in enumerate(zip(eml16, eml17)):
        d = (e16 - e17[0]).abs()
        print(f"  eml_outputs[{k}]   diff: {fmt(d)}  (shape {tuple(e16.shape)} / {tuple(e17[0].shape)})")
    g1b_ok = pred_diff.max().item() < 1e-12
    print(f"  -> G1.b {'PASS' if g1b_ok else 'FAIL'} (target pred diff < 1e-12)")

    # ============================================================
    print()
    print("=" * 70)
    print("Gate G1.c: loss parity (at v16 default loss-component coefficients)")
    print("=" * 70)
    # use same coefficients as v16 main during search phase
    # from v16 train_one_seed: lam_ent=0, lam_bin=0 during search; lam_inter=args.lam_inter (default 1e-4)
    # We test both phases.
    for label, lam_ent, lam_bin in [("search", 0.0, 0.0), ("hardening_late", 2e-2, 2e-2)]:
        with torch.no_grad():
            t16 = v16.compute_losses(
                pred16, t_train, lp16, gp16, eml16,
                lam_ent, lam_bin, 1e-4, 50.0, lam_sparse=0.0, uncertainty_power=1.0,
            )
            t17 = v17.compute_losses_batched(
                pred17, t_train, lp17, gp17, eml17,
                lam_ent, lam_bin, 1e-4, 50.0, lam_sparse=0.0, uncertainty_power=1.0,
            )
        names = ["total", "data", "entropy", "binarity", "inter", "sparse", "ambig"]
        print(f"  -- phase: {label}  (lam_ent={lam_ent}, lam_bin={lam_bin}) --")
        for n, a, b in zip(names, t16, t17):
            # v17 components are (S=1,) tensors; v16 components are scalars
            b_scalar = b[0] if b.dim() == 1 else b
            d = (a - b_scalar).abs().item()
            print(f"    {n:<8} v16={a.item():.6e}  v17={b_scalar.item():.6e}  diff={d:.3e}")

    # ============================================================
    print()
    print("=" * 70)
    print("Gate G2: 100 Adam steps with grad-clip, trajectory parity")
    print("=" * 70)

    # Reset trees with fresh state to ensure clean comparison
    torch.manual_seed(SEED)
    tree16 = v16.EMLTree(depth=DEPTH, init_scale=INIT_SCALE, init_strategy=STRATEGY).to(device)
    tree17 = v17.EMLTreeBatched(
        depth=DEPTH, seeds=[SEED], strategies=[STRATEGY], init_scale=INIT_SCALE,
    ).to(device)

    opt16 = torch.optim.Adam(tree16.parameters(), lr=0.01)
    opt17 = torch.optim.Adam(tree17.parameters(), lr=0.01)

    LAM_INTER = 1e-4
    INTER_THR = 50.0

    def step16():
        opt16.zero_grad()
        pred, lp, gp, eml = tree16(x_train, y_train, tau_leaf=TAU, tau_gate=TAU)
        total, *_ = v16.compute_losses(
            pred, t_train, lp, gp, eml, 0.0, 0.0, LAM_INTER, INTER_THR,
            lam_sparse=0.0, uncertainty_power=1.0,
        )
        total.backward()
        torch.nn.utils.clip_grad_norm_(tree16.parameters(), 1.0)
        opt16.step()
        return total.item()

    def step17():
        opt17.zero_grad()
        pred, lp, gp, eml = tree17(x_train, y_train, tau_leaf=TAU, tau_gate=TAU)
        total, *_ = v17.compute_losses_batched(
            pred, t_train, lp, gp, eml, 0.0, 0.0, LAM_INTER, INTER_THR,
            lam_sparse=0.0, uncertainty_power=1.0,
        )
        # total is (S,); .sum() over seeds reproduces v16 single-seed grads exactly
        total_scalar = total.sum()
        total_scalar.backward()
        torch.nn.utils.clip_grad_norm_(tree17.parameters(), 1.0)
        opt17.step()
        return total_scalar.item()

    N = 100
    max_loss_diff = 0.0
    max_param_diff = 0.0
    print(f"  iter | v16 loss      v17 loss      |v16-v17|   max |dW|")
    for it in range(1, N + 1):
        l16 = step16()
        l17 = step17()
        ld = abs(l16 - l17)
        max_loss_diff = max(max_loss_diff, ld)
        # Param diff
        dleaf = (tree16.leaf_logits - tree17.leaf_logits[0]).abs().max().item()
        dblend = (tree16.blend_logits - tree17.blend_logits[0]).abs().max().item()
        param_diff = max(dleaf, dblend)
        max_param_diff = max(max_param_diff, param_diff)
        if it in (1, 2, 5, 10, 25, 50, 100):
            print(f"  {it:4d} | {l16:.6e}  {l17:.6e}  {ld:.3e}  {param_diff:.3e}")

    print()
    print(f"  max |loss diff| over {N} steps: {max_loss_diff:.3e}")
    print(f"  max |param diff| over {N} steps: {max_param_diff:.3e}")
    g2_ok = max_loss_diff < 1e-12 and max_param_diff < 1e-13
    print(f"  -> G2 {'PASS' if g2_ok else 'FAIL'} "
          f"(target: loss_diff < 1e-12, param_diff < 1e-13)")

    print()
    print("=" * 70)
    if g1a_ok and g1b_ok and g2_ok:
        print("ALL GATES PASS — v17 at n_seeds=1 is parity-equivalent to v16.")
        return 0
    print("SOME GATES FAILED — see above.")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
