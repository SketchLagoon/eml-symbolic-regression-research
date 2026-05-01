/**
 * Type definitions matching the actual v17 metrics JSON schema.
 *
 * The v17 training script writes one metrics file per run named
 * `<run_dir>_metrics_<timestamp>.json`. Older runs (pre-NaN-instrumentation)
 * lack `nan_total_events` and `nan_restarts` fields — types use `?` for
 * forward compatibility.
 *
 * Source of truth is the actual JSON, not this spec. If the schema changes,
 * update here and recheck consumers.
 */

export interface PerSeedRun {
  seed: number;
  strategy: string;
  // Snap (discretized) metrics
  snap_mse: number;
  snap_rmse: number;
  snap_max_real: number;
  snap_max_imag: number;
  // Generalization
  gen_mse: number;
  gen_max_real: number;
  gen_max_imag: number;
  // Outcome flags
  fit_success: boolean;
  symbol_success: boolean;
  stable_symbol_success: boolean;
  success: boolean;
  // Trajectory metadata
  hardening_iter: number | null;
  converged_at_iter: number | null;
  converged_during_train?: boolean;
  n_uncertain: number;
  // NaN tracking — older runs only have nan_skips
  nan_skips: number;
  nan_total_events?: number;
  nan_restarts?: number;
  // Per-seed snapped tree topology (added v17 expression-export). Optional —
  // older runs predate this field; consumers must handle absence.
  expression?: SeedExpression;
}

/** Confident leaf: discrete pick from {1, x, y}. Uncertain leaf: soft probs. */
export type ExpressionLeaf =
  | { choice: "1" | "x" | "y"; confident: true }
  | { choice: null; confident: false; probs: [number, number, number] };

/** Confident gate: integer 0/1 left/right. Uncertain gate: float sigmoids. */
export type ExpressionGate =
  | { left: 0 | 1; right: 0 | 1; confident: true }
  | { left: number; right: number; confident: false };

/** Snapped tree dump for one seed slot. Lengths follow EML's full binary
 *  tree shape: leaves = 2**depth, gates = 2**depth - 1. */
export interface SeedExpression {
  depth: number;
  leaves: ExpressionLeaf[];
  gates: ExpressionGate[];
}

export interface RunMetrics {
  // Run identity / config
  version?: string; // "v17_batched"
  target_fn: string; // e.g. "eml_depth4"
  target_desc: string;
  depth: number;
  device: string;
  // Campaign shape
  n_seeds: number;
  n_strategies: number;
  n_total: number; // n_seeds * n_strategies
  batch_seeds: number;
  n_batches: number;
  // Optimizer schedule
  search_iters: number;
  hardening_iters: number;
  // Aggregates
  n_success: number;
  n_fit_success: number;
  n_symbol_success: number;
  n_stable_symbol_success: number;
  // Per-seed entries
  runs: PerSeedRun[];
}

/** Lightweight summary used by the run-list page. */
export interface RunSummary {
  id: string; // directory name; URL segment
  display_name: string; // human-readable
  depth: number;
  target_fn: string;
  total_tuples: number;
  fit_success_total: number;
  fit_success_pct: number; // 0..100
  wall_seconds: number | null; // parsed from stdout log; null if log missing
  is_archive: boolean;
  is_baseline: boolean;
  /** Experiment group label. "Baseline" for d2-d6 official baselines,
   *  "Archive" for buggy runs, otherwise either from `bench_reports/
   *  experiments.json` or inferred from the directory naming convention. */
  experiment: string;
  /** Optional human-readable description for the experiment group. Pulled
   *  from `experiments.json` when the rich-format manifest is used. */
  experiment_description?: string;
  mtime: number; // for sorting
}

/** Detailed run payload returned by /api/runs/[id]. */
export interface RunDetail extends RunMetrics {
  id: string;
  display_name: string;
  is_archive: boolean;
  is_baseline: boolean;
  wall_seconds: number | null;
  /** Convenience: per-strategy fit counts derived server-side. */
  per_strategy: Record<string, { fit: number; total: number }>;
}

/** Active-run JSON written by training script during a run. */
export interface ActiveRun {
  run_name: string;
  depth: number;
  target_fn: string;
  strategies: string[];
  n_seeds: number;
  current_iter: number;
  total_iters: number;
  current_phase: "search" | "hardening" | "finalizing";
  per_strategy_progress: Record<
    string,
    {
      converged: number;
      in_search: number;
      in_hardening: number;
      finalized: number;
      nan_active: number;
      restart_count: number;
    }
  >;
  started_at: string; // ISO
  last_updated: string; // ISO
  estimated_completion: string | null;
  recent_losses?: { iter: number; median_soft_loss: number; min_soft_loss: number }[];
}

export interface ActiveRunResponse {
  active: ActiveRun | null;
  is_stale: boolean;
}

export interface ComparisonStrategyDelta {
  strategy: string;
  a_fit: number;
  a_total: number;
  b_fit: number;
  b_total: number;
  delta_pp: number; // (b_fit/b_total - a_fit/a_total) * 100
  binomial_p: number; // two-tailed p; 1.0 if not computable
  significant_p05: boolean;
}

export interface FlippedTuple {
  seed: number;
  strategy: string;
  a_snap_rmse: number;
  b_snap_rmse: number;
}

export interface ComparisonResult {
  run_a: RunSummary;
  run_b: RunSummary;
  config_match: boolean; // depth + target_fn match
  per_strategy_delta: ComparisonStrategyDelta[];
  flipped_tuples: {
    a_only: FlippedTuple[]; // succeeded in a, failed in b
    b_only: FlippedTuple[]; // succeeded in b, failed in a
    common_fits: number; // succeeded in both
  };
  distribution_shifts: {
    snap_rmse_a: number[];
    snap_rmse_b: number[];
    hardening_iter_a: number[];
    hardening_iter_b: number[];
    nan_restarts_a: number[];
    nan_restarts_b: number[];
  };
  wall_seconds_delta: number | null; // b - a; null if either log missing
}
