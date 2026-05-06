/**
 * Color maps for the formula heatmaps.
 *
 * Two scales:
 *   - viridis (sequential)  → target / prediction surfaces
 *   - diverging (blue/white/red) → signed residual
 *
 * Both are stored as small N-stop tables and interpolated linearly.
 * 9 stops is plenty for screen-resolution color reproduction.
 *
 * Residual values are mapped through a symmetric-log (symlog)
 * transform before colormap lookup so we can resolve both
 * machine-precision residuals (1e-15) and gross errors (1e2) on
 * the same panel. The symlog `linthresh` defaults to IMAG_TOL
 * (1e-6) — anything smaller than that is below visualization
 * resolution anyway.
 */

import { IMAG_TOL } from "@/lib/surface-grid";

type RGB = [number, number, number];

/** matplotlib `viridis` at 9 evenly-spaced stops. */
const VIRIDIS_STOPS: RGB[] = [
  [68, 1, 84],
  [72, 40, 120],
  [62, 73, 137],
  [49, 104, 142],
  [38, 130, 142],
  [31, 158, 137],
  [53, 183, 121],
  [110, 206, 88],
  [253, 231, 37],
];

/** ColorBrewer `RdBu` at 5 stops, reversed so positive residual is red
 *  (warm = "prediction high") and negative is blue. White at zero. */
const DIVERGING_STOPS: RGB[] = [
  [5, 48, 97], // strong blue (-1)
  [67, 147, 195], // mid blue
  [247, 247, 247], // white (0)
  [214, 96, 77], // mid red
  [103, 0, 31], // strong red (+1)
];

function lerpStops(stops: RGB[], t: number): RGB {
  if (t <= 0) return stops[0];
  if (t >= 1) return stops[stops.length - 1];
  const idx = t * (stops.length - 1);
  const i = Math.floor(idx);
  const f = idx - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];
}

export function viridis(t: number): RGB {
  return lerpStops(VIRIDIS_STOPS, t);
}

export function diverging(t: number): RGB {
  return lerpStops(DIVERGING_STOPS, t);
}

/** Symlog transform: sign(x) * log10(1 + |x| / linthresh). Maps a wide
 *  signed dynamic range into something a linear colorbar can resolve.
 *  Inputs at ±linthresh map to ±log10(2) ≈ ±0.30; near-zero is near-zero. */
export function symlog(x: number, linthresh: number = IMAG_TOL): number {
  return Math.sign(x) * Math.log10(1 + Math.abs(x) / linthresh);
}

/** RGB → "rgb(r, g, b)" string for canvas / CSS. */
export function rgbCss([r, g, b]: RGB): string {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}
