# EML Campaign Dashboard

Local-only Next.js dashboard for analyzing and comparing EML campaign baseline runs and ablations. Reads metrics JSON files from `../bench_reports/` (sibling directory at the repo root).

Single-user, runs on `localhost`, no deployment, no authentication, no database. Complements the Python static report generator — does not replace it.

## Quick start

```bash
cd dashboard
npm install        # already done by create-next-app
npm run dev        # starts on :3000 (auto-bumps to next free port)
```

Then open http://localhost:3000 in a browser. Dark mode is the default theme.

## What it shows

| Page | URL | Description |
|---|---|---|
| Run list | `/` | All discovered runs grouped into Baselines / Ablations / Archive (collapsed). Active-run banner at top when a training run is in flight. |
| Single run | `/runs/[id]` | Per-strategy results, distribution histograms (snap_rmse, hardening_iter, nan_restarts), filterable per-seed table. |
| Two-run comparison | `/compare/[a]/[b]` | Per-strategy delta with two-proportion z-test, flipped tuples (succeeded only in A vs only in B), distribution overlays, wall-time delta. |
| Live progress | `/active` | Auto-polled every 5s. Per-strategy progress, NaN tracking, recent loss trend. Only useful while a training run is actively writing `_active/current_run.json`. |

## Project layout

```
dashboard/
├── src/
│   ├── app/
│   │   ├── api/              # route handlers
│   │   │   ├── runs/route.ts          # GET /api/runs
│   │   │   ├── runs/[id]/route.ts     # GET /api/runs/[id]
│   │   │   ├── active-run/route.ts    # GET /api/active-run
│   │   │   └── compare/route.ts       # GET /api/compare?a=...&b=...
│   │   ├── runs/[id]/page.tsx         # /runs/[id]
│   │   ├── compare/[a]/[b]/page.tsx   # /compare/[a]/[b]
│   │   ├── active/page.tsx            # /active
│   │   ├── page.tsx                   # /
│   │   └── layout.tsx                 # global layout, ThemeProvider (dark default)
│   ├── components/
│   │   ├── ui/                        # shadcn components (copied via CLI)
│   │   ├── theme-provider.tsx
│   │   ├── ActiveRunBanner.tsx
│   │   ├── RunList.tsx
│   │   ├── RunPickerModal.tsx
│   │   ├── PerStrategyTable.tsx
│   │   ├── PerSeedTable.tsx
│   │   ├── DistributionHistogram.tsx
│   │   ├── ComparisonDeltaTable.tsx
│   │   └── FlippedTuplesTable.tsx
│   └── lib/
│       ├── filesystem.ts              # bench_reports/ directory walking
│       ├── statistics.ts              # two-proportion z-test
│       ├── format.ts                  # number formatting helpers
│       ├── types.ts                   # types matching v17 metrics JSON
│       └── utils.ts                   # shadcn cn() helper
├── package.json
├── tsconfig.json
└── README.md (this file)
```

## How runs are discovered

`bench_reports/` is walked once per request to `/api/runs`:

- Top-level `grid_*` directories become "live" runs (baselines + experiments)
- `_archive_buggy_runs/grid_*` (and any other archive subdir) become archived runs
- A directory needs a `*_metrics_*.json` file inside it to count as a run; missing-metrics directories are silently skipped

Wall-clock time is parsed from the per-run stdout log (`*_stdout_*.log`) since it's not in the metrics JSON. If no log is present, wall time displays as `—`.

## Experiment grouping

