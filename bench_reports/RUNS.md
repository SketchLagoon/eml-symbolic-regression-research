# Run output manifest

One entry per run output directory at `bench_reports/`. Run directories
are gitignored (regeneratable), and their schemas vary by epoch. Where
fields are unknown they are marked `?` rather than invented.

## Campaign baseline runs

| Directory | Date | Description | Headline metric |
|---|---|---|---|
| `grid_d2_stage1_perseed/` | 2026-04-28 | d2 baseline (PerSeedAdam apparatus, 800 seeds × 4 strategies) | per-depth fit-success (see [docs/01_baseline.md](docs/01_baseline.md)) |
| `grid_d3_stage1_perseed/` | 2026-04-28 | d3 baseline | 122/800 fit-success (15.25%) |
| `grid_d3_stage1_expr/` | 2026-04-29 | d3 baseline rerun with per-seed expression export enabled | 122/800 fit-success — used as canonical d3 baseline for downstream ablations |
| `grid_d3_trajectory/` | 2026-04-30 | d3 baseline rerun with `--save-history` | 122/800 fit-success — feeds Ablation 3 and Diagnostic 1 |
| `grid_d4_stage1_perseed/` | 2026-04-28 | d4 baseline | per-depth fit-success |
| `grid_d4_stage1_perseed_run2/` | 2026-04-28 | d4 baseline reproducibility run-2 (bit-identical to run-1) | confirms zero non-deterministic op behavior (Gate 5) |
| `grid_d5_stage1_perseed/` | 2026-04-28 | d5 baseline | per-depth fit-success |
| `grid_d6_stage1_perseed/` | 2026-04-28 | d6 baseline | per-depth fit-success |

## Ablation runs

| Directory | Date | Description | Headline metric | Experiment dir |
|---|---|---|---|---|
| `grid_d3_ablation_active_bypass_v1/` | 2026-04-29 | Ablation 1 — `lam_active_bypass = 5.0` | 5/800 fit-success (NEGATIVE per criteria; cc-to-0 basin eliminated) | [experiments/ablation_01_active_bypass_lam5/](experiments/ablation_01_active_bypass_lam5/) |
| `grid_d3_ablation_active_bypass_v2_lam1/` | 2026-04-30 | Ablation 2 — `lam_active_bypass = 1.0` | 19/800 fit-success | [experiments/ablation_02_active_bypass_lam1/](experiments/ablation_02_active_bypass_lam1/) |
| `grid_d3_ablation_force_root_right_v1/` | 2026-04-30 | Ablation 4 — `--force-root-right-bypass-from-iter 7000` (1000-iter window) | **261/800 fit-success (32.62%)** — STRONG POSITIVE | [experiments/ablation_04_force_root_right_1000iter/](experiments/ablation_04_force_root_right_1000iter/) |
| `grid_d3_ablation_force_root_right_300iter/` | 2026-04-30 | Ablation 5a — 300-iter window (7500–7800) | 195/800 fit-success | [experiments/ablation_05_window_duration/](experiments/ablation_05_window_duration/) |
| `grid_d3_ablation_force_root_right_1iter/` | 2026-04-30 | Ablation 5b — 1-iter window (7500–7501) | 195/800 fit-success (identical seed-set to 5a) | [experiments/ablation_05_window_duration/](experiments/ablation_05_window_duration/) |
| `grid_d3_ablation_force_root_right_1iter_at7100/` | 2026-04-30 | Ablation 6 probe at iter 7100 | **241/800 fit-success — 86% of 1000-iter gain** | [experiments/ablation_06_temporal_readiness_probe/](experiments/ablation_06_temporal_readiness_probe/) |
| `grid_d3_ablation_force_root_right_1iter_at7300/` | 2026-04-30 | Ablation 6 probe at iter 7300 | 214/800 fit-success | [experiments/ablation_06_temporal_readiness_probe/](experiments/ablation_06_temporal_readiness_probe/) |
| `grid_d3_ablation_force_root_right_1iter_at7700/` | 2026-04-30 | Ablation 6 probe at iter 7700 | 170/800 fit-success | [experiments/ablation_06_temporal_readiness_probe/](experiments/ablation_06_temporal_readiness_probe/) |

