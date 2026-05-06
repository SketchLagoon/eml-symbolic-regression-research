# Ablation 7 — deferred runs (Runs 2–4)

After Run 1 (d4 single-shock) returned a NEGATIVE result, Runs 2–4 are
deferred pending findings from
[diagnostic_03_d4_canonical_form](../diagnostic_03_d4_canonical_form/SPEC.md).
This file records what each deferred run specified and the condition
under which it would resume.

## What each run originally specified

### Run 2: d4 1000-iter window

**Original framing**: comparison against Run 1's single-shock result. The
window/single-shot ratio was meant to characterize d4's temporal-readiness
distribution shape, with three pre-committed buckets (front-loaded, moderately
broader, substantively different).

**Why deferred**: Run 1's single-shock at d4 was −23 seeds. The "ratio against
single-shot" framing is degenerate when the single-shot itself is harmful —
running the window would just measure how much *more* harmful the wrong-gate
intervention becomes when applied for 1000 iters instead of 1. Possible but
low information value; not what the SPEC was designed to characterize.

**CLI**: `--target-fn eml_depth4 --depth 4 --init-strategy all --seed0 137 --n-seeds 200 --batch-seeds 1024 --device cuda --skip-plot --no-history --force-root-right-bypass-from-iter 7000 --save-prefix ../bench_reports/grid_d4_ablation_force_root_right_v1`

### Run 3: d5 single-shock at iter 7100

**Original framing**: test transfer at near-zero baseline (d5 = 3/800).
Acceptance criteria scaled for small absolute counts (transfer confirmed at
≥5 new seeds; marginal at 1–4; null at 0; negative if new failure modes).

**Why deferred**: without diagnostic clarity on why d4 transfer failed,
running the same wrong-gate intervention at d5 has low expected information
value. The d3 mechanism's premise (root.right is the dominant stuck gate)
is now suspect at depths > 3; running it at d5 would test "does this
specific gate-forcing intervention also fail at d5" — narrower than the
original "does the mechanism class transfer."

**CLI**: as Run 1 but with `--target-fn eml_depth5 --depth 5` and
`--save-prefix ../bench_reports/grid_d5_ablation_force_root_right_1iter_at7100`.

### Run 4: d6 single-shock at iter 7100

**Original framing**: asymmetric upside test. d6 baseline is 0/800 — any
non-zero result would categorically reframe the campaign's contribution.

**Why deferred**: same reasoning as Run 3, plus the asymmetric-upside
argument is weaker after Run 1's negative result. The d4 result suggests
the d3 mechanism doesn't generalize cleanly; the prior probability that
this specific wrong-gate intervention nonetheless produces non-zero
fit-success at d6 is now low. Not zero — d6's landscape could still
have a happy accident — but the asymmetric-upside framing relied on a
stronger prior.

**CLI**: as Run 1 but with `--target-fn eml_depth6 --depth 6` and
`--save-prefix ../bench_reports/grid_d6_ablation_force_root_right_1iter_at7100`.

## Resume conditions

These are **conditional-on-something-not-yet-known**, not
"deferred-likely-to-resume." The diagnostic's outcome determines what
happens next:

| Diagnostic finding | What happens to Runs 2–4 |
|---|---|
| **d4 canonical has root.right active**, and a different gate (e.g., root.left) is the d4-analog stuck gate | Runs 2–4 do **not** resume as specified. New ablation re-targeting the identified gate becomes the natural next experiment. Original Runs 2–4 are abandoned; this directory's documentation closes the question. |
| **d4 canonical has root.right active**, but no single gate is the dominant stuck gate (failure modes are heterogeneous) | Runs 2–4 do **not** resume. The single-gate-forcing intervention class doesn't have a d4 analog. Different mechanism class is required. |
| **d4 canonical surprisingly has root.right bypassed** (canonical *uses* the same gate state d3 does), but failure modes are still hurt by forcing it | Runs 2–4 might resume at adjusted iter or with a different timing; the diagnostic would need to surface what timing or threshold actually maps the d3 mechanism to d4. Low prior on this outcome. |
| **Diagnostic surfaces an unexpected pattern** | Discuss before deciding. May open a new ablation direction unrelated to the original Runs 2–4. |

(Run 1 artifact disposition is recorded in [OUTCOME.md](OUTCOME.md), not here — DEFERRED.md is scoped to Runs 2–4 only.)
