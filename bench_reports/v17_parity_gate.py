"""Trajectory parity gate: full-training v16 vs v17 (S=1) on seed 137 d3 biased.

Runs both training algorithms in the same process, in lockstep, capturing
full state at every 200-iter checkpoint:
  - leaf_logits, blend_logits
  - Adam optimizer state (exp_avg, exp_avg_sq, step)
  - loss components (data_loss, entropy, binarity, total)
  - phase, lr_mult, hardening_iter, plateau_counter
  - optimizer.param_groups[0]["lr"] at the moment of step

Both implementations use the same forward (EMLTreeBatched at S=1 reduces
bit-exactly to v16.EMLTree per the existing parity gate), the same data,
the same global clip_grad_norm. The ONLY difference is how lr_mult is
applied: v16 sets optimizer.lr per iter, v17 scales grad pre-step. And
how phase transitions handle Adam state: v16 creates a NEW optimizer,
v17 keeps the existing one.

This gate makes those differences visible empirically. NO FIX is applied
here — purely diagnostic.

Output: a wide diff table per-checkpoint showing where divergence appears
and what diverges first.
"""
from __future__ import annotations

import argparse
import importlib.util
import math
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


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def make_args(device: str = "cuda") -> argparse.Namespace:
    return argparse.Namespace(
        target_fn="eml_depth3", depth=3, init_scale=1.0,
        init_strategy="biased",
        data_lo=1.0, data_hi=3.0, data_step=0.1,
        search_iters=6000, hardening_iters=2000,
        lr=0.01, tau_search=2.5, tau_hard=0.01,
        hardening_tau_power=2.0, hardening_lr_floor=0.01,
        patience=4200, patience_threshold=1e-2, plateau_rtol=1e-3,
        lam_ent_hard=2e-2, lam_bin_hard=2e-2,
        lam_inter=1e-4, inter_threshold=50.0, eml_clamp=1e300,
        eval_every=200,
        device=device,
    )


def opt_state(opt, p):
    """Return (exp_avg, exp_avg_sq, step) from optimizer state, or (None,)*3."""
    s = opt.state.get(p, {})
    ea = s.get("exp_avg", None)
    eas = s.get("exp_avg_sq", None)
    step = s.get("step", None)
    if hasattr(step, "item"):
        step = step.item()
    return ea, eas, step


