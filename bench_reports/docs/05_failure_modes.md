# Failure-mode analysis

Snapshot of EML campaign failure modes surfaced via the v17 trainer's
per-seed expression export. Findings are cited from specific run
artifacts under `bench_reports/`. Update as new runs land.

This document captures the *shape* of failures — not the rate. Rate
analysis lives in [01_baseline.md](01_baseline.md).

## Why this matters

The dashboard's per-seed metrics (snap_rmse, hardening_iter, NaN restarts)
tell us whether seeds succeed but not *why* they fail. Two seeds with the
same snap_rmse can have radically different failure modes — one may have
collapsed to a constant, another may have found most of the right
structure but composed it wrong. Discriminating these is essential for
prioritizing trainer fixes.

The per-seed `expression` field (added 2026-04-29) lets us snap each
seed's tree to its standard-form symbolic expression and group failure
seeds by canonical equivalence. The categories below emerge from this
grouping.

## Failure-mode taxonomy

| Category | Definition | Mechanistic interpretation |
|---|---|---|
| **Constant collapse** | Expression contains no variables — pure numeric constant | Seed routes computation through degenerate bypass gates so leaves don't contribute. Loss landscape has a strong attractor toward "predict zero" (or the next-cheapest constant). |
| **Single-variable** | Expression depends on only `x` or only `y` | Partial bypass: one variable's contribution is masked. Often a near-constant prediction with one degree of freedom. |
| **Wrong-shape (other)** | Both variables present but composition diverges from target | Seeds that found pieces of the right structure but couldn't compose them correctly — sometimes contain the canonical fit-success expression as a sub-expression. |

Classification is heuristic and intentionally simple. Specific
sub-categorizations worth adding when ablation analysis demands them:

- **Split constant-collapse by which constant.** Distinguishing the
  3-op `e − log(exp(e)) = 0` chain from the trivial `eml(1,1) = e`
  attractor matters because they have different bypass-chain lengths
  and (presumably) different loss-landscape neighborhoods. A
  regularizer that targets one may not affect the other.
- **Split wrong-shape by canonical-substring presence.** The 22 seeds
  (across 10 distinct formulas) whose expression contains the canonical
  fit-success form embedded inside larger broken structure
  (Observation 4) are the most promising near-misses — 56% of all
  wrong-shape failures. Treating them as a distinct sub-category makes
  them addressable by their own ablation hypothesis.
- **Split single-variable by which variable.** d3's target is asymmetric
  in `x` and `y` (`e^y` vs `log(x)`). Whether single-variable failures
  preferentially drop `x` or `y` would expose whether one direction is
  harder for the optimizer to recover.

None of these are blocking on the current run; they're shapes the
classifier could grow into.

## d3 stage1 expression export run

**Source**: `grid_d3_stage1_expr/` (200 seeds × 4 strategies = 800 tuples,
search_iters=6000, hardening_iters=2000, RTX 5090).

**Headline numbers**:

- Fit-success: 122/800 (15.25%)
- No-fit:      678/800 (84.75%)
- Distinct fit-success snapped formulas: **1**
- Distinct no-fit snapped formulas:      **21**

### Fit-success side: one canonical form

All 122 fit-success seeds across all 4 strategies converged to the
**same** snapped expression:

```
exp(e − log(exp(y) − log(x)))
```

Which simplifies algebraically to `e^e / (e^y − log(x))` — exactly the
d3 target function. The optimization landscape funnels every successful
seed into a single attractor; the strategies differ only in *hit-rate*
on that one basin, not in which basin gets found.

### No-fit side: failures are concentrated, not diffuse

Column normalization: **% no-fit** is over n=678 (no-fit seeds);
**% total** is over n=800 (all tuples).

| Count | % no-fit (n=678) | % total (n=800) | Snapped formula | Category |
|---:|---:|---:|---|---|
| 452 | 66.7% | 56.5% | `e − log(exp(e))` = 0 | constant collapse |
| 87  | 12.8% | 10.9% | `e` | constant collapse |
| 65  | 9.6%  | 8.1%  | `e − log(exp(e − log(x)))` | single-variable (x) |
| 29  | 4.3%  | 3.6%  | `e − log(exp(e − log(y)))` | single-variable (y) |
| 15  | 2.2%  | 1.9%  | `e − log(exp(e) − log(exp(x) − log(y)))` | wrong-shape |
| 6   | 0.9%  | 0.8%  | `exp(e − log(exp(y) − log(x))) − log(exp(e − log(y)) − log(exp(x) − log(y)))` | **wrong-shape (contains canonical)** |
| 4   | 0.6%  | 0.5%  | `exp(e − log(exp(y) − log(x))) − log(e − log(exp(x)))` | **wrong-shape (contains canonical)** |
| 4   | 0.6%  | 0.5%  | `exp(e − log(exp(y) − log(x))) − log(exp(e − log(y)))` | **wrong-shape (contains canonical)** |
| 16  | 2.4%  | 2.0%  | (13 other formulas, 1–2 seeds each) | mixed |

