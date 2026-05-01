# Documentation index

Numerically ordered analytical documents for the EML symbolic regression
research campaign.

## Documents

| # | Title | What it covers |
|---|---|---|
| 00 | [Overview](00_overview.md) | Campaign overview, GPU readiness, infrastructure patches |
| 01 | [Baseline](01_baseline.md) | Per-depth fit-success rates, validation methodology, the five gates the v17 trainer passed |
| 02 | [Pre-grid](02_pre_grid.md) | Pre-campaign performance characterization (CPU baseline, saturation sweep, termination analysis) |
| 03 | [v17 status](03_v17_status.md) | v17 batched-trainer parity status against v16_final |
| 04 | [Repo issues](04_repo_issues.md) | Tracked issues / TODOs about the v17 trainer and supporting code |
| 05 | [Failure modes](05_failure_modes.md) | d3 failure-mode analysis — constant-collapse, single-variable, wrong-shape, near-miss; mechanism findings from Ablations 1, 4, 5 |
| 07 | [Findings](07_findings.md) | (stub) Consolidated campaign findings — to be authored |

`06` is reserved for a future combined ablation log if the
[concat tool](../tools/concat_experiments.py) output is ever
checked in. By default the per-experiment files in
[experiments/](../experiments/) are the source of truth.

## What's new

The most recent significant finding is **Ablation 6's temporal-readiness
mapping**: a single 1-iter `--force-root-right-bypass` shock at iter
7100 captures 86% of the 1000-iter override window's gain at
essentially zero added compute. See
[experiments/ablation_06_temporal_readiness_probe/OUTCOME.md](../experiments/ablation_06_temporal_readiness_probe/OUTCOME.md)
for the full data and
[05_failure_modes.md](05_failure_modes.md)'s temporal-readiness
section for the integrated narrative.
