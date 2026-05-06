# Diagnostic 3: d4 canonical-form gate topology

**Status**: completed 2026-05-06 — characterized d4's canonical form, root-gate distribution, and dominant stuck gate at failure modes.
**Source**: [analyze.py](analyze.py) operating on existing `grid_d4_stage1_perseed/` baseline (178 fit-success / 622 no-fit) plus a d3 sanity cross-check against `grid_d3_stage1_expr/`.
**Trigger**: Ablation 7 Run 1 returned NEGATIVE (Δ = −23 fit-success seeds vs d4 baseline). The d3 iter-7100 single-shock intervention is harmful at d4. This diagnostic identifies why.

## Method note

Per the SPEC's Methodology Refinement: gate-state extraction loads the per-seed `.pt` state-dict files from `grid_d4_stage1_perseed/` directly (the baseline JSON metrics, saved 2026-04-28 with an earlier trainer revision, lack the per-seed `expression` field that newer runs save). The `.pt` reconstruction was cross-checked at d3 — the same seed yields an identical snapped formula whether reconstructed from `.pt` or read from JSON. The two sources are equivalent; using `.pt` adds no risk of drift since the `.pt` files are the actual artifacts that produced the recorded fit-success metrics.

The gate-index convention (`root_idx = n_internal - 1`; `gates[k]["right"]` is the bypass probability for gate k's right input) was validated at d3 baseline before any d4 analysis ran (100% of d3 fit-success seeds have `gates[6]["right"] > 0.5`, snap-to-formula matches the canonical d3 string). The script aborts on a sanity-check failure rather than proceed with a wrong convention.

## Crisp Finding 1: d4 has a single canonical form, occupying opposite root-gate states from d3

All 178 d4 fit-success seeds share **one** snapped form:

> **`e − log(exp(e − log(exp(x) − log(y))))`**

This canonical occupies an opposite root-gate state from d3's canonical:

| Depth | Canonical form | Root EML decomposition |
|---|---|---|
| d3 | `exp(e − log(exp(y) − log(x)))` | `eml(L, 1)` → root.left = use, **root.right = bypass** |
| d4 | `e − log(exp(e − log(exp(x) − log(y))))` | `eml(1, R)` → **root.left = bypass**, root.right = use |

At d3, canonical's outer `exp()` wrapper comes from bypassing root's right input (`eml(L, 1) = exp(L) − log(1) = exp(L)`). At d4, canonical's outer `e − log()` shape comes from bypassing root's *left* input (`eml(1, R) = exp(1) − log(R) = e − log(R)`). The two depths' canonicals occupy *opposite* root-gate states — the inverse of what a naive "single-shot recipe transfers across depths" framing would predict.

Modal-form gate state across all 178 d4 fit-success seeds:
- `root.left`: median = 0.9602 (100% bypass-leaning)
- `root.right`: median = 0.3890 (0% bypass-leaning)

→ **H1 from the SPEC is confirmed**: d4 canonical has root.right at "use," opposite of d3 canonical's "bypass." The d3-tuned intervention (force root.right to bypass at iter 7100) directly destroys d4-canonical-bound seeds. This is the mechanism behind Ablation 7 Run 1's −23-seed negative result.

## Crisp Finding 2: d4 failure modes do NOT have a stuck-gate pattern at root

The joint (root.left, root.right) gate-state distribution across all 800 d4 baseline tuples:

| Cell | fit-success | no-fit |
|---|---:|---:|
| (use, use) | 0 (0.0%) | 19 (3.1%) |
| (use, BYPASS) — d3-style root pattern | 0 (0.0%) | 6 (1.0%) |
| (**BYPASS, use**) — d4 canonical root pattern | **178 (100%)** | **486 (78.1%)** |
| (BYPASS, BYPASS) — trivial-e analog | 0 (0.0%) | 111 (17.8%) |

**78.1% of d4 no-fit seeds already share the canonical root-gate pattern** (root.left bypassed, root.right at use). Their failure is not located at root. The next-largest cell (BYPASS, BYPASS) accounts for 17.8% — the d4 analog of d3's trivial-e collapse (both root inputs bypassed, formula = `eml(1, 1) = e`).

This rules out a key candidate for the d4-equivalent of the d3 intervention. At d3, the single-bit-wrong story was: failure-mode seeds have root.right stuck in "use" while canonical has it at "bypass." The d3 intervention forces that one bit, rescuing 119 seeds at iter 7100. At d4, no analogous root-level bit is wrong — most no-fit seeds have root correctly configured. The dominant failure mechanism at d4 is *not* a root-gate misalignment.

(A "force root.left at iter 7100 at d4" intervention — proposed informally during the Step 1 surfacing as a candidate transfer — would have addressed the wrong problem. Most no-fit seeds already have root.left at bypass; forcing it would do nothing for them.)

## Crisp Finding 3: a single dominant stuck gate at d4, but it lives one level below root

Across the 15 internal gates in d4's tree, the gate-side mismatch frequency vs canonical (over the 622 no-fit seeds):

| Rank | Gate-side | tree position | mismatch | canonical state |
|---|---|---|---:|---:|
| 1 | `gates[13].right` | level-1 right child (top of root's right subtree), right input | **93.4%** | **BYPASS** |
| 2 | `gates[6].left` | level-3 (leaf-parents row), node 6, left input | 68.5% | BYPASS |
| 3 | `gates[7].right` | level-3, node 7, right input | 66.7% | use |
| 4 | `gates[0].left` | level-3, node 0 | 25.6% | use |
| 5 | `gates[2].right` | level-3, node 2 | 24.1% | use |
| 6+ | various | various | <21% | various |

`gates[13]` is the level-1 right-child of root — the top of root's right subtree. In the canonical form `e − log(exp(e − log(exp(x) − log(y))))`, this is where the inner `exp()` wrapper lives, and canonical has `gates[13].right = bypass` (so this node's `eml(L, 1) = exp(L)`).

**93.4% of d4 no-fit seeds have `gates[13].right` at "use" instead of bypass** — a much sharper concentration than the runner-up gates. This is the d4 analog of the d3 finding (single-bit-wrong-at-a-specific-gate), transposed one level deeper into the tree. The mechanism class transfers; the specific gate position does not.

The combination of Finding 2 and Finding 3 settles the picture: **d4 failures are characterized by a single dominant stuck gate**, but it's `gates[13].right` (level-1 right child's right input), not root. A force-bypass intervention at this gate at iter 7100 is the candidate mechanistic analog of the d3 single-shock at d4.