**Aggregated by category** (covers all 678 no-fit seeds — the 16 seeds
in the misc tail are classified into the appropriate category, not
left as "other"):

| Category | Seed count | % no-fit (n=678) | % total (n=800) |
|---|---:|---:|---:|
| Constant collapse | 541 | **79.8%** | 67.6% |
| Single-variable   | 98  | 14.5%     | 12.2% |
| Wrong-shape       | 39  | 5.8%      | 4.9%  |
| ↳ of which **contain canonical sub-expression** | 22 | 3.2% | 2.8% |

The canonical-substring sub-row is the most striking: **22 of 39
wrong-shape failures (56%)** contain the exact canonical fit-success
expression embedded inside larger broken structure. Of those, 14 are
concentrated in the 3 bolded near-miss formulas above; the remaining
8 are spread across 7 small classes (2 seeds in one, 1 seed each in
six). See Observation 4 for the mechanistic interpretation.

### Key observations

1. **The dominant failure mode is collapse to EML's cheapest expressions.**
   ~80% of failed seeds actively route the computation through degenerate
   bypass gates so no leaves contribute. The two dominant constants
   aren't arbitrary — they are the *cheapest non-trivial expressions
   reachable in EML's tree space*:
   - `e` (87 seeds): the trivial single-op output `eml(1,1) = exp(1) − log(1) = e`.
     One EML application, both inputs bypassed. The shortest non-leaf
     expression EML can produce.
   - `e − log(exp(e)) = 0` (452 seeds): a 3-op bypass chain that
     algebraically simplifies to zero. Active path runs through three
     EML nodes whose inputs are `(1, eml-output)`, `(eml-output, 1)`, and
     `(1, 1)` — every leaf is dead.

   These aren't "predict zero" or "predict any constant" basins. They are
   specifically the constants reachable via maximum-bypass configurations.
   The optimizer falls into them when it can't find non-degenerate
   solutions, because they minimize the data loss as well as any
   leaf-decoupled prediction can while remaining structurally simple.

2. **Single-variable failures preserve the d3 functional skeleton**
   `e − log(exp(e − log(·)))` **but feed in only one of the two inputs.**
   These are partial single-variable approximations that fit the loss
   only as a 1D-projection of the target — better than collapse but
   still missing half the structure.

3. **Only ~7% of failures show wrong-shape composition.** Seeds with
   both `x` and `y` present but in arrangements that break the formula.
   Notable that this category is so small relative to constant-collapse —
   the optimizer rarely produces "interesting wrong answers" in the
   middle ground between trivial and correct.

4. **A near-miss subset exists, is mechanistically distinct, and is
   surprisingly large.** Ten of the 21 failure formulas (**22 seeds
   total, 3.2% of all failures, 2.8% of total tuples**) contain the
   *exact* canonical fit-success expression
   `exp(e − log(exp(y) − log(x)))` embedded inside larger broken
   expressions. Even more striking: **22 of 39 wrong-shape failures
   (56%) are near-misses of this form** — over half of the wrong-shape
   category isn't random wrong-shape, it's "found the right symbolic
   sub-structure but composed it wrong."

   **Trajectory analysis (Ablation 3 follow-up, 2026-04-30)**: per-iter
   expression history shows that **0 of these 22 seeds ever had
   canonical as their full snapped form during training**. They
   travelled directly from init to their final near-miss state without
   ever traversing canonical. The "near-miss" is a *static configuration*
   — found-the-right-sub-expression-but-committed-to-a-different-output
   — not a *trajectory artifact* of overshoot.

   For example, seed 161 (random_hot) ended at
   `exp(e − log(exp(y) − log(x))) − log(e − log(exp(x) − log(y)))`. The
   left subtree IS canonical's outer expression. To collapse to
   canonical, the root's right gate would need to snap to bypass
   (replacing the right subtree with `1`). Across all 40 eval points
   in 8000 iters of training, that gate stayed in "use" state. This
   pattern holds across all 22 near-miss seeds.

   **Mechanism**: the optimizer commits to a topologically distinct
   shape that happens to share a sub-expression with canonical.
   Strategy distribution of the 22: 19 random_hot, 2 xy_biased,
   1 biased — the random_hot init geometry preferentially finds the
   canonical sub-expression even when the full canonical isn't reached.

   **Originally hypothesized fix — *mechanism* falsified, *intervention*
   not ruled out**: a complexity penalty was proposed on the assumption
   that the optimizer over-shoots canonical during training and then
   layers extra structure on top. The trajectory data falsifies that
   *mechanism* — there is no over-shooting. But the static property at
   the endpoint (canonical-as-subtree-with-extra-structure) is still
   true. A complexity penalty *might* still help by making the simpler
   canonical form a lower-loss endpoint than the over-elaborated near-
   miss — for a different theoretical reason (tilting the loss
   landscape's static topography rather than preventing trajectory
   over-shoot). Whether that works is untested. The intervention's
   ranking is now neutral, not deprioritized.

   The alternative interventions worth testing more directly are:
   (a) schedules that force the root's right gate toward bypass during
   late hardening, since the trajectory data shows that gate is the
   specific bit that needs to flip for these 22 seeds; (b) within-
   strategy diagnostic of what distinguishes the fit-success seeds
   from no-fit seeds in each init strategy, since each strategy
   reaches canonical at baseline but at very different rates.

   This is mechanistically distinct from both constant-collapse (where
   the optimizer settles in a wholly degenerate basin) and the original
   over-shoot hypothesis. See [Ablation 3](../experiments/ablation_03_trajectory_inspection/OUTCOME.md)
   for the trajectory data.

