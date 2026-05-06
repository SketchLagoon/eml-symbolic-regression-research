"use client";

import { useMemo } from "react";
import { Heatmap2D } from "@/components/Heatmap2D";
import type { Expr } from "@/lib/expression-formula";
import { computeSurfaces, IMAG_TOL, makeLattice } from "@/lib/surface-grid";

interface Props {
  expr: Expr;
  targetFn: string;
  /** Lattice resolution. 81 for the full per-seed view (default).
   *  ~36 reads as a thumbnail without losing the failure-mode shape. */
  resolution?: number;
  /** When true, render compact thumbnails — no titles, no colorbars,
   *  no axes. Used by the topology-class gallery. */
  compact?: boolean;
  /** When true, suppress the static "Lattice: 81×81 over [1, 3]² ..."
   *  caption that explains the encoding. Use when the parent has
   *  hoisted that pedagogy into a section-level info tooltip. The
   *  conditional "Blank cells: |imag| > 1e-6" diagnostic still renders
   *  when applicable — it's actionable info about the current view,
   *  not pedagogy. */
  hideStaticCaption?: boolean;
}

/**
 * Three side-by-side 2D heatmaps for one snapped formula:
 *
 *   target          prediction       residual (pred − target)
 *   viridis         viridis          diverging blue/white/red, symlog
 *
 * NaN cells (|imag| > IMAG_TOL or non-finite) render as transparent —
 * the dark dashboard background shows through, producing the "hole"
 * pattern that signals a categorically-complex region. A formula
 * that goes complex over part of the domain is mechanistically
 * different from one that produces wrong real values; the holes
 * separate them visually.
 *
 * For viridis surfaces we use a *shared* color range across target
 * and prediction so the panels are directly comparable. The
 * residual gets its own diverging scale.
 */
export function FormulaHeatmaps({
  expr,
  targetFn,
  resolution = 81,
  compact = false,
  hideStaticCaption = false,
}: Props) {
  const surfaces = useMemo(() => {
    const lattice = makeLattice(resolution);
    return computeSurfaces(expr, targetFn, lattice);
  }, [expr, targetFn, resolution]);

  if (!surfaces) {
    return (
      <div className="rounded-md border bg-card/50 p-3 text-xs text-muted-foreground">
        Unknown target function:{" "}
        <code className="font-mono">{targetFn}</code>. Surface plot
        unavailable.
      </div>
    );
  }

  const { target, prediction, residual, maxAbsResidual } = surfaces;

  // Shared range for target/prediction so they're directly comparable.
  const sharedLo = Math.min(target.vMin, prediction.vMin);
  const sharedHi = Math.max(target.vMax, prediction.vMax);
  const sharedRange: [number, number] = [sharedLo, sharedHi];

  const anyHoles =
    target.nNaN > 0 || prediction.nNaN > 0 || residual.nNaN > 0;

  const fmtPct = (count: number, total: number) =>
    total > 0 ? `${((100 * count) / total).toFixed(0)}%` : "0%";

  if (compact) {
    return (
      <div className="grid grid-cols-3 gap-1">
        <Heatmap2D
          surface={target}
          colormap="viridis"
          range={sharedRange}
          showColorbar={false}
        />
        <Heatmap2D
          surface={prediction}
          colormap="viridis"
          range={sharedRange}
          showColorbar={false}
        />
        <Heatmap2D
          surface={residual}
          colormap="diverging-symlog"
          showColorbar={false}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Heatmap2D
          surface={target}
          colormap="viridis"
          range={sharedRange}
          title="target"
          subtitle={targetFn}
          colorbarLabel="real"
          showAxes
        />
        <Heatmap2D
          surface={prediction}
          colormap="viridis"
          range={sharedRange}
          title="prediction"
          subtitle={
            prediction.nNaN > 0
              ? `${fmtPct(prediction.nNaN, residual.lattice.n * residual.lattice.n)} complex/inf`
              : "fully real"
          }
          colorbarLabel="real"
          showAxes
        />
        <Heatmap2D
          surface={residual}
          colormap="diverging-symlog"
          title="residual (pred − target)"
          subtitle={
            maxAbsResidual === 0
              ? "exact match"
              : `max |Δ| = ${maxAbsResidual.toExponential(2)}`
          }
          colorbarLabel="signed Δ (symlog)"
          showAxes
        />
      </div>
      {(!hideStaticCaption || anyHoles) && (
        <div className="text-[10px] text-muted-foreground leading-snug">
          {!hideStaticCaption && (
            <>
              Lattice: {residual.lattice.n}×{residual.lattice.n} over
              [{residual.lattice.lo}, {residual.lattice.hi}]² (x → right,
              y → up). Shared color range across target / prediction so
              they&apos;re directly comparable; residual uses a
              symmetric-log diverging scale with linthresh ={" "}
              {IMAG_TOL.toExponential(0)}.
            </>
          )}
          {anyHoles && (
            <>
              {!hideStaticCaption && " "}
              Blank cells (transparent) indicate{" "}
              <span className="font-mono">
                |imag| &gt; {IMAG_TOL.toExponential(0)}
              </span>{" "}
              or non-finite output — categorically complex regions, not
              data missing.
            </>
          )}
        </div>
      )}
    </div>
  );
}
