# bench_reports

Artifacts of an active research campaign on the Odrzywołek EML
symbolic regression package — failure-mode analysis, optimization
landscape characterization, and schedule interventions at
training depths 2 through 6.

## Where to start reading

- **[docs/INDEX.md](docs/INDEX.md)** — table of contents for the analytical
  documents. Start here.
- **[experiments/](experiments/)** — per-experiment subdirectories,
  each with pre-launch SPEC, post-launch OUTCOME, the analysis
  script, and a per-experiment run manifest.
- **[RUNS.md](RUNS.md)** — full reproducibility manifest covering
  every run output directory at the top level.

## Subdirectory layout

| Path | Contents |
|---|---|
| `docs/` | Analytical narratives — campaign overview, baseline characterization, failure-mode analysis, repo issues. Numerically prefixed (`00_…` through `07_…`) for ordering. |
| `tools/` | Verification and validation scripts that operate on the docs and on metrics files. Re-runnable from the project root. |
| `experiments/` | Per-experiment subdirectories. Each contains `SPEC.md` (pre-launch), `OUTCOME.md` (post-launch), `analyze.py`, and `RUNS.md` (per-experiment run pointers). Diagnostics use a single `DIAGNOSTIC.md`. The pre-launch calibration uses `CALIBRATION.md`. |
| `infrastructure/` | Pre-campaign benchmarks and validation gates — CUDA readiness, complex128 microbench, parity gates, saturation/termination sweeps. |
| `grid_*/` | Run output directories (gitignored, regeneratable). The dashboard discovers runs by reading these. Do not move them. |
| `_archive_buggy_runs/` | Pre-fix artifacts kept for reference. |

## Reconstructing the master ablation log

The pre-refactor `ABLATION_LOG.md` was split into per-experiment
`SPEC.md` + `OUTCOME.md` files. To regenerate a single combined
document from the current state of `experiments/`:

```
python tools/concat_experiments.py --output ABLATION_LOG_recombined.md
```

See `tools/concat_experiments.py` for flag options.

## Where the findings will live

Campaign findings are consolidated in [docs/07_findings.md](docs/07_findings.md).
That document is currently a stub — the content will be authored
separately by the campaign director.
