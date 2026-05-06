/**
 * Lattice construction + surface evaluation for the formula visualizer.
 *
 * Both target-function and per-seed surfaces are evaluated over ℂ;
 * cells whose imaginary part exceeds `IMAG_TOL` (or which produce a
 * non-finite value) are NaN'd out, so the consumer renders them as
 * blank "holes" in the plot. This is diagnostic information: a
 * wrong-shape failure mode that goes complex over part of the
 * domain reads as a hole pattern, while a constant-collapse-to-zero
 * failure mode produces a flat real-valued surface (just wrong).
 *
 * Threshold rationale: the trainer's `_filter_real_domain` uses
 * `imag_tol=1e-12` to reject training points (very strict — only
 * points where the target is essentially real-valued are kept).
 * Fit-success seeds reach the canonical form to machine precision,
 * so their surfaces have |imag| ~1e-15 to ~1e-16 on the training
 * grid — well below either threshold. We use 1e-6 for visualization,
 * which is generous enough to clearly flag categorically-complex
 * regions ("this seed produces complex outputs over half the
 * domain") while ignoring numerical fuzz. A more conservative
 * choice (1e-9 or 1e-12) would also work; the difference is
 * cosmetic since the surfaces a viewer cares about have imag parts
 * many decades below either bound.
 */

import type { Expr } from "@/lib/expression-formula";
import type { Complex } from "@/lib/complex";
import { evaluateExpression } from "@/lib/expression-evaluator";
import { evaluateTarget } from "@/lib/target-functions";

/** Cells with |imag| above this are rendered as holes (NaN). */
export const IMAG_TOL = 1e-6;

/** Default lattice resolution for the viz grid. 81×81 over [1, 3]² = 6561
 *  points. The trainer uses 21×21 for training-data sampling; we render
 *  denser purely for visual smoothness. 81 is a divisor-friendly value
 *  (81 = 9×9) that's plenty for a publication-quality render. */
export const DEFAULT_LATTICE_N = 81;
export const DEFAULT_LATTICE_LO = 1.0;
export const DEFAULT_LATTICE_HI = 3.0;

export interface Lattice {
  /** 1D coordinate axes, length n each. */
  xs: Float64Array;
  ys: Float64Array;
  n: number;
  lo: number;
  hi: number;
}

export interface SurfaceGrid {
  lattice: Lattice;
  /** Real part on the (xs[i], ys[j]) lattice. NaN where |imag| > IMAG_TOL
   *  or non-finite. Row-major: values[i * n + j]. */
  values: Float64Array;
  /** Number of NaN'd cells (out of n×n). Surfaces with a nonzero count
   *  should be captioned with the "blank cells: |imag| > 1e-6" note. */
  nNaN: number;
  /** Min / max of the real-valued cells; useful for shared color scales. */
  vMin: number;
  vMax: number;
}

export interface SurfaceTriple {
  target: SurfaceGrid;
  prediction: SurfaceGrid;
  /** Pointwise (prediction − target). NaN where either source is NaN. */
  residual: SurfaceGrid;
  /** Max |residual| over real-valued cells — a single-number summary
   *  suitable for headlining the panel ("max |Δ| = 1.7e-2"). */
  maxAbsResidual: number;
}

export function makeLattice(
  n = DEFAULT_LATTICE_N,
  lo = DEFAULT_LATTICE_LO,
  hi = DEFAULT_LATTICE_HI,
): Lattice {
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const step = (hi - lo) / (n - 1);
  for (let i = 0; i < n; i += 1) {
    xs[i] = lo + step * i;
    ys[i] = lo + step * i;
  }
  return { xs, ys, n, lo, hi };
}

function evalSurface(
  evaluate: (x: number, y: number) => Complex,
  lattice: Lattice,
): SurfaceGrid {
  const { xs, ys, n } = lattice;
  const values = new Float64Array(n * n);
  let nNaN = 0;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const x = xs[i];
    for (let j = 0; j < n; j += 1) {
      const z = evaluate(x, ys[j]);
      const valid =
        Number.isFinite(z.re) &&
        Number.isFinite(z.im) &&
        Math.abs(z.im) <= IMAG_TOL;
      if (!valid) {
        values[i * n + j] = NaN;
        nNaN += 1;
      } else {
        values[i * n + j] = z.re;
        if (z.re < vMin) vMin = z.re;
        if (z.re > vMax) vMax = z.re;
      }
    }
  }
  if (!Number.isFinite(vMin)) vMin = 0;
  if (!Number.isFinite(vMax)) vMax = 0;
  return { lattice, values, nNaN, vMin, vMax };
}

export function targetSurface(
  targetFn: string,
  lattice: Lattice = makeLattice(),
): SurfaceGrid | null {
  const probe = evaluateTarget(targetFn, lattice.xs[0], lattice.ys[0]);
  if (probe === null) return null;
  return evalSurface(
    (x, y) => evaluateTarget(targetFn, x, y) as Complex,
    lattice,
  );
}

export function predictionSurface(
  expr: Expr,
  lattice: Lattice = makeLattice(),
): SurfaceGrid {
  return evalSurface((x, y) => evaluateExpression(expr, x, y), lattice);
}

/** Compute target / prediction / residual on a shared lattice. The
 *  residual is masked NaN wherever either source is NaN, which means
 *  hole patterns from the prediction propagate to the residual panel —
 *  the reader sees both "where the prediction goes complex" and
 *  "where it disagrees with the target" in one place. */
export function computeSurfaces(
  expr: Expr,
  targetFn: string,
  lattice: Lattice = makeLattice(),
): SurfaceTriple | null {
  const target = targetSurface(targetFn, lattice);
  if (!target) return null;
  const prediction = predictionSurface(expr, lattice);
  const N = lattice.n * lattice.n;
  const resid = new Float64Array(N);
  let nNaN = 0;
  let vMin = Infinity;
  let vMax = -Infinity;
  let maxAbsResidual = 0;
  for (let k = 0; k < N; k += 1) {
    const t = target.values[k];
    const p = prediction.values[k];
    if (!Number.isFinite(t) || !Number.isFinite(p)) {
      resid[k] = NaN;
      nNaN += 1;
    } else {
      const d = p - t;
      resid[k] = d;
      const a = Math.abs(d);
      if (a > maxAbsResidual) maxAbsResidual = a;
      if (d < vMin) vMin = d;
      if (d > vMax) vMax = d;
    }
  }
  if (!Number.isFinite(vMin)) vMin = 0;
  if (!Number.isFinite(vMax)) vMax = 0;
  return {
    target,
    prediction,
    residual: { lattice, values: resid, nNaN, vMin, vMax },
    maxAbsResidual,
  };
}