5. **Bimodality of snap_rmse is topology-driven, not numerical.** The
   bimodal snap_rmse distribution (clustered at ~1e-15 vs ~1e0) reflects
   distinct topological basins, not numerical precision quirks. Either
   you find the canonical attractor or you fall into one of a small set
   of degenerate ones — the loss landscape doesn't have a continuous
   gradient between failure and success at the snapped form.

### What this rules out

These findings are partly informative because of which hypotheses they
are inconsistent with:

- **Not a numerical-precision problem.** If d3's failure rate were
  driven by precision loss or near-convergence-but-not-quite, we would
  expect failures to cluster *near* the canonical form with slightly
  perturbed leaf values or gate states. Instead, ~80% of failures are
  structurally distant (constant collapses) and only ~3% of failures
  contain the canonical form at all (and even those embed it inside
  larger broken expressions, not as small perturbations). Failure is
  categorical, not graduated.

- **Not a diffuse-local-minima problem.** With 678 failed seeds across
  4 init strategies and 200 distinct seed values, we might expect
  failures to scatter across hundreds of distinct local minima. Instead
  we see only 21 distinct snapped formulas, and the top two cover 79%
  of all failures. The loss surface has a *small number of strong
  attractors*, not a flat field with diffuse traps.

- **Not strategy-specific.** Constant-collapse appears across all four
  init strategies (biased / uniform / xy_biased / random_hot). The
  failure mode is a property of the loss landscape, not of any
  particular initialization geometry. Strategies differ in *which
  fraction* of seeds escape these basins, not in *which basins exist*.

- **Not driven by NaN-restart pathology.** Only 3 of 800 tuples in this
  run had any NaN events (`nan_total_events > 0`); the remaining 675
  no-fit seeds reached their failure shapes through clean training with
  zero numerical-instability events. The 3 NaN-affected seeds are all
  in the no-fit set, but they are ~0.4% of all failures — the dominant
  failure modes (constant-collapse and single-variable, **94.2% of
  failures combined**) are reached through normal optimization, not
  through optimizer-instability artifacts. Failure is a property of
  *where the optimizer settles*, not of *whether it could run cleanly*.

### Implications for trainer development

These observations suggest follow-up experiments worth scoping:

- **Penalize all-bypass configurations.** If 67% of total seeds collapse
  to a constant via bypass gates, an additional regularization term
  against degenerate (all-bypass) gate states might shrink that basin.
- **Initialization sensitivity.** ~80% of failures share a small number
  of degenerate basins; understanding which init regions feed into them
  could inform strategy design beyond the current 4 (biased / uniform /
  xy_biased / random_hot).
- **Trajectory inspection of the 22 near-miss seeds.** Observation 4
  proposes a *loss-function* fix (complexity-aware regularization) for
  the wrong-shape-containing-canonical subset. A complementary angle
  is *trajectory inspection*: log per-iter snapped expressions for
  these 22 seeds and identify the iter at which the canonical form is
  first reached vs the iter at which the broken composition is added.
  If the canonical form is reached *during* training and then
  abandoned, that's evidence the loss is actively steering away from
  it — which the Observation-4 regularizer should fix. If the canonical
  form is only reached *briefly* under a specific tau schedule, the
  problem is in the schedule, not the loss. The two ablation angles
  (loss-function modification vs schedule modification) test
  different hypotheses.