CLI commands and per-experiment context: see each experiment's `SPEC.md`
and `OUTCOME.md`.

## Bit-exact regression runs

Each tests that a new code path with the new feature flag at its
default (off) value reproduces the d3 baseline metrics bit-exactly.
All five passed against `grid_d3_stage1_expr/`.

| Directory | Date | Validates feature flag |
|---|---|---|
| `grid_d3_regression_v1/` | 2026-04-29 | `lam_anti_bypass` (uniform-mean variant — rejected pre-launch) |
| `grid_d3_regression_v2/` | 2026-04-29 | `lam_active_bypass` (active-path variant — Ablation 1) |
| `grid_d3_regression_v3/` | 2026-04-30 | `--save-history` |
| `grid_d3_regression_v4/` | 2026-04-30 | `--force-root-right-bypass-from-iter` (Ablation 4 prerequisite) |
| `grid_d3_regression_v5/` | 2026-04-30 | `--force-root-right-bypass-until-iter` (Ablation 5 prerequisite) |

Verification script: [tools/verify_regression_bit_exact.py](tools/verify_regression_bit_exact.py).

## Pre-campaign infrastructure runs

| Directory | Date | Description | Notes |
|---|---|---|---|
| `smoke_d2_cuda/` | 2026-04-28 | First end-to-end smoke run on CUDA after the v16 device patch | confirms GPU forward + backward stability |
| `d4_seed1_cuda/` | 2026-04-28 | Single-seed d4 GPU run for the Task 3 timing reference (~128 s/seed projection) | feeds [docs/00_overview.md](docs/00_overview.md) |
| `v16_d3_seed137_cpu/` | 2026-04-28 | v16 standalone d3 seed-137 oracle (CPU) | reference for v17 parity gates |
| `v16_d3_seed137_gpu/` | 2026-04-28 | v16 standalone d3 seed-137 oracle (GPU) | reference for v17 parity gates |
| `v17_cli_smoke/` | 2026-04-28 | v17 CLI smoke run at d2 | early v17 sanity check |
| `v17_cli_d4_smoke/` | 2026-04-28 | v17 CLI smoke run at d4 | early v17 sanity check |
| `v17_d3_S64_perseed/` | 2026-04-28 | v17 d3 single-seed batch S=64 (early validation, pre-PerSeedAdam fix) | superseded by `grid_d3_stage1_perseed/` |
| `v17_d3_seed137_S1/` | 2026-04-28 | v17 d3 single-seed S=1 (pre-fix) | shows the lr_mult bug — see [docs/01_baseline.md](docs/01_baseline.md) Lessons Learned |
| `v17_d3_seed137_S1_lrfix/` | 2026-04-28 | v17 d3 single-seed S=1 (after lr_mult fix) | intermediate validation |
| `v17_d3_seed137_S1_perseed/` | 2026-04-28 | v17 d3 single-seed S=1 (after PerSeedAdam fix) | intermediate validation |
| `v17_d4_S64_perseed/` | 2026-04-28 | v17 d4 batched S=64 with PerSeedAdam | per-strategy d4 calibration (Gate 4) |

## Pre-fix archive

`_archive_buggy_runs/` — pre-fix artifacts kept for reference only;
do not use as baselines. See [docs/01_baseline.md](docs/01_baseline.md)
for the list and the bugs each one caught.

## Pending characterization

Some smoke / archive runs above have epoch-1 metadata schemas (no
`run_metrics.json` or partial fields). The campaign director may
choose to back-fill more detail per run if it becomes useful;
otherwise these entries are intentionally terse and the run dirs
themselves remain the source of truth for full per-run artifacts
(metrics JSON + .pt state dicts + .m exports).
