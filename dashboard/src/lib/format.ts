/** Formatting helpers for numeric display in the dashboard. */

/**
 * Format a small floating-point value (typically snap_rmse or snap_mse) in
 * scientific notation with 3 sig figs. Returns "—" for null/NaN.
 */
export function fmtSci(x: number | null | undefined, digits = 3): string {
  if (x == null || !Number.isFinite(x)) return "—";
  return x.toExponential(digits);
}

/** Format an integer count. */
export function fmtInt(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "—";
  return Math.round(x).toString();
}

/** Format a fit ratio (e.g. 178/800 → "178/800 (22.2%)"). */
export function fmtFitRatio(fit: number, total: number): string {
  if (total === 0) return "—";
  const pct = (100 * fit) / total;
  return `${fit}/${total} (${pct.toFixed(1)}%)`;
}

/** Format a percentage point delta with sign. */
export function fmtDeltaPp(delta: number | null | undefined): string {
  if (delta == null || !Number.isFinite(delta)) return "—";
  const sign = delta >= 0 ? "+" : "";
  return `${sign}${delta.toFixed(1)} pp`;
}

/** Wall time in HH:MM:SS or MM:SS. */
export function fmtWall(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Format a strategy with consistent capitalization. */
export function fmtStrategy(s: string): string {
  return s;
}

/** Pretty print depth as `dN`. */
export function fmtDepth(d: number): string {
  return `d${d}`;
}

/** ISO timestamp → relative ("5s ago", "2m ago"). */
export function fmtRelative(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "—";
  const diff = Math.max(0, (Date.now() - ts) / 1000);
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