## Mechanistic interpretation: the d3 → d4 transition is consistent with the `eml_depth_n` construction

The trainer defines `eml_depth_n` targets in `tree_prototype_torch_v16_final.py:46-73`. Their canonical EML forms (the symbolic shape fit-success seeds reach) have varying root-gate states:

| Depth | Trainer's target description | Canonical EML form (fit-success snap) | Root state |
|---|---|---|---|
| d3 | `e^e/(e^y − log(x))` | `exp(e − log(exp(y) − log(x)))` | root.right = bypass (outer `exp()`) |
| d4 | `log(e^x − log(y))` | `e − log(exp(e − log(exp(x) − log(y))))` | root.left = bypass (outer `e − log()`) |

This is consistent with the targets' algebraic structure: d3's `e^e/(...)` becomes `exp(e − log(...))` after EML expansion (outer `exp()`), while d4's `log(e^x − log(y))` becomes `e − log(exp(...))` after EML expansion (outer `e − log()`). The d3 mechanism's *gate position* is depth-specific — but the *abstraction* ("force the gate that controls the dominant exp-wrapper to its bypass state at the right iter") may be depth-invariant, with the gate index varying.

**A naive odd/even-depth parity does NOT generalize to d5/d6.** Cross-checking the campaign's d5 baseline (`grid_d5_stage1_perseed/`, 3 fit-success seeds, all `random_hot`): all three reach a single snapped form `e − log(exp(e − log(e − log(exp(x) − log(y)))))` with **root.left = bypass and root.right = use** — i.e., the *same* root-gate state as d4, not the d3 pattern. d3 stands alone in occupying root.right = bypass; d4 and d5 share root.left = bypass.

The pattern across depths is set by the `eml_depth_n` target function definitions, not by depth parity. d6 has zero fit-success seeds, so its canonical cannot be characterized from existing data. **The d3 → d4 transition is well-described; the d4-and-beyond pattern needs per-depth characterization rather than parity-based extrapolation.** This is a strict scope-tightening relative to an earlier draft of this section that proposed the parity hypothesis.

## Implications for Ablation 7's deferred Runs 2-4

