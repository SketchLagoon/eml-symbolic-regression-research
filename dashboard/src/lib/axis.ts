/** Axis-domain helpers: compute tight bounds from data with sane padding. */

/**
 * Linear domain: [min - pad, max + pad] snapped to "nice" boundaries, where
 * pad = 5% of the range (or 1 unit if range is zero). Returns [0, 1] for
 * empty input.
 */
export function tightLinearDomain(
  values: number[],
  opts: { padFrac?: number; minPad?: number; floor?: number } = {},
): [number, number] {
  const { padFrac = 0.05, minPad = 1, floor } = opts;
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return [0, 1];
  let lo = Math.min(...finite);
  let hi = Math.max(...finite);
  const pad = Math.max(minPad, padFrac * Math.max(1, hi - lo));
  lo = lo - pad;
  hi = hi + pad;
  if (floor != null) lo = Math.max(floor, lo);
  if (lo === hi) hi = lo + minPad;
  return [lo, hi];
}

/**
 * Log domain: snap to powers of 10. Returns [10^floor(log10(min) - pad),
 * 10^ceil(log10(max) + pad)]. Values <= 0 are ignored.
 *
 * Example: data in [3.2e-15, 8e-13] with padDecades=0 → [1e-15, 1e-12].
 */
export function tightLogDomain(
  values: number[],
  opts: { padDecades?: number; floorLog?: number; ceilLog?: number } = {},
): [number, number] {
  const { padDecades = 0, floorLog, ceilLog } = opts;
  const positive = values.filter((v) => Number.isFinite(v) && v > 0);
  if (positive.length === 0) return [1e-17, 1];
  const logs = positive.map((v) => Math.log10(v));
  let lLo = Math.floor(Math.min(...logs) - padDecades);
  let lHi = Math.ceil(Math.max(...logs) + padDecades);
  if (floorLog != null) lLo = Math.max(floorLog, lLo);
  if (ceilLog != null) lHi = Math.min(ceilLog, lHi);
  if (lLo >= lHi) lHi = lLo + 1;
  return [Math.pow(10, lLo), Math.pow(10, lHi)];
}

/**
 * For x-axes that span an "iter" budget where most events cluster late:
 * find the first event iter, snap down to a round number, return [snapped, total].
 * If no events, returns [0, total].
 */
export function tightIterDomain(
  events: number[],
  totalIters: number,
  opts: { leadingFrac?: number } = {},
): [number, number] {
  const { leadingFrac = 0.05 } = opts;
  const finite = events.filter((v) => Number.isFinite(v) && v >= 0);
  if (finite.length === 0) return [0, totalIters];
  const minEv = Math.min(...finite);
  // Snap down to nearest 100 (or 10 if total is small) and back off by leadingFrac of total.
  const grain = totalIters >= 1000 ? 100 : 10;
  const back = Math.round((leadingFrac * totalIters) / grain) * grain;
  const lo = Math.max(0, Math.floor(minEv / grain) * grain - back);
  return [lo, totalIters];
}

/**
 * Suggest evenly-spaced tick positions inside an iter-style domain.
 * Picks a "round" step from a fixed candidate list (100, 200, 500, 1000, …)
 * so all gaps between adjacent ticks are equal — avoids Recharts' default
 * stride-from-edge behavior, which can leave an awkward small gap at the
 * far end (e.g. 2900 → 4400 → 5900 → 7400 → 8000).
 */
export function suggestIterTicks(
  domain: [number, number],
  maxTicks = 6,
): number[] {
  const [lo, hi] = domain;
  const range = hi - lo;
  if (range <= 0) return [lo];
  const candidates = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  const targetStep = range / maxTicks;
  const step =
    candidates.find((s) => s >= targetStep) ??
    candidates[candidates.length - 1];
  const start = Math.ceil(lo / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= hi; v += step) ticks.push(v);
  return ticks;
}

/** Color palette index → CSS variable. Cycles through chart-1 .. chart-5. */
export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

