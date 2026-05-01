# Ablation 4: targeted schedule — force root's right gate to bypass — spec

**Status**: pre-launch spec (now superseded by [OUTCOME.md](OUTCOME.md))
**Run name**: `grid_d3_ablation_force_root_right_v1`
**CLI flag**: `--force-root-right-bypass-from-iter 7000`

## Hypothesis being tested

For the 22 near-miss seeds whose final formula contains canonical as a
subtree but with extra structure on the right side of root
(`exp(L) − log(R)` where L is canonical's outer expression), the
specific bit that needs to flip for them to reach canonical is the
root's right gate going from "use" to "bypass". Forcing that gate to
bypass during late hardening should convert these 22 seeds to canonical.

This is the sharpest test possible for the schedule-intervention class.
Specific gate, specific hypothesis, specific predicted outcome.

## Why iter 7000?

- d3 baseline schedule: search_iters=6000, hardening_iters=2000,
  total=8000.
- Hardening phase begins at iter 6000. By iter 7000 most seeds have
  committed to a topology (the hardening tau decay locks gates in).
- 1000 iters of hardening AFTER the override gives the optimizer time
  to rebalance its other gates around the forced bypass without losing
  too much of its converged-state.
- Earlier (e.g. iter 5000 in search phase) might disrupt convergence;
  later (e.g. iter 7800) might not give enough room to adjust.

## Mechanistic reframe (after Diagnostic 1)

The crisp finding from Diagnostic 1 — that 100% of fit-success seeds
visit canonical mid-training and 0% of no-fit seeds ever do — reframes
this ablation. The 22 near-miss seeds *never visited canonical*. They
went directly from init to their final near-miss state without
traversing canonical at any eval point. So they're not in the
canonical basin — they're in a different basin that *happens* to share
a sub-expression with canonical.

This makes Ablation 4 a discriminator between two interpretations:

- **Interpretation A: rest-of-state is canonical-compatible.** The
  optimizer's leaf logits and other gate values at iter 7000 are
  close enough to canonical's configuration that flipping the one
  wrong gate (root's right) puts the seed in the canonical basin
  by iter 8000.

- **Interpretation B: rest-of-state is incompatible.** The
  optimizer's state at iter 7000 is configured around the near-miss
  attractor. Flipping just the root's right gate doesn't move the
  rest, so the result is still wrong — just wrong in a different
  way.

The data so far doesn't distinguish these. Ablation 4 will.

## Predicted outcomes per acceptance criteria (4-bucket granularity)

| Outcome | Fraction of 22 near-miss reaching canonical | Interpretation | Next move |
|---|---|---|---|
| Strong positive | ≥ 18/22 (≥82%) | A confirmed: rest-of-state was canonical-compatible. Forced gate flip is sufficient. | Test analogous targeted interventions on other failure modes / depths. |
| Partial positive | 10–17/22 (45–77%) | Mixed: subset of near-miss seeds were canonical-compatible-except-gate, others weren't. | Investigate what distinguishes the two subsets — does any property predict which near-miss is "near"? |
| Weak positive | 3–9/22 (14–40%) | Gate flip helps in a small fraction. Most near-miss seeds have substantively different optimizer state, not just a wrong gate. | "Near-miss" label is misleading — distance is in expression-substring space, not state space. Pivot. |
| Null | 0–2/22 (≤9%) | B confirmed: these seeds aren't near canonical in configuration-space, just in substring-matching. | Schedule mechanism doesn't even work for the case it's most directly suited to. Broader schedule interventions unlikely to help. |

## What to watch beyond the 22 near-miss seeds

The override applies to ALL 800 seeds (it's a global trainer
modification, not per-seed). The full distribution shift is informative
beyond the headline question:

- **cc-to-0 seeds** (`e − log(exp(e))`): root currently is
  `eml(1, exp(e))` (root.left=bypass, root.right=use). With root.right
  forced to bypass, root becomes `eml(1, 1) = e`. Predicted shift:
  cc-to-0 → trivial-e. Watch this.
- **Trivial-e seeds** (`e`): already at root = `eml(1, 1)`. No-op.
- **Single-variable / wrong-shape seeds**: all involve root.right=use.
  Forcing it to bypass collapses them via the same mechanism.
  Predicted shift: most → trivial-e or canonical (depending on left side).
- **Surprising finding to watch for**: if some unexpected fraction of
  non-near-miss seeds suddenly reach canonical, the gate flip is
  *broadly* useful, not just narrowly applicable to substring-matching
  seeds. That would be a much stronger result than the headline
  question implies.

## Note on the broader research landscape

Even if Ablation 4 is strong-positive, two distinct factors are at play
(per [Diagnostic 1](../diagnostic_01_within_strategy/DIAGNOSTIC.md)):
1. **Init geometry as facilitator**: low gate-extremity inits (random_hot)
   make canonical *reachable* more often. Other strategies' high-extremity
   inits restrict which trajectories are accessible.
2. **Trajectory dynamics as selector**: even from a reachable init, only
   some trajectories actually visit canonical. Selection happens during
   training, not at init.

A targeted gate-flip intervention addresses (1) for some specific subset.
It does not address (2) — the trajectory-selection question — which
remains open regardless of Ablation 4's outcome.

## Verification before launch

1. Bit-exact regression v4 at flag=None → must match grid_d3_stage1_expr.
   In progress: `grid_d3_regression_v4` running in background.
2. Inspect smoke test result with the flag set, verify root's right
   gate is forced ≈ 1.0 in extracted expressions.

## Run command (after regression passes)

```
python tree_prototype_torch_v17_batched.py \
  --target-fn eml_depth3 --depth 3 --init-strategy all \
  --seed0 137 --n-seeds 200 --batch-seeds 1024 \
  --device cuda --skip-plot --no-history \
  --force-root-right-bypass-from-iter 7000 \
  --save-prefix .../grid_d3_ablation_force_root_right_v1
```