This diagnostic resolves the "resume condition" tables in [Ablation 7's DEFERRED.md](../ablation_07_cross_depth_iter7100/DEFERRED.md):

- **Runs 2-4 as originally specified**: do NOT resume. The `--force-root-right-bypass-from-iter` flag at d4/d5/d6 targets the wrong gate. d4's experience (Δ = −23) shows this is not just unhelpful but harmful at d4. The same harm class is plausible at d5 with the same wrong-gate intervention.
- **Re-designed Runs 2-4**: a new ablation that targets `gates[13].right` (the d4 analog) is the right next step at d4. d5 and d6 require their own diagnostic to identify the analogous gate position before any ablation runs.

The original Ablation 7 SPEC anticipated this kind of outcome under "Diagnostic finding: d4 canonical has root.right active, and a different gate is the d4-analog stuck gate" → "Runs 2–4 do not resume as specified. New ablation re-targeting the identified gate becomes the natural next experiment." This diagnostic is the realization of that pre-committed branch.

## Candidate next ablation (NOT specified here — that requires its own SPEC)

What Steps 1–3 collectively suggest could work, framed as a candidate to design rather than a launched experiment:

> **Force `gates[13].right` to bypass at iter 7100 at d4** (or some 1-iter window thereabouts, paralleling the d3 Ablation 6 design). Predicted to recover a meaningful fraction of the 581 d4 no-fit seeds where `gates[13].right` is the only-or-dominant gate at "wrong" state.

This requires its own SPEC to land. Considerations the SPEC would need to address:

1. **Gate-name clarity**. The trainer's CLI flag `--force-root-right-bypass-from-iter` is hard-coded to `tree.blend_logits[:, n_internal - 1, 1]` (root's right input). Targeting `gates[13]` requires a new CLI flag (e.g., `--force-gate-bypass <flat_idx>:<side>:<from_iter>:<until_iter>`) or a code change. Either way, it's a new feature to land before the ablation runs. Bit-exact regression then required.

2. **Pre-committed acceptance criteria**. With the diagnostic in hand, an ablation at `gates[13].right` should pre-commit to:
   - **Strong positive**: ≥ +50 new fit-success seeds (similar absolute lift to d3's +119; subset of the 581 wrong-gate seeds). *This +50 estimate assumes the 581 stuck-gate no-fit seeds are otherwise canonical-compatible — i.e., that flipping `gates[13].right` to bypass at the right iter would put them in the canonical basin. The empirical ceiling depends on what fraction are single-bit-wrong vs multi-bit-wrong; this diagnostic does not characterize that. The analogous d3 number (Ablation 4 / 6 at d3) was 139 / 119 of ~580 candidate seeds — a recovery rate around 21–24%. If the d4 mechanism is similarly partial, +50 of 581 candidates (~9%) is plausible-to-conservative; if it's worse, the ablation could come in at +20–40 even with a real mechanism.*
   - **Partial / null / negative buckets** as before.
   - **Cross-depth implication**: if d4 transfers cleanly with the right gate, the depth-specific gate-translation hypothesis becomes the new generalization claim — and the obvious next experiment is to identify the analogous gate at d5/d6.

3. **What this candidate cannot answer**: whether the *iter timing* (7100) generalizes from d3 to d4. The campaign's evidence on iter timing is d3-specific. A reasonable starting assumption is that the same iter works (the schedule is identical: search 6000 + hardening 2000), but Ablation 5/6's window-duration and probe-position findings at d3 would need d4 analogs to confirm.

## What this diagnostic does NOT establish

- **The reason the canonical "exp wrapper" position shifts between odd and even depths.** The mechanistic story above is descriptive of `eml_depth_n` target structure; it doesn't predict where the wrapper lives at d5/d6 except by inference from the same structural pattern. Confirmation requires data.
- **Whether the iter-7100 timing generalizes.** This diagnostic is purely about *gate position*. The d3 timing finding (Ablation 6: 86% of recoverable gain at iter 7100) is one data point; whether it transfers to other depths and other gates is open.
- **The d3-to-d4 single-bit recipe.** The d3 mechanism rescues seeds whose state is canonical-compatible *except* at one gate. Whether the 581 d4 seeds with `gates[13].right` at "use" are otherwise canonical-compatible (or have other compounding mismatches that would prevent rescue even after fixing this gate) is unknown until the candidate ablation runs.

These remain open questions for the next experiment, not blockers for this diagnostic's findings.

## Files for this diagnostic

- [SPEC.md](SPEC.md) — pre-launch specification (with appended methodology refinement)
- [analyze.py](analyze.py) — analysis script: sanity check + .pt reconstruction cross-check + Steps 1–3
- This file — diagnostic findings, mechanistic interpretation, implications for Ablation 7

The 178-fit-success and 622-no-fit reconstructions are not committed (the .pt files they read are gitignored as run output). Re-running `analyze.py --through 3` reproduces the tables in this document.