/**
 * Piecewise-linear axis compressor. When data is bimodal (e.g. a tight pile
 * near machine precision plus a band near 1e0), a pure log axis wastes most
 * of its visual height on empty decades between the clusters. This detects
 * the largest empty gap and rewrites it to a small fixed visual height.
 *
 * Inputs are in *log-space* (i.e. log10 of raw values, the same units the
 * strip plot already operates in). Caller transforms data points before
 * charting and passes domain / ticks from this object back to Recharts.
 */
export interface AxisCompressor {
  /** Apply transform to a single log-space value before passing to Recharts. */
  transform: (yLog: number) => number;
  /** Tick labels: original log value plus its transformed position. */
  ticks: { value: number; transformed: number }[];
  /** Transformed domain bounds (use for YAxis domain). */
  domainTransformed: [number, number];
  /** Where the compressed gap sits in transformed space (for break marker). */
  breakRange: { lo: number; hi: number } | null;
  /** Raw gap in log-space, for diagnostic / labelling. null = no compression. */
  rawGap: { lo: number; hi: number } | null;
}

export function compressLogAxis(
  logValues: number[],
  domainLog: [number, number],
  opts: {
    /** Min gap (in decades) required to trigger compression. */
    minGapDecades?: number;
    /** Visual size of the compressed gap in transformed decades. */
    compressedGapDecades?: number;
    /** Extra log-values that should always be tickable (e.g. a threshold).
     *  These are not rendered as ticks if they fall inside the compressed
     *  gap, but they're guaranteed-present otherwise. */
    extraTicks?: number[];
  } = {},
): AxisCompressor {
  const {
    minGapDecades = 4,
    compressedGapDecades = 1.5,
    extraTicks = [],
  } = opts;

  // Find the largest contiguous gap in the data's log distribution.
  const sorted = [...logValues].filter(Number.isFinite).sort((a, b) => a - b);
  let rawGap: { lo: number; hi: number } | null = null;
  if (sorted.length >= 2) {
    let maxGapSize = 0;
    let maxIdx = -1;
    for (let i = 1; i < sorted.length; i += 1) {
      const g = sorted[i] - sorted[i - 1];
      if (g > maxGapSize) {
        maxGapSize = g;
        maxIdx = i - 1;
      }
    }
    if (maxGapSize >= minGapDecades && maxIdx >= 0) {
      // Snap to the integer decades immediately bordering the empty
      // region — `ceil` of the cluster max below, `floor` of the
      // cluster min above. No padding buffer: if data sits at a
      // boundary it touches the compressed band, which is the right
      // visual outcome for "empty space starts here".
      const lo = Math.ceil(sorted[maxIdx]);
      const hi = Math.floor(sorted[maxIdx + 1]);
      if (hi - lo >= minGapDecades) {
        rawGap = { lo, hi };
      }
    }
  }

  const transform = (y: number): number => {
    if (rawGap == null || y <= rawGap.lo) return y;
    if (y >= rawGap.hi) {
      return y - (rawGap.hi - rawGap.lo) + compressedGapDecades;
    }
    const frac = (y - rawGap.lo) / (rawGap.hi - rawGap.lo);
    return rawGap.lo + frac * compressedGapDecades;
  };

  // Build integer-decade ticks within domain, augmented by extraTicks.
  const tickSet = new Set<number>();
  for (
    let v = Math.ceil(domainLog[0]);
    v <= Math.floor(domainLog[1]);
    v += 1
  ) {
    tickSet.add(v);
  }
  for (const t of extraTicks) tickSet.add(t);

  // Filter out ticks that fall inside the compressed gap — they'd cluster
  // on top of each other in the small visual region.
  let ticksRaw = Array.from(tickSet).sort((a, b) => a - b);
  if (rawGap) {
    ticksRaw = ticksRaw.filter((t) => t <= rawGap!.lo || t >= rawGap!.hi);
  }

  return {
    transform,
    ticks: ticksRaw.map((value) => ({ value, transformed: transform(value) })),
    domainTransformed: [transform(domainLog[0]), transform(domainLog[1])],
    breakRange: rawGap
      ? { lo: rawGap.lo, hi: rawGap.lo + compressedGapDecades }
      : null,
    rawGap,
  };
}