def main():
    if not torch.cuda.is_available():
        print("No CUDA — bailing.")
        return 1
    device = "cuda"
    print(f"torch={torch.__version__}  device={torch.cuda.get_device_name(0)}\n")

    v16 = load("v16", V16)
    v17 = load("v17", V17)
    args = make_args(device)
    SEED = 137
    DEPTH = 3
    STRATEGY = "biased"
    CHECKPOINT_EVERY = 200
    TOTAL_ITERS = args.search_iters + args.hardening_iters

    # Data
    target_fn, target_desc = v16.get_target_fn(args.target_fn)
    print(f"target: {args.target_fn} = {target_desc}")
    x_train, y_train, t_train = v16.make_grid_data(
        target_fn, lo=args.data_lo, hi=args.data_hi, step=args.data_step
    )
    x_train = x_train.to(device)
    y_train = y_train.to(device)
    t_train = t_train.to(device)
    print(f"data points = {x_train.shape[0]}\n")

    # Trees with bit-identical init (verified)
    torch.manual_seed(SEED)
    tree16 = v16.EMLTree(depth=DEPTH, init_strategy=STRATEGY).to(device)
    tree17 = v17.EMLTreeBatched(
        depth=DEPTH, seeds=[SEED], strategies=[STRATEGY],
    ).to(device)
    init_diff_leaf = (tree16.leaf_logits - tree17.leaf_logits[0]).abs().max().item()
    init_diff_blend = (tree16.blend_logits - tree17.blend_logits[0]).abs().max().item()
    print(f"init parity: leaf diff = {init_diff_leaf:.3e}  blend diff = {init_diff_blend:.3e}")
    assert init_diff_leaf == 0 and init_diff_blend == 0, "init parity broken — bail"

    # Optimizers
    opt16 = torch.optim.Adam(tree16.parameters(), lr=args.lr)
    # v17: now using PerSeedAdam with per-seed lr scheduling and reset_seed at
    # phase transition. This is the post-fix v17 path; pre-fix used
    # torch.optim.Adam + grad scaling for lr_mult, which broke at d3.
    opt17 = v17.PerSeedAdam(tree17.parameters(), n_seeds=1, lr=args.lr)

    # v16-style state
    phase_16 = "search"
    hardening_iter_16: int | None = None
    hard_step_16 = 0
    best_soft_loss_16 = float("inf")
    best_soft_state_16 = None
    plateau_counter_16 = 0

    # v17-style state
    phase_17 = "search"
    hardening_iter_17: int | None = None
    hard_step_17 = 0
    best_soft_loss_17 = float("inf")
    best_soft_state_17 = None
    plateau_counter_17 = 0

    # No NaN handling here — we want to see the lr_mult / Adam-reset divergence
    # cleanly. If NaN happens, we bail.

    print(f"\n{'iter':>6} | {'v16_lrmt':>8} {'v17_lrmt':>8} | "
          f"{'v16_optlr':>10} {'v17_optlr':>10} | "
          f"{'v16_dl':>11} {'v17_dl':>11} {'dl_diff':>10} | "
          f"{'v16_phase':>10} {'v17_phase':>10} | "
          f"{'leaf_diff':>10} {'m_diff':>10} {'v_diff':>10}")
    print("-" * 170)

    for it in range(1, TOTAL_ITERS + 1):
        # ===================== v16-style step =====================
        # Phase transition (v16 logic)
        if phase_16 == "search":
            if it > args.search_iters or (
                plateau_counter_16 >= args.patience
                and best_soft_loss_16 < args.patience_threshold
            ):
                phase_16 = "hardening"
                hardening_iter_16 = it
                hard_step_16 = 0
                if best_soft_state_16 is not None:
                    tree16.load_state_dict(best_soft_state_16)
                    # **KEY**: v16 creates a fresh Adam optimizer on phase transition.
                    opt16 = torch.optim.Adam(tree16.parameters(), lr=args.lr)

        # tau, lambdas, lr_mult
        if phase_16 == "search":
            tau_16 = args.tau_search
            lam_ent_16 = 0.0
            lam_bin_16 = 0.0
            lr_mult_16 = 1.0
        else:
            if hard_step_16 >= args.hardening_iters:
                tau_16 = args.tau_hard
                lam_ent_16 = args.lam_ent_hard
                lam_bin_16 = args.lam_bin_hard
                lr_mult_16 = args.hardening_lr_floor
            else:
                t = hard_step_16 / max(1, args.hardening_iters)
                t_tau = t ** args.hardening_tau_power
                tau_16 = args.tau_search * (args.tau_hard / args.tau_search) ** t_tau
                lam_ent_16 = t * args.lam_ent_hard
                lam_bin_16 = t * args.lam_bin_hard
                lr_mult_16 = max(args.hardening_lr_floor, (1.0 - t) ** 2)
                hard_step_16 += 1

        opt16.param_groups[0]["lr"] = args.lr * lr_mult_16
        opt16.zero_grad()
        pred_16, lp_16, gp_16, eml_16 = tree16(
            x_train, y_train, tau_leaf=tau_16, tau_gate=tau_16
        )
        total_16, dl_16, ent_16, bin_16, _, _, _ = v16.compute_losses(
            pred_16, t_train, lp_16, gp_16, eml_16,
            lam_ent_16, lam_bin_16, args.lam_inter, args.inter_threshold,
            lam_sparse=0.0, uncertainty_power=1.0,
        )
        if not torch.isfinite(total_16):
            print(f"iter {it}: v16 produced non-finite total; bailing")
            break
        total_16.backward()
        torch.nn.utils.clip_grad_norm_(tree16.parameters(), 1.0)
        opt16.step()
        soft_loss_16 = float(dl_16.item())
        if math.isfinite(soft_loss_16) and soft_loss_16 < best_soft_loss_16:
            rel_imp = (best_soft_loss_16 - soft_loss_16) / max(best_soft_loss_16, 1e-15)
            best_soft_loss_16 = soft_loss_16
            best_soft_state_16 = {
                k: v.detach().clone() for k, v in tree16.state_dict().items()
            }
            plateau_counter_16 = (
                0 if rel_imp > args.plateau_rtol else plateau_counter_16 + 1
            )
        else:
            plateau_counter_16 += 1

        # ===================== v17-style step =====================
        # Phase transition (FIXED v17 logic: restores params AND resets Adam slot)
        if phase_17 == "search":
            if it > args.search_iters or (
                plateau_counter_17 >= args.patience
                and best_soft_loss_17 < args.patience_threshold
            ):
                phase_17 = "hardening"
                hardening_iter_17 = it
                hard_step_17 = 0
                if best_soft_state_17 is not None:
                    with torch.no_grad():
                        tree17.leaf_logits[0].copy_(best_soft_state_17["leaf_logits"])
                        tree17.blend_logits[0].copy_(best_soft_state_17["blend_logits"])
                    # **FIX**: also reset the slot's Adam state (mirrors v16's
                    # `optimizer = torch.optim.Adam(...)` at phase transition).
                    opt17.reset_seed(0)

        if phase_17 == "search":
            tau_17 = args.tau_search
            lam_ent_17 = 0.0
            lam_bin_17 = 0.0
            lr_mult_17 = 1.0
        else:
            if hard_step_17 >= args.hardening_iters:
                tau_17 = args.tau_hard
                lam_ent_17 = args.lam_ent_hard
                lam_bin_17 = args.lam_bin_hard
                lr_mult_17 = args.hardening_lr_floor
            else:
                t = hard_step_17 / max(1, args.hardening_iters)
                t_tau = t ** args.hardening_tau_power
                tau_17 = args.tau_search * (args.tau_hard / args.tau_search) ** t_tau
                lam_ent_17 = t * args.lam_ent_hard
                lam_bin_17 = t * args.lam_bin_hard
                lr_mult_17 = max(args.hardening_lr_floor, (1.0 - t) ** 2)
                hard_step_17 += 1

        # v17 (FIXED): per-seed lr via PerSeedAdam.set_lr_per_seed; raw grads
        # to optimizer (no pre-scaling). Mirrors v16's Adam-with-modified-lr.
        opt17.zero_grad()
        tau_t = torch.tensor([tau_17], dtype=v17.REAL_DTYPE, device=device)
        lam_ent_t = torch.tensor([lam_ent_17], dtype=v17.REAL_DTYPE, device=device)
        lam_bin_t = torch.tensor([lam_bin_17], dtype=v17.REAL_DTYPE, device=device)
        pred_17, lp_17, gp_17, eml_17 = tree17(
            x_train, y_train, tau_leaf=tau_t, tau_gate=tau_t
        )
        total_17, dl_17, ent_17, bin_17, _, _, _ = v17.compute_losses_batched(
            pred_17, t_train, lp_17, gp_17, eml_17,
            lam_ent_t, lam_bin_t, args.lam_inter, args.inter_threshold,
            lam_sparse=0.0, uncertainty_power=1.0,
        )
        total_17_scalar = total_17.sum()
        if not torch.isfinite(total_17_scalar):
            print(f"iter {it}: v17 produced non-finite total; bailing")
            break
        total_17_scalar.backward()
        # Use external global clip to match v16 exactly (at S=1, per-seed clip
        # equals global clip, but for parity testing use the same code path).
        torch.nn.utils.clip_grad_norm_(tree17.parameters(), 1.0)
        # Per-seed lr (S=1 just one element)
        lr_per_t = torch.tensor([args.lr * lr_mult_17], dtype=v17.REAL_DTYPE, device=device)
        opt17.set_lr_per_seed(lr_per_t)
        opt17.step()
        soft_loss_17 = float(dl_17[0].item())
        if math.isfinite(soft_loss_17) and soft_loss_17 < best_soft_loss_17:
            rel_imp = (best_soft_loss_17 - soft_loss_17) / max(best_soft_loss_17, 1e-15)
            best_soft_loss_17 = soft_loss_17
            best_soft_state_17 = {
                "leaf_logits": tree17.leaf_logits[0].detach().clone(),
                "blend_logits": tree17.blend_logits[0].detach().clone(),
            }
            plateau_counter_17 = (
                0 if rel_imp > args.plateau_rtol else plateau_counter_17 + 1
            )
        else:
            plateau_counter_17 += 1

        # ===================== Checkpoint =====================
        if it % CHECKPOINT_EVERY == 0:
            v16_leaf = tree16.leaf_logits.detach()
            v17_leaf = tree17.leaf_logits[0].detach()
            v16_blend = tree16.blend_logits.detach()
            v17_blend = tree17.blend_logits[0].detach()
            ea16, eas16, step16 = opt_state(opt16, tree16.leaf_logits)
            ea17, eas17, step17 = opt_state(opt17, tree17.leaf_logits)
            ea17_slot = ea17[0] if ea17 is not None and ea17.dim() == 3 else ea17
            eas17_slot = eas17[0] if eas17 is not None and eas17.dim() == 3 else eas17

            leaf_diff = (v16_leaf - v17_leaf).abs().max().item()
            blend_diff = (v16_blend - v17_blend).abs().max().item()
            m_diff = (ea16 - ea17_slot).abs().max().item() if (ea16 is not None and ea17_slot is not None) else float("nan")
            v_diff = (eas16 - eas17_slot).abs().max().item() if (eas16 is not None and eas17_slot is not None) else float("nan")
            dl_diff = abs(soft_loss_16 - soft_loss_17)

            v17_effective_lr = args.lr * lr_mult_17  # PerSeedAdam stores it per-seed
            print(
                f"{it:>6} | {lr_mult_16:>8.4f} {lr_mult_17:>8.4f} | "
                f"{opt16.param_groups[0]['lr']:>10.4e} {v17_effective_lr:>10.4e} | "
                f"{soft_loss_16:>11.4e} {soft_loss_17:>11.4e} {dl_diff:>10.3e} | "
                f"{phase_16:>10} {phase_17:>10} | "
                f"{leaf_diff:>10.3e} {m_diff:>10.3e} {v_diff:>10.3e}"
            )

            # Surface phase-transition events specifically
            if phase_16 == "hardening" and phase_17 == "search":
                print(f"  ** v16 entered hardening at iter {hardening_iter_16}, v17 still in search **")
            if phase_17 == "hardening" and phase_16 == "search":
                print(f"  ** v17 entered hardening at iter {hardening_iter_17}, v16 still in search **")

    # ===================== Final summary =====================
    print()
    print(f"Final state:")
    print(f"  v16: phase={phase_16}  hardening_iter={hardening_iter_16}  best_soft_loss={best_soft_loss_16:.6e}")
    print(f"  v17: phase={phase_17}  hardening_iter={hardening_iter_17}  best_soft_loss={best_soft_loss_17:.6e}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