## Pending: cross-depth comparison

This analysis covers d3 only. Once d2/d4/d5/d6 baselines are re-run with
the expression-export-enabled trainer, the same classification should be
applied across depths to surface depth-specific failure-mode patterns:

- Does the constant-collapse share rise or fall with depth?
- At deeper trees, does the wrong-shape category open up to more
  near-miss configurations (since there's more topological room for
  partial structure)?
- Are some single-variable failure modes specific to certain target
  functions?

Tracked as a follow-up; not blocking on this run.

## Mechanism finding from Ablation 1

(Added 2026-04-29 after `grid_d3_ablation_active_bypass_v1` completed.
Full ablation details in [Ablation 1 outcome](../experiments/ablation_01_active_bypass_lam5/OUTCOME.md).)

**Active-path bypass count is a structurally-meaningful failure-mode
discriminator at d3.** Penalizing it with `lam_active_bypass = 5.0`
eliminated the cc-to-0 basin completely (452 → 0 seeds, the dominant
67% of failures). This is the first empirical validation that EML
failure modes are *mechanistically addressable* via structural
penalties — not a property of the paper or any prior literature on
this trainer.

**The active-path-bypass metric is defined as** the per-seed sum, over
all internal gates × 2 sides, of (`active_prob × gate_prob`), where
`active_prob` is the soft probability that the gate's output reaches
the root given all ancestors' bypass states. This weighting eliminates
the dilution that ceilings any uniform-mean-over-all-gates metric at
2/14 contrast, and yields a 0.73 contrast (122× larger) between the
canonical fit-success and cc-to-0 populations.

**Successful intervention design pending.** At lam=5.0 the penalty
eliminated cc-to-0 but cascaded seeds into single-variable basins
(98 → 714) rather than canonical, and fit-success collapsed
(122 → 5). Subsequent ablations explore whether the cascade is
magnitude-dependent (gentler penalty preserves canonical) or
structural (cascade persists at any magnitude — different intervention
needed).

**Implication for future analyses:** when categorizing failure modes
by mechanism, "active-path bypass count" is now a validated
discriminator and can be used as a feature in subsequent diagnostic
work without re-establishing it.

## Update from Ablations 4 and 5 (2026-04-30): the d3 fit-rate is temporal-readiness-distribution-dependent

A targeted schedule intervention — forcing the root's right gate to
bypass at iter 7500 (single-step) or in a window starting at iter 7000
(multi-step) — **doubled the d3 fit-success rate from 15.25% to
32.62%** without losing any baseline fit-success seeds and without
introducing optimizer-instability artifacts. The result was verified
across four checks: identical fit-success values to baseline canonical
(snap_rmse 4.78e-16), all 261 fit-success seeds snap to the canonical
formula `exp(e − log(exp(y) − log(x)))`, all 139 new fit-success seeds
are override-affected (none are pre-override-snapshot artifacts), and
direct counts match the metrics file's `n_fit_success`. Full details
in [Ablation 4 outcome](../experiments/ablation_04_force_root_right_1000iter/OUTCOME.md) and [Ablation 5 outcome](../experiments/ablation_05_window_duration/OUTCOME.md).

