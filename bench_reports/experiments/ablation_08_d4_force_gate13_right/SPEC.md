# Ablation 8: targeted gate intervention at d4 (`gates[13].right`) — spec

**Status**: pre-launch spec (awaiting review; no trainer code written, no runs triggered)
**Run name** (planned, under `bench_reports/`): `grid_d4_ablation_force_gate13_right_1iter_at7100`
**Target gate**: flat index `13`, side `right`, window `[7100, 7101)` (1-iter shock)
**CLI flag** (new — see Track A in Pre-launch verification): `--force-gate-bypass 13:right:7100:7101`
**Expected compute**: ~12 min on RTX 5090 (matches Ablation 7 Run 1 wall-clock; same shape/schedule/batch geometry).

This SPEC supersedes [HANDOFF.md](HANDOFF.md) as the source of truth for what Ablation 8
is. Once this file is reviewed and approved, HANDOFF.md may be deleted.

## What this experiment establishes (and what it does NOT)

**Establishes**: whether the *mechanism class* behind the d3 single-shock — "force the
single dominant stuck gate to its canonical bypass state for one iter during late
hardening" — transfers to d4 when targeted at d4's actual dominant stuck gate
(`gates[13].right`) rather than d3's (`root.right`).

**Does NOT establish**:
- **Why the gate position translates from `root.right` (d3) to `gates[13].right` (d4).**
  [Diagnostic 3](../diagnostic_03_d4_canonical_form/DIAGNOSTIC.md) gives a *descriptive*
  account (it's set by the `eml_depth_n` target-function structure, not depth parity),
  not a predictive one. This ablation tests the d4 prediction; it does not validate the
  account at d5/d6.
- **Whether iter 7100 is the right timing at d4.** The campaign's iter-timing evidence
  (Ablation 5/6) is d3-specific. 7100 is the *reasonable starting assumption* — the
  schedule is identical at every depth (search 6000 + hardening 2000 = 8000), so the
  hardening-fraction argument predicts the same iter — but this experiment does not probe
  timing. A null/weak result here is confounded by the possibility that the gate is right
  and the iter is wrong.
- **The empirical recovery ceiling.** See the acceptance-criteria caveat below: the
  diagnostic identified 581 no-fit seeds with `gates[13].right` stuck at "use," but did
  NOT characterize how many of those are single-bit-wrong (canonical-compatible except at
  this gate) vs multi-bit-wrong (other compounding mismatches that forcing this one gate
  won't fix). The true ceiling is genuinely unknown.

**The first question is "does forcing the diagnostic-identified gate at d4 recover seeds
at all?"** The timing-generalization and cross-depth questions are natural follow-ups,
deferred below, and moot if this answer is null.

## Hypothesis

[Diagnostic 3](../diagnostic_03_d4_canonical_form/DIAGNOSTIC.md) established three facts
about d4 from the existing `grid_d4_stage1_perseed/` baseline (178 fit-success / 622 no-fit):

1. **d4 has a single canonical form** — `e − log(exp(e − log(exp(x) − log(y))))` — shared
   by 100% of fit-success seeds. It occupies the *opposite* root-gate state from d3
   (root.left bypass / root.right use), which is why Ablation 7's d3-recipe was harmful
   at d4 (Δ = −23).
2. **d4 failures are NOT a root-gate problem** — 78.1% of no-fit seeds already share the
   canonical root pattern. The dominant failure is one level below root.
3. **A single dominant stuck gate at d4: `gates[13].right`** — the level-1 right child of
   root, right input — is at "use" in **93.4% of the 622 no-fit seeds** (≈ **581 seeds**)
   while canonical has it at **bypass**. This is a much sharper concentration than the
   runner-up gates (next is `gates[6].left` at 68.5%).

The d3 single-shock rests on the claim that failure-mode seeds are canonical-compatible
*except* for one stuck gate, and forcing that gate at iter 7100 flips the one wrong bit.
This experiment tests the d4 analog of that claim: **forcing `gates[13].right` to bypass
for one iter at iter 7100 will recover a meaningful fraction of the ~581 d4 no-fit seeds
where this gate is the (only-or-dominant) wrong-state bit.**

If it works, the campaign's generalization claim upgrades from "the d3 mechanism is
d3-specific" to "the mechanism *class* (force-the-dominant-stuck-gate) transfers across
depth, with a depth-specific gate position predictable from the target structure." If it
nulls or harms, the d3 result stays localized to d3.

## Why this gate, and the size of the prize

The 581 candidate seeds (`gates[13].right` at "use") are the d4 analog of the ~580 d3
candidate seeds that Ablation 4/6 targeted at d3. The d3 mechanism recovered 119–139 of
those — a **21–24% _net_ recovery rate that already includes whatever multi-bit-wrong
seeds were in d3's pool** (those seeds simply failed to recover and sit in the denominator,
not the numerator). So if d4's candidate pool has a *similar* single-bit/multi-bit
composition to d3's, applying the same net rate to 581 candidates predicts **+119 to +140**
seeds, and **no further multi-bit discount is warranted** — d3's rate already priced
multi-bit in. Double-discounting (applying d3's net rate *and then* discounting again for
d4 multi-bit) is the error the old "+50 floor" silently encoded.

A discount below that range is justified **only** to the extent d4's pool is *more*
multi-bit-contaminated than d3's. There is a directional, data-grounded reason to think it
is: d4 is a deeper tree with more gates that can be independently wrong, and Diagnostic 3's
runner-up mismatch frequencies (`gates[6].left` at 68.5%, `gates[7].right` at 66.7% across
the no-fit pool) indicate substantial *co-occurring* gate mismatches — many of the 581
likely carry a second or third wrong gate, not just `gates[13].right`. That makes d4's pool
visibly less single-bit-clean than a one-dominant-gate pool. But the *magnitude* of that
contamination is unmeasured — it is exactly what deferred follow-up #2 would quantify — so
any discount is a **stated prior, not a measurement.** The Strong-positive threshold below
encodes one such modest, explicit discount; it does not double-count.

| | seeds | rate |
|---|---:|---:|
| d4 baseline (`grid_d4_stage1_perseed`) | 178/800 | 22.25% |
| Candidate pool (`gates[13].right` stuck at "use", no-fit) | ~581/622 no-fit | 93.4% of no-fit |
| d3 reference recovery rate (Ablation 4/6) | 119–139 of ~580 | 21–24% |

## Run plan

Single run. Trivially serial — no parallelism decision to make.

### Run 1: d4 single-shock at `gates[13].right`

**Run name**: `grid_d4_ablation_force_gate13_right_1iter_at7100`
**Purpose**: primary "does the diagnostic-identified gate recover seeds at d4?" test.
**CLI**:
```
python tree_prototype_torch_v17_batched.py \
  --target-fn eml_depth4 --depth 4 --init-strategy all \
  --seed0 137 --n-seeds 200 --batch-seeds 1024 \
  --device cuda --skip-plot --no-history \
  --force-gate-bypass 13:right:7100:7101 \
  --save-prefix .../grid_d4_ablation_force_gate13_right_1iter_at7100
```

This is identical to Ablation 7 Run 1's config except the intervention flag changes from
`--force-root-right-bypass-from-iter 7100 --force-root-right-bypass-until-iter 7101` to the
new generic `--force-gate-bypass 13:right:7100:7101`. Same target, seeds, batch geometry,
schedule — so the Δ vs baseline isolates the gate-position change.

## Acceptance criteria (pre-committed)

Referenced against the d4 baseline (178/800). **Committed before any trainer code is
written**, per campaign discipline.

**Framing — these bands are not a stochastic noise floor.** Runs are *deterministic*:
bit-exact reproducibility is a campaign invariant (Track B verifies it for this trainer
build), the config has fixed seeds, and the override is deterministic — so re-running this
exact config yields an identical count. There is no run-to-run variance to protect against.
The bands are set against two *real* sources of uncertainty instead:

1. **Inferential SE** — treating the 800 tuples as a sample informing the *underlying*
   recovery rate, the binomial count SE is √(800·0.22·0.78) ≈ **12 seeds at 1 SD**. A Δ
   smaller than this is not distinguishable from a null underlying effect.
2. **Per-strategy directional consistency** — the 800 tuples are 4 init strategies × 200
   seeds. A Δ directionally consistent across ≥3/4 strategies is corroborated beyond its
   aggregate magnitude (the argument Ablation 7's OUTCOME used to confirm its −23 was real
   despite being only ~2 inferential SD in aggregate). Non-null classification in the
   marginal bands *requires* this consistency.

| Bucket | Threshold (Δ vs baseline) | Interpretation |
|---|---|---|
| **Strong positive** | **≥ +90** (≈7.5 SD) | Mechanism class transfers at ~d3 strength. Anchored to the d3 net recovery rate (+119–140 at d3-equivalent pool composition) with one stated directional haircut for d4's heavier multi-bit structure (see below). Upgrades the campaign headline from "d3-specific" to "force-the-dominant-stuck-gate transfers across depth, gate position predictable from target structure." Triggers the d5 gate diagnostic (follow-up #4). |
| **Partial positive** | **+30 to +89** (≈2.5–7.5 SD) | Real transfer, materially attenuated. **This is exactly where a "d4 pool is more multi-bit than d3" outcome lands** — the multi-bit prior explains a *partial* result; it does not lower the Strong bar. Triggers follow-up #2 (single-bit-fraction diagnostic) to decide whether the attenuation is a genuine ceiling or recoverable. |
| **Weak positive** | **+13 to +29** (≈1.1–2.5 SD) | Marginal. Counts as real **only with per-strategy directional consistency (≥3/4 strategies up)**; otherwise reclassify as Null. `gates[13].right` is less cleanly the single wrong bit than the 93.4% concentration suggested. |
| **Null** | **within ±12** (≤1 SD) | Not distinguishable from no underlying effect. **Does NOT falsify the mechanism class** — confounded with timing (the campaign's iter-7100 evidence is d3-specific) and the unmeasured multi-bit fraction. Triggers follow-up #1 (timing probe) as disambiguator. |
| **Negative** | **≤ −13, or a per-strategy-consistent drop** | Forcing the gate is harmful. (Ablation 7's −23 was ~2 aggregate SD but 4/4-strategy-consistent → real; the same consistency rule applies.) Interpretation split by Track C — see below. |

### Strong-positive is anchored to the d3 rate, NOT double-discounted

The earlier draft set Strong-positive at +50 by taking the d3-rate-implied +119–140 and
discounting *again* for the unmeasured multi-bit fraction. **That double-counts:** the d3
net recovery rate (21–24%) already includes d3's multi-bit seeds in its denominator.
Applying that net rate to d4's 581 candidates predicts +119–140 *with no further multi-bit
discount* — unless d4's pool is more contaminated than d3's.

There is a directional, data-grounded reason to think it is (deeper tree; Diagnostic 3's
runner-up frequencies of 68.5% / 66.7% indicate heavy co-occurring mismatches). So
Strong-positive is set at **+90 — roughly 65–75% of the d3-implied lift** — encoding *one*
stated, modest discount for that directional prior, **not** the silent ~2.5× contamination
factor the old +50 implied (+50 was ~40% of the d3-implied range, i.e. an assumption that
d4 is ~2.5× more multi-bit-contaminated — far stronger than the evidence supports). The
magnitude of d4's contamination is unmeasured; **+90 is a committed prior, not a
measurement**, and follow-up #2 is what would convert it to one. The bucket structure is
deliberately arranged so a real-but-contaminated transfer registers as **Partial** rather
than being mislabeled Strong or buried in Null.

> **PI-ratified 2026-06-30: +90.** The committed prior is that d4 is *somewhat* more
> multi-bit-contaminated than d3 (between "d4 ≈ d3" → +120 and "d4 much worse" → ~+50).
> This is the load-bearing pre-commitment; it is now locked and does not change based on
> the result. Follow-up #2 (single-bit-fraction diagnostic) is what would later replace
> this prior with a measurement.

### The single-bit-wrong vs multi-bit-wrong caveat (load-bearing)

[Diagnostic 3 did NOT characterize the single-bit-wrong vs multi-bit-wrong split](../diagnostic_03_d4_canonical_form/DIAGNOSTIC.md)
of the 581 (see its "What this diagnostic does NOT establish," bullet 3). The empirical
ceiling depends entirely on that split. Registered before launch:

- A **null or weak** result is **not** evidence against the mechanism class — equally
  consistent with "gate right, most candidates multi-bit-wrong" and "gate right, timing
  wrong." Neither falsifies "force-the-dominant-gate transfers."
- Only **strong/partial positive** is unambiguous transfer, regardless of the unmeasured
  split.
- A null/weak result routes to follow-up #1 (timing) and #2 (single-bit fraction), **not**
  to abandoning the hypothesis.

### Negative bucket — interpretation split by Track C (which runs *before* Run 1)

Track C (Gate 3) confirms the override saturates `gates[13].right` to bypass at the
intended iters *before* Run 1 launches. So a Negative at Run 1 is read against an
already-passed Track C:

- **Track C passed + Run 1 Negative** → mis-targeting is *excluded*. The result indicates
  forcing this gate disrupts the 178 canonical seeds through an **interaction the
  single-gate model does not predict** — a sharper and more concerning finding than a flag
  bug, because it would falsify part of the mechanism-class hypothesis (the premise that
  the dominant-stuck-gate model is *sufficient*). Investigate the trajectory of the 178
  canonical seeds through the override window.
- **Track C did not cleanly pass** → Run 1 should not have launched (Gate 3 is hard-stop).
  If somehow reached, treat the Negative as a likely flag artifact, not a finding.

**Why a Negative is a red flag at all (grounded, not asserted):** all **178/178** d4
fit-success seeds snap to `gates[13].right` = bypass in their shared canonical form
(Diagnostic 3 Finding 1 — all 178 share the single form
`e − log(exp(e − log(exp(x) − log(y))))`, whose `gates[13].right` is bypass per Finding 3).
The override pushes this gate the *same* direction these seeds already resolve, so it
should be at worst neutral for them, not destructive. (Caveat: the diagnostic characterizes
the *final* snapped state, not the state at iter 7100 — a canonical-destined seed is very
likely but not certainly bypass-committed by 7100. Run 1's per-strategy breakdown shows
directly whether any canonical seeds are lost.)

## Deferred follow-ups (conditional on Run 1)

These are **conditional-on-Run-1**, not included in this experiment, and each becomes its
own experiment dir if it lands:

1. **Timing probe at d4 (disambiguates a null result).** If Run 1 is **null or weak**,
   a multi-point iter probe at `gates[13].right` (e.g. 6800, 7100, 7400, 7700, mirroring
   Ablation 6's d3 probe) separates "wrong gate / right mechanism class is impossible" from
   "right gate, wrong timing." High priority if Run 1 disappoints, because it resolves the
   timing confound the single-shock cannot.
2. **Single-bit-fraction diagnostic (disambiguates a partial result).** If Run 1 is
   **partial positive**, a follow-up analysis (extend `diagnostic_03/analyze.py`) measuring
   how many of the 581 are single-bit-wrong vs multi-bit-wrong establishes whether the
   reduced yield is a ceiling (mostly multi-bit) or a recoverable inefficiency (mostly
   single-bit, timing-limited).
3. **d4 1000-iter window analog.** If Run 1 is **strong/partial positive**, the window
   analog upper-bounds recoverable seeds and characterizes d4's temporal-readiness
   distribution shape (the question Ablation 7 Run 2 was meant to answer before it went
   degenerate). Replace `13:right:7100:7101` with `13:right:7000:99999` (or equivalent
   open-ended window).
4. **d5 gate diagnostic + ablation.** If Run 1 confirms the mechanism class transfers,
   the obvious next depth is d5. Diagnostic 3 already established d5's canonical shares
   d4's root pattern; a d5 analog of `diagnostic_03` would identify d5's dominant stuck
   gate (the level-? analog of `gates[13].right`), and a d5 ablation would target it.
   This is the path toward the "where does the mechanism stop" question that Ablation 7's
   Scenario A anticipated.

## Pre-launch verification (the four tracks)

Per [HANDOFF.md](HANDOFF.md) decisions, Ablation 8 proceeds through four tracks with three
review gates. **Track D (this SPEC) must be approved before any trainer code is written**
(decision 3). The remaining tracks each pause for review before the next (decision 2).

### Track A — trainer flag (after this SPEC is approved)

Add `--force-gate-bypass <flat_idx>:<side>:<from_iter>:<until_iter>` to
`SymbolicRegressionPackage/EML_toolkit/EmL_training/PyTorch_v17_batched/tree_prototype_torch_v17_batched.py`:

- Parse the colon-delimited spec into `(flat_idx: int, side: str, from_iter: int, until_iter: int)`.
- Validate `flat_idx ∈ [0, n_internal)` and `side ∈ {left, right}`; error clearly on
  malformed specs.
- Apply in the per-iter loop using the existing override pattern, mapping `side` to the
  blend-logit input axis (`left → 0`, `right → 1`):
  `with torch.no_grad(): tree.blend_logits[:, flat_idx, side_idx].fill_(args.init_k)`
  for `from_iter ≤ iter < until_iter`.
- **Lands ALONGSIDE the existing `--force-root-right-bypass-*` flags** (decision 1) — do
  not deprecate or remove them; Ablations 4–7 reference them and bit-exact reproducibility
  of those runs must be preserved.
- This is a trainer modification — it breaks the "git-clean since v5" property and mandates
  Track B.

**GATE 1: pause and surface the trainer diff for review before Track B.**

### Track B — bit-exact regression (after Track A)

Fresh d3 trainer run with the new flag at default (unset/None/off); confirm metrics match
the `grid_d3_stage1_expr` baseline **bit-exactly** via `tools/verify_regression_bit_exact.py`.
The new flag's default-off path must be a no-op — proves the feature addition didn't perturb
any existing code path. ~10 min compute.

**GATE 2: pause and surface the regression result before Track C.**

### Track C — smoke test (after Track B)

d4 micro-run: `--target-fn eml_depth4 --depth 4 --n-seeds 4 --save-history --force-gate-bypass 13:right:7100:7101`.
Inspect the saved history and **confirm `gates[13].right` saturates to bypass at the first
post-7100 snapshot.** Use `--save-history` because `restore_seed` restores the best-snap_mse
snapshot — which can pre-date the override — and masks the intervention in the final saved
expression (the lesson from Ablation 7's smoke test). The history snapshots are the only
reliable witness that the override fired on the intended gate.

This track also de-risks the Negative-bucket red flag above: if the smoke test shows the
override hitting a gate *other* than `gates[13].right`, stop — the flag's index/side mapping
is wrong, and a Run-1 negative would be an artifact, not a finding. ~3–4 min compute.

**GATE 3: pause and confirm the gate is correctly targeted before Run 1.**

### Then: Run 1

Launch → analyze (Δ vs baseline, per-strategy breakdown, statistical sanity in the style of
Ablation 7's OUTCOME) → write `OUTCOME.md` with the pre-committed verdict → update
[07_findings.md](../../docs/07_findings.md) with the cross-depth result → classify per the
buckets above → commit + push.

If any of Tracks B or C fail, **stop and surface** rather than proceeding to Run 1.

## What this ablation cannot answer

Even in the strongest possible outcome (strong-positive at d4):

- **Why iter 7100 is the right timing at d4** — not probed here. Deferred follow-up #1.
- **The single-bit-wrong vs multi-bit-wrong split of the 581 candidates** — not measured.
  Deferred follow-up #2. A strong positive bounds it from below; it doesn't measure it.
- **Whether the gate-translation pattern predicts d5/d6 gates** — Diagnostic 3 is
  descriptive, not predictive. d5/d6 each need their own diagnostic (deferred follow-up #4).
- **The 111 (BYPASS, BYPASS) trivial-e-analog seeds at d4** — these have both root inputs
  bypassed (formula collapses to `e`); they are a different failure class from the
  `gates[13].right` candidates and are not addressed by this intervention.

These are follow-up experiments, not blockers for Ablation 8.
