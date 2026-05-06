# Diagnostic 3: d4 canonical-form gate topology — spec

**Status**: pre-launch (awaiting review before analysis runs)
**Source data**: existing `grid_d4_stage1_perseed/` baseline metrics — no new training runs required.
**Expected compute**: minutes. Analysis-only diagnostic; reads and aggregates existing per-seed snapped expressions.
**Trigger**: Ablation 7 Run 1 returned NEGATIVE (Δ = −23 vs d4 baseline). The d3 iter-7100 single-shock mechanism does not transfer to d4. This diagnostic is the pre-committed pause-and-investigate path the SPEC's "Scenario D" specified.

## Question this diagnostic answers

**Why does forcing root.right to bypass at iter 7100 *hurt* d4 fit-success when the same intervention *helps* at d3?**

The d3 mechanism rested on two empirical claims:
1. d3 fit-success seeds reach a snapped form where root.right = bypass (so the canonical formula treats root's right input as the constant `1`).
2. d3 failure-mode seeds at iter 7100 have a parameter state that is canonical-compatible *except* the root.right gate, which is stuck in "use." Forcing it to bypass flips that one bit and rescues them.

At d4, claim (1) might be false (d4 canonical may USE root.right), or claim (2)'s analog might involve a different stuck gate. The Run 1 negative result is consistent with either.

## Hypothesis

**H1 (simplest)**: d4 canonical has root.right = "use" (active), not bypass. Forcing root.right to bypass destroys d4-canonical-bound seeds rather than rescuing failure-mode seeds.

**H2**: d4 canonical may or may not have root.right at a particular state, but d4 failure modes have a *different* dominant stuck gate than root.right. Some other gate (root.left? a level-2 gate? a leaf-parent?) is the d4 analog of "the wrong-state bit."

**H3**: d4 failure modes are heterogeneous — no single dominant stuck gate, so no single-gate intervention can recover them. Mechanism class transfers; specific intervention does not.

**H4 (unexpected)**: something else surfaces that doesn't fit H1/H2/H3 cleanly.

These are not mutually exclusive — H1 and H2 in particular could both hold simultaneously (canonical uses root.right *and* a different gate is the failure-mode stuck gate).

## Methodology

All analyses operate on the existing `grid_d4_stage1_perseed/` metrics file (800 tuples = 200 seeds × 4 strategies, depth 4, snap-success threshold per the campaign's standard config). The trainer saves a snapped tree expression per tuple, including per-gate left/right probabilities — sufficient to characterize gate states.

### Step 1: identify d4's canonical form(s)

For each fit-success tuple (178 of 800 at d4 baseline):
- Extract the snapped tree expression
- Group by symbolic equivalence: two seeds belong to the same form-class iff their snapped trees produce identical standard-form expressions (the same notion the campaign has used at d3 and elsewhere — implemented in `analyze.py`, not by referencing a specific named function from another module)
- Tabulate which symbolic forms account for the fit-success population

**Recorded outcomes**:
- Number of distinct canonical forms among fit-success seeds
- Modal canonical form's symbolic representation
- Per-form gate-state pattern at root, root's left input, root's right input (use vs bypass; see Step 2 for the gate-index disambiguation)

The d3 finding was that **all 122 fit-success seeds shared one canonical form**. If d4 has the same single-form pattern, characterizing root's right-input gate at the modal form answers H1 directly. If d4 has multiple canonical forms (heterogeneous fit-success), the characterization needs to handle that.

### Step 2: characterize root-level gate states across the population

**Important indexing clarification.** The campaign's "root.right" terminology refers to **the right-input gate of the root EML primitive** — i.e., the probability that the root's right input is bypassed (`gates[root_idx]["right"]` in the saved expression JSON). This is *not* the gate at the level-1 right-child internal node. At depth d:

| Symbol | Meaning | Index in saved gates array |
|---|---|---|
| `root_idx` | flat index of the root internal node | `n_internal - 1 = 2^d - 2` (= 14 at d4) |
| `root.left` (campaign) | gate prob for root's left input | `gates[root_idx]["left"]` |
| `root.right` (campaign) | gate prob for root's right input — **what Ablation 4/6/7 force to bypass** | `gates[root_idx]["right"]` |
| level-1 child internal nodes | the two internal nodes one level below root, NOT what we mean by root.left/right | `gates[root_idx - 2]` (left subtree's root) and `gates[root_idx - 1]` (right subtree's root) |

**Sanity-check requirement**: the analyze script must, as its first action, validate the indexing convention by loading one fit-success seed at d3 baseline (`grid_d3_stage1_expr/`) and confirming `gates[root_idx]["right"] > 0.5` (i.e., bypass-leaning, since d3 canonical has root.right at bypass — established by Ablation 1's calibration). If the d3 sanity check fails, the script must fail loudly. This check protects against any reorder of the gates array, off-by-one in the `root_idx` formula, or other silent indexing errors that would otherwise quietly produce wrong d4 conclusions.

**Analysis (after sanity check passes)**:

For all 800 d4 baseline tuples:
- Extract gate states at the root: `gates[root_idx]["left"]` and `gates[root_idx]["right"]`
- Group by `fit_success ∈ {True, False}`
- For each group, tabulate the joint gate-state distribution at (root.left, root.right) classified into use/bypass cells

**Comparison against d3's pattern is the diagnostic.** At d3:
- Fit-success seeds: root.left = use, **root.right = bypass** (the canonical d3 form has root.right at bypass)
- Failure-mode seeds (most): root.left and root.right both at use, or in transitional states

If d4 fit-success has root.right at *use* (not bypass), H1 is confirmed.

### Step 3: identify dominant stuck gate at d4 failure modes

For the 622 d4 no-fit tuples:
- For each, identify which gates are at "wrong" state vs the modal canonical form (from Step 1)
- Tabulate: per-gate, the fraction of failure-mode seeds whose gate state differs from canonical
- The gate with the highest fraction is the candidate "dominant stuck gate" at d4

If a single gate dominates (≥50% of failure-mode seeds have that gate at the wrong state), H2 is supported and that gate is the d4 analog of root.right at d3. If no gate dominates (heterogeneous failure modes), H3 is supported.

### Step 4: characterize what the d3 single-shock did to d4 baseline-fit seeds (post-hoc, may be inconclusive)

For the 23 seeds that *were* fit-success at d4 baseline but became no-fit under iter-7100 override (the seeds that drove the negative result):
- Identify which baseline-fit seeds are missing from the post-override fit-success set
- Inspect their post-override snapped expressions (from the override run, `grid_d4_ablation_force_root_right_1iter_at7100/`)
- Check: do they show root.right = bypass in the post-override state? If yes, the override moved them out of canonical (consistent with H1). If no, the situation is more nuanced.

**Caveat — restore_seed artifact may make Step 4 inconclusive from this data.** The Ablation 7 Run 1 was launched with `--no-history` (per the SPEC's standard config). Combined with the trainer's restore_seed mechanism (each seed's saved final state is its best-snap_mse snapshot, not the literal end-of-training state), the saved expressions may reflect **pre-iter-7100** parameter states for any seed whose best snap_mse was achieved before the override fired. This is the same artifact identified during the d4 smoke test pre-launch.

If Step 4's snapped expressions don't reveal post-override gate states cleanly:
- Step 4 may need a re-run of d4 single-shock with `--save-history` (~12 min) to capture per-iter expressions at iter 7101+ where the override is verifiably applied. **Decision deferred to post-Step-3**: only commit to the re-run if Steps 1–3 don't already answer H1/H2/H3.
- If Steps 1–3 already establish H1 (d4 canonical has root.right = use), Step 4 is a confirmation that's nice-to-have but not essential. The diagnostic does not block on Step 4.

**Steps 1–3 are the load-bearing parts of this diagnostic.** Step 4 is an attempted post-hoc cross-check whose feasibility depends on the data we already have.

## Pre-committed acceptance criteria (per-step)

These are not pass/fail bucketing in the ablation sense — diagnostics characterize, not test. But they pre-commit to what each finding implies for next-action.

### Step 1 outcome → implication

| If… | Then… |
|---|---|
| d4 has a single dominant canonical form (≥80% of fit-success seeds share one symbolic form) | Treat it as "the d4 canonical." Use it as the reference for Step 2's comparison. |
| d4 has 2–4 canonical forms with comparable population shares | "Canonical" is plural at d4. Step 2's gate-state analysis is done per-canonical-form. |
| d4 fit-success population is fragmented across many forms (>5 forms, no dominant) | d4's optimization landscape has no single "right answer." Mechanism-class transfer from d3 is unlikely under any intervention. Different research direction needed. |

### Step 2 outcome → implication

| If d4 modal canonical has… | Then H1 is… |
|---|---|
| root.right = bypass (same as d3 canonical) | **NOT** confirmed. The d4 single-shock should have helped, not hurt. Investigate why it didn't. |
| root.right = use (opposite of d3 canonical) | **CONFIRMED**. The d3 intervention destroys d4-canonical-bound seeds. Original Runs 2–4 of Ablation 7 are formally abandoned. |
| root.right in a transitional or ambiguous state across canonical forms | Mixed. Step 3's failure-mode analysis becomes more important. |

### Step 3 outcome → implication

| Dominant-gate analysis | Implication |
|---|---|
| Single gate present at "wrong" state in ≥50% of failure-mode seeds | That gate is the d4 analog of root.right's role at d3. **New ablation candidate**: force-bypass (or force-use) that gate at iter 7100, see if the d3 mechanism class transfers when targeted at the right gate. |
| Two or three gates each present at "wrong" state in 25–50% of failure-mode seeds | Multi-gate intervention required at d4. Single-gate forcing won't work. |
| No gate dominates (no gate above 30% of failure-mode seeds) | H3 confirmed: d4 failure modes are heterogeneous. The single-gate-forcing intervention class doesn't have a d4 analog. Mechanism class transfers as a research direction; specific interventions need depth-specific tuning. |

### Step 4 outcome → implication

| Post-override state of the 23 lost seeds | Implication |
|---|---|
| All 23 show root.right = bypass post-override | Confirms H1 mechanism: the override moved them out of canonical. Direct causal link between intervention and harm. |
| Some show root.right at bypass, others don't | Mixed. Either restore_seed handling differs across seeds, or the override interacts with other gradients in ways that depend on per-seed state. |
| None show root.right at bypass post-override | Surprising — would suggest the harm comes from something other than the direct gate-flip. Investigate. |

## What this diagnostic cannot answer

- **Why the d3 mechanism formed in the first place.** The d3 finding (root.right = bypass at canonical) is empirical; this diagnostic doesn't characterize *why* d3's optimization landscape has that structure or what about depth-3 trees makes root.right the dominant stuck gate.
- **What the right d4 intervention looks like (if any exists).** Step 3 may identify a candidate stuck gate at d4, but a confirming ablation (forcing that gate at d4) is a separate experiment.
- **Whether the d3 result is depth-3-specific or `eml_depth3`-target-specific.** A different d3-shaped target could exhibit different gate dynamics. Out of scope.

## Pre-launch verification

None required. The diagnostic uses existing on-disk metrics; no new training runs. The analysis script will be authored as part of execution and committed alongside DIAGNOSTIC.md. The d4 baseline metrics file path is fixed at `bench_reports/grid_d4_stage1_perseed/` (existing campaign artifact).

## Files for this diagnostic (post-execution)

- `analyze.py` — reads `grid_d4_stage1_perseed/` (and optionally `grid_d4_ablation_force_root_right_1iter_at7100/` for Step 4), produces tables for each step
- `DIAGNOSTIC.md` — written after analysis completes, mirrors the existing diagnostic-doc convention
- `RUNS.md` — pointer to the input data dir (no new run produced)

---

## Methodology refinement (added 2026-05-06, post-launch)

This section is **appended** after pre-launch and does not edit the
pre-committed sections above.

**Discovered constraint**: the d4 baseline (`grid_d4_stage1_perseed/`)
metrics JSON was saved 2026-04-28 with an earlier trainer revision that
did not yet emit per-seed `expression` fields. All 800 d4 baseline runs
lack the `expression` key; the SPEC's premise of "use existing baseline
data, no new training runs needed" was correct *in spirit* but assumed
the JSON-side artifact. The artifact does not exist in that file.

**Refinement**: gate-state extraction uses the per-seed `.pt`
state-dict files in the same run directory rather than the JSON
`expression` field. Each `.pt` contains the `leaf_logits` and
`blend_logits` tensors for that seed's continuous tree at end-of-training
(the same artifact the trainer's `extract_expression_batched` reads to
produce the JSON `expression` field on newer runs).

The reconstructed `expression` dict applies the trainer's snap rule
(verified against `extract_expression_batched`, lines 596–650 of the
trainer):

- `leaf_p = softmax(leaf_logits, dim=1)`; leaf is "confident" if max
  prob ≥ 0.99, else uncertain (record raw probs)
- `gate_p = sigmoid(blend_logits)`; gate side is "confident" if its
  sigmoid output ≤ 0.01 or ≥ 0.99
- For confident gates: discrete state = `int(side > 0.5)`
- For uncertain gates: raw probability recorded; downstream snap applies
  0.5 threshold

This is functionally equivalent to the original methodology:
the `.pt` files are the actual artifacts that produced the recorded
fit-success metrics. No retraining is required; no result is
reconstructed from a less-faithful source.

**Schema check**: a sanity step at d3 baseline (where both JSON
`expression` and `.pt` are available) confirms the `.pt` reconstruction
matches the JSON `expression` field. If the d3 cross-check fails, the
diagnostic aborts.