Ablation 5's narrow-window experiments distinguished three competing
mechanistic interpretations:
- A single 1-iter forced gate at iter 7500 recovers 73 seeds (53% of
  the 1000-iter window's gain).
- Extending that to 300 iters of forced gate at the same start point
  recovers the **same** 73 seeds — adds zero.
- The 1000-iter window from iter 7000 catches 139 seeds, with the 73
  from iter-7500 shocks as a strict subset.

This rules out both "any commitment-shock helps equally" and
"prolonged co-adaptation matters" framings. **The data supports a
narrower mechanism: each seed has a specific iter at which its
parameter state is canonical-compatible except for root.right; a
single forced gate at THAT moment is sufficient to recover it.
Different seeds are "ready" at different iters.** The 1000-iter window
catches more seeds because it spans a larger range of readiness times.

This finding has three consequences for how the failure-mode framework
in this document should be read going forward:

### 1. The "near-miss" category was too narrowly defined

The original Observation 4 identified 22 seeds whose final snapped
formula contained the canonical fit-success expression as a substring.
Ablation 4 confirmed those 22 seeds *and 117 additional seeds* were
configuration-near-canonical at some iter during training — only one
gate state away from canonical-compatible. The 117 additional seeds
didn't show as near-miss by formula substring matching because their
final root.left side had also drifted into a non-canonical
configuration the snapped formula reflects.

**A more accurate definition: a seed is "near-miss" if its parameter
state at some iter during training is one bit-flip away from
canonical-compatible**, not if its final formula contains canonical's
substring. The substring-matching definition undercounted by a factor
of ~6 and missed the temporal dimension entirely.

### 2. The 15.25% baseline fit-rate underrepresents canonical-compatible-tree potential

Before Ablation 4 it was natural to interpret the baseline rate as a
property of the EML loss landscape — "d3 is a hard target, the
optimizer finds canonical 15% of the time." Ablations 4–5 sharpen
this:

- The rate isn't a fixed property of the loss landscape. With a
  one-iter forced-gate intervention, an additional ~9% of seeds
  recover canonical (122 → 195 fit-success).
- With a 1000-iter window starting earlier, an additional ~17% of
  seeds recover (122 → 261).
- The intervention doesn't *unlock* new basins. It *commits* seeds
  to canonical's basin at moments when their other parameters are
  already configured for canonical except for one gate.
- A subset of seeds reaches this canonical-compatible-except-for-one-
  gate state at some iter in [7000, 8000]; for those seeds, a single
  shock at the right iter is sufficient. The 73 seeds caught at
  iter 7500 exactly are bit-identical between the 1-iter and 300-iter
  runs (literal seed-set identity, not count coincidence). 66 more
  seeds become canonical-compatible somewhere in [7000, 7500) and
  are caught only by the 1000-iter window.
- The 539 trivial-e seeds in Ablation 4 appear NOT to enter such a
  state during [7000, 8000] — they're in a genuinely incompatible
  parameter regime that the late-hardening intervention can't reach.
  Whether they would respond to earlier interventions (e.g. a shock
  during search phase, before iter 6000) is an open question.

So the baseline rate reflects **how often the trainer's natural
trajectory commits gates correctly at the moments when other
parameters are canonical-compatible**, not how often canonical is
reachable in principle. The latter is much higher than 15.25%.

This doesn't apply universally. The trivial-e basin (538 of 539
no-fit seeds in Ablation 4) is still a genuine local minimum that
some seeds enter regardless of the schedule. But the specific
67% of failures previously classified as cc-to-0, and the bulk of
single-variable / wrong-shape failures, were schedule-recoverable
in the temporal-readiness-distribution sense.

### 3. The init-strategy interpretation was overstated

Before Ablation 4, only random_hot survived any active-path-bypass
penalty into fit-success. This was interpreted as evidence of
init-strategy dominance. Ablation 4 shows uniform (the most damaged
by the penalty interventions) had the *largest* relative improvement
(+233%) under the schedule intervention. All four strategies more
than doubled. The differential between strategies at baseline reflects
which strategy's natural trajectory commits gates correctly at
canonical-compatible moments, not which strategy can ever produce
canonical-compatible states.

## Observation 5 (added 2026-04-30): canonical-readiness is temporally heterogeneous

A specific 73-seed subset of the 678 baseline no-fit seeds reaches
a canonical-compatible-except-for-root.right configuration at iter
7500 of training. A single 1-iter forced gate at iter 7500 recovers
all 73 to canonical fit-success — and a 300-iter forced window
beginning at iter 7500 recovers exactly the same 73 seeds (literal
seed-set identity, not count coincidence). A 1000-iter window
starting at iter 7000 catches an additional 66 seeds whose
canonical-compatible moment falls in [7000, 7500); these are not
catchable at iter 7500.

The remaining 539 baseline no-fit seeds were not recovered by any
forced-gate intervention in the [7000, 8000] window. They appear to
be in a parameter regime that the late-hardening intervention can't
reach — Ablation 4's intervention pushes most of them to trivial-e
(`eml(1, 1) = e` at root) rather than canonical, suggesting their
root.left side is also bypass-committed in a way that doesn't
co-adapt during the override window.

This implies a temporal distribution of canonical-readiness across
the recoverable subset. A swept-start single-iter ablation
(e.g. 1-iter overrides at strategically spaced iters) could map this
distribution and inform whether multi-shock strategies might match or
exceed the 1000-iter window at lower compute cost. The 3-point probe
(7100, 7300, 7700) discussed in [Ablation 6 outcome](../experiments/ablation_06_temporal_readiness_probe/OUTCOME.md)
is the cheap first step toward that question.
