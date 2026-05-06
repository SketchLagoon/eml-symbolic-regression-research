"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Expr } from "@/lib/expression-formula";
import { computeSurfaces, makeLattice } from "@/lib/surface-grid";

interface Props {
  expr: Expr;
  targetFn: string;
  /** Lattice resolution. 81 by default. */
  resolution?: number;
  /** Pixel height of the plot container. */
  height?: number;
}

/**
 * 3D surface plot of one snapped formula vs its target. Two traces:
 *
 *   - target  → translucent grey reference surface (the ground truth)
 *   - prediction → opaque viridis surface (what the seed produces)
 *
 * The reader compares the two surfaces visually. Where they overlap,
 * the seed has the right value; where prediction strays away, the
 * gap is the failure mode, in 3D. NaN cells (|imag| > IMAG_TOL or
 * non-finite output) become gaps in plotly's surface trace, so a
 * wrong-shape failure that goes complex over part of the domain has
 * a literal hole in its 3D surface.
 *
 * Plotly is loaded lazily: ~3MB minified, dynamic-imported only when
 * the surface tab is mounted, so it doesn't bloat the run-detail
 * page's first paint.
 */
export function FormulaSurface3D({
  expr,
  targetFn,
  resolution = 81,
  height = 420,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const surfaces = useMemo(() => {
    const lattice = makeLattice(resolution);
    return computeSurfaces(expr, targetFn, lattice);
  }, [expr, targetFn, resolution]);

  useEffect(() => {
    if (!surfaces) return;
    let mounted = true;
    let purgeFn: ((el: HTMLDivElement) => void) | null = null;

    (async () => {
      try {
        // Dynamic import — Plotly only ships when the surface tab is opened.
        const mod = await import("plotly.js-dist-min");
        const Plotly = (mod.default ?? mod) as typeof import("plotly.js-dist-min");
        if (!mounted || !ref.current) return;

        const { target, prediction } = surfaces;
        const n = target.lattice.n;
        const xs = Array.from(target.lattice.xs);
        const ys = Array.from(target.lattice.ys);

        // Convert row-major Float64Array → Plotly's z[j][i] arrays. Plotly
        // expects z indexed by (y, x); our lattice stores values[i*n + j]
        // = f(xs[i], ys[j]). null cells mark NaN holes.
        const buildZ = (values: Float64Array): (number | null)[][] => {
          const z: (number | null)[][] = [];
          for (let j = 0; j < n; j += 1) {
            const row: (number | null)[] = [];
            for (let i = 0; i < n; i += 1) {
              const v = values[i * n + j];
              row.push(Number.isFinite(v) ? v : null);
            }
            z.push(row);
          }
          return z;
        };

        const targetZ = buildZ(target.values);
        const predictionZ = buildZ(prediction.values);

        const data: import("plotly.js-dist-min").Data[] = [
          {
            type: "surface" as const,
            name: "target",
            x: xs,
            y: ys,
            z: targetZ,
            opacity: 0.35,
            showscale: false,
            colorscale: [
              [0, "rgba(180, 180, 180, 1)"],
              [1, "rgba(220, 220, 220, 1)"],
            ],
            hoverinfo: "skip",
          },
          {
            type: "surface" as const,
            name: "prediction",
            x: xs,
            y: ys,
            z: predictionZ,
            colorscale: "Viridis",
            opacity: 0.95,
            showscale: true,
            colorbar: {
              title: { text: "prediction (real)" },
              thickness: 12,
              tickfont: { size: 10 },
            },
            hovertemplate:
              "x=%{x:.2f}<br>y=%{y:.2f}<br>pred=%{z:.4g}<extra></extra>",
          },
        ];

        const layout: Partial<import("plotly.js-dist-min").Layout> = {
          autosize: true,
          height,
          margin: { l: 0, r: 0, t: 0, b: 0 },
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "rgba(0,0,0,0)",
          font: { family: "var(--font-mono)", size: 10, color: "#cbd5e1" },
          scene: {
            xaxis: {
              title: { text: "x" },
              gridcolor: "rgba(148, 163, 184, 0.15)",
              zerolinecolor: "rgba(148, 163, 184, 0.4)",
              backgroundcolor: "rgba(0,0,0,0)",
              showbackground: false,
            },
            yaxis: {
              title: { text: "y" },
              gridcolor: "rgba(148, 163, 184, 0.15)",
              zerolinecolor: "rgba(148, 163, 184, 0.4)",
              backgroundcolor: "rgba(0,0,0,0)",
              showbackground: false,
            },
            zaxis: {
              title: { text: "f(x, y)" },
              gridcolor: "rgba(148, 163, 184, 0.15)",
              zerolinecolor: "rgba(148, 163, 184, 0.4)",
              backgroundcolor: "rgba(0,0,0,0)",
              showbackground: false,
            },
            camera: { eye: { x: 1.6, y: 1.6, z: 1.1 } },
          },
          showlegend: false,
        };

        const config: Partial<import("plotly.js-dist-min").Config> = {
          responsive: true,
          displaylogo: false,
          modeBarButtonsToRemove: [
            "sendDataToCloud",
            "toggleSpikelines",
            "lasso2d",
            "select2d",
          ],
        };

        await Plotly.newPlot(ref.current, data, layout, config);
        purgeFn = (el: HTMLDivElement) => Plotly.purge(el);

        if (!mounted) {
          purgeFn(ref.current);
        }
      } catch (e) {
        if (!mounted) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      if (ref.current && purgeFn) purgeFn(ref.current);
    };
  }, [surfaces, height]);

  if (!surfaces) {
    return (
      <div className="rounded-md border bg-card/50 p-3 text-xs text-muted-foreground">
        Unknown target function:{" "}
        <code className="font-mono">{targetFn}</code>. 3D surface
        unavailable.
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="relative rounded-md border bg-card/30">
        <div ref={ref} style={{ height, width: "100%" }} />
        {loading && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground bg-background/40">
            Loading 3D surface…
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-destructive p-4 text-center">
            Failed to load Plotly: {error}
          </div>
        )}
      </div>
      <div className="text-[10px] text-muted-foreground leading-snug">
        Translucent grey: target. Solid (viridis): seed prediction. Holes
        in either surface mark cells where{" "}
        <code className="font-mono">|imag| &gt; 1e-6</code> or the value
        is non-finite. Drag to rotate; scroll to zoom; double-click to
        reset.
      </div>
    </div>
  );
}