Runs are organized into **experiment groups** on the run-list page. Group ordering: **Baseline** first (always), then user-named experiments alphabetically, then **Uncategorized** (runs we couldn't classify), then **Archive** (collapsed by default).

The dashboard determines the group for each run in this order:

1. **Manifest override** — `bench_reports/experiments.json` (optional, see schema below)
2. **Archive subdir** — anything under `_archive_buggy_runs/` → `Archive`
3. **Hardcoded baseline pattern** — `grid_d{2,3,4,5,6}_stage1_perseed[_run\d+]?` → `Baseline`
4. **Naming convention** — `grid_d{N}_<experiment>_perseed[...]` → `<experiment>`. The `<experiment>` segment is whatever sits between the depth and `_perseed`. Example: `grid_d3_temp_anneal_v1_perseed` → group `temp_anneal_v1`.
5. **Fallback** — `Uncategorized`. Add the run to `experiments.json` to label it.

### `bench_reports/experiments.json` (optional)

Two schemas are accepted; both can coexist (the loader merges them).

**Simple form** — `runId → experimentName`:

```json
{
  "grid_d3_temp_anneal_v1_perseed": "temp_anneal_v1",
  "grid_d4_temp_anneal_v1_perseed": "temp_anneal_v1",
  "grid_d3_curriculum_warmstart_perseed": "curriculum_warmstart"
}
```

**Rich form** — adds a per-experiment description that surfaces in the run-list:

```json
{
  "groups": {
    "temp_anneal_v1": {
      "description": "Sigmoid temperature annealing during hardening, slope = 4.",
      "runs": [
        "grid_d3_temp_anneal_v1_perseed",
        "grid_d4_temp_anneal_v1_perseed"
      ]
    },
    "curriculum_warmstart": {
      "description": "Use d2 best-soft state as init for d3.",
      "runs": ["grid_d3_curriculum_warmstart_perseed"]
    }
  }
}
```

Mix and match if you want — top-level string-valued keys are treated as the simple form; the `groups` key is treated as the rich form. Within a single group, manifest entries take precedence over name-convention inference.

### When to add to the manifest

For most runs the naming convention will work. Add to `experiments.json` when:
- The directory name doesn't follow the convention (e.g., legacy run from before the convention was settled)
- You want to provide a description for the experiment
- You're grouping runs from multiple ablation directions under one logical experiment

## Active-run JSON contract (training-script side)

The dashboard polls `bench_reports/_active/current_run.json` every 5 seconds. The training script is expected to write this file during execution and delete it on exit.

Schema (TypeScript, see `src/lib/types.ts` for the canonical version):

```ts
interface ActiveRun {
  run_name: string;                    // e.g. "grid_d3_ablation_temp_anneal_v1"
  depth: number;
  target_fn: string;
  strategies: string[];
  n_seeds: number;
  current_iter: number;
  total_iters: number;                 // search_iters + hardening_iters
  current_phase: "search" | "hardening" | "finalizing";
  per_strategy_progress: Record<string, {
    converged: number;
    in_search: number;
    in_hardening: number;
    finalized: number;
    nan_active: number;
    restart_count: number;
  }>;
  started_at: string;                  // ISO 8601 (UTC ok)
  last_updated: string;                // ISO 8601, refreshed every checkpoint
  estimated_completion: string | null; // ISO 8601 if predictable
  recent_losses?: {                    // optional sparkline data (last N checkpoints)
    iter: number;
    median_soft_loss: number;
    min_soft_loss: number;
  }[];
}
```

**Atomic write**: write to `current_run.json.tmp`, then `os.rename()` to `current_run.json`. Avoids partial reads while polling.

**Update cadence**: every 200 iters (matches the trainer's `eval_every` default).

**Cleanup**: `try ... finally: os.unlink(path)` — even on crash, the file should be removed so a stale banner doesn't persist.

**Stale detection**: if `last_updated` is more than 30 seconds old, the dashboard shows a "training appears stalled" warning. The training script doesn't need to do anything special for this — the dashboard just checks the timestamp on the file content.

A reference Python helper for writing/updating the file would live in the v17 trainer package; that's a separate spec from this dashboard.

## Acceptance criteria status

All Phase 1 criteria met:

- [x] `npm run dev` starts on `localhost:3000` without errors
- [x] Run list shows the six baseline runs (d2, d3, d4, d4_run2, d5, d6) plus archived buggy runs
- [x] Single run for `grid_d4_stage1_perseed` shows 24 / 34 / 42 / 78 (total 178/800)
- [x] Compare d4 baseline vs d4 reproducibility run shows zero deltas, zero flipped tuples, 178 common fits, identical distributions
- [x] Compare archived buggy d2 vs post-fix d2 shows random_hot +17.0pp (statistically significant, two-proportion p<0.001), 40 b-only flipped tuples, 0 a-only
- [x] Active-run banner appears within the 5s SWR refresh interval after `_active/current_run.json` is created; disappears within 5s after deletion
- [x] When `last_updated` is set 30s+ in the past, the dashboard shows the stalled warning
- [x] Missing files / unknown run ids return graceful 404 / `—` rather than 500
- [x] Dark mode is the default theme (configured via `next-themes` with `defaultTheme="dark"`)
- [x] Chart colors use shadcn's `--chart-1` / `--chart-2` for A vs B comparison overlays

## Commands

```bash
npm run dev      # development server with hot reload
npm run build    # production build (also runs full type-check)
npm run start    # serve a built bundle
npm run lint     # ESLint
```

## Tech notes

- **Next.js 16** App Router (the project's version pin via `package.json`). Route handlers and pages use Promise-typed `params` per Next 15+ convention.
- **shadcn/ui** primitives copied into `src/components/ui/`. Modify in-place if a component needs custom behavior — that's the point of shadcn's source-copy model.
- **Recharts** under shadcn's `ChartContainer` / `ChartTooltipContent` wrappers for consistent dark-theme styling.
- **SWR** for polling — `refreshInterval: 5000` on the active-run endpoint, no polling on static run data.
- **No external state library**. Comparison logic is server-side in the API route to keep the client dumb and testable.

## Out of scope (Phase 1)

These are intentionally deferred:

- Cross-ablation rollups (3+ runs at once)
- Time-series visualization of trajectory parity gates
- Authentication, multi-user, sharing
- Hosted deployment
- Backend database or queue
- Editing / deleting / annotating runs from the UI
- Real-time loss curves at per-iter granularity (recent_losses in the active JSON is the closest Phase 1 gets)

Phase 2 priorities will be informed by what the campaign reveals as actually useful.
