"use client";

import { useEffect, useRef } from "react";
import { diverging, symlog, viridis } from "@/lib/colormap";
import type { SurfaceGrid } from "@/lib/surface-grid";

export type Colormap = "viridis" | "diverging-symlog";

interface Props {
  surface: SurfaceGrid;
  colormap: Colormap;
  /** Override the auto-derived colorbar range. For diverging-symlog,
   *  the value is the symmetric extreme (so the bar runs [-range, +range]).
   *  For viridis it's [min, max]. */
  range?: [number, number];
  /** Title shown above the canvas. */
  title?: string;
  /** Subtitle / one-line caption. */
  subtitle?: string;
  /** Pixel size of the rendered canvas (square). The component itself is
   *  responsive — pass `aspectClass` for sizing if needed. */
  pixelSize?: number;
  /** Label shown under the colorbar (e.g. "real"). */
  colorbarLabel?: string;
  /** Whether to render the colorbar at all. */
  showColorbar?: boolean;
  /** Whether to render axis tick labels. Off by default for thumbnails. */
  showAxes?: boolean;
}

/**
 * Single 2D heatmap rendered to a canvas for fast pixel painting.
 * NaN cells are left transparent so the dark dashboard background
 * shows through, producing the "hole" pattern that signals
 * |imag| > IMAG_TOL or non-finite output.
 *
 * Design notes:
 * - Canvas, not SVG: at 81×81×3 panels we'd be at ~20k SVG rects per
 *   render, which is workable but heavier on the layout path than a
 *   single putImageData call. Canvas keeps the drilldown sheet snappy.
 * - One internal-resolution canvas per heatmap (default 81×81 = lattice
 *   resolution). The browser scales it up via CSS — looks crisp on
 *   high-DPI without us paying for multi-thousand-pixel render.
 */
export function Heatmap2D({
  surface,
  colormap,
  range,
  title,
  subtitle,
  pixelSize,
  colorbarLabel,
  showColorbar = true,
  showAxes = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { lattice, values } = surface;
  const n = lattice.n;

  // Derive color range. For viridis, [vMin, vMax]. For diverging, symmetric
  // around 0 at the larger absolute extreme of (vMin, vMax).
  let lo: number;
  let hi: number;
  if (range) {
    [lo, hi] = range;
  } else if (colormap === "diverging-symlog") {
    const ext = Math.max(Math.abs(surface.vMin), Math.abs(surface.vMax));
    // Guard against degenerate (all-zero) residuals — give a tiny
    // visible range so the colorbar isn't NaN.
    const safe = ext > 0 ? ext : 1e-15;
    lo = -safe;
    hi = safe;
  } else {
    lo = surface.vMin;
    hi = surface.vMax;
    if (lo === hi) {
      // Constant surface: still render at the midpoint of the colormap.
      lo -= 1;
      hi += 1;
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = n;
    canvas.height = n;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(n, n);
    const data = img.data;
    const symRange = colormap === "diverging-symlog" ? symlog(hi) : 0;

    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const v = values[i * n + j];
        // Canvas y-axis points down, but we want lattice y-axis pointing up
        // (so larger y is higher on screen). Flip j when writing.
        const px = j;
        const py = n - 1 - i;
        const off = (py * n + px) * 4;
        if (!Number.isFinite(v)) {
          // Transparent — the dark page background shows through, signaling
          // a hole in the real-valued region.
          data[off] = 0;
          data[off + 1] = 0;
          data[off + 2] = 0;
          data[off + 3] = 0;
          continue;
        }
        let t: number;
        if (colormap === "diverging-symlog") {
          // Symlog into [-symRange, +symRange], then linear to [0, 1].
          const s = symlog(v);
          t = symRange > 0 ? 0.5 + (0.5 * s) / symRange : 0.5;
        } else {
          t = (v - lo) / (hi - lo);
        }
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const [r, g, b] =
          colormap === "diverging-symlog" ? diverging(t) : viridis(t);
        data[off] = Math.round(r);
        data[off + 1] = Math.round(g);
        data[off + 2] = Math.round(b);
        data[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [values, n, colormap, lo, hi]);

  const dimStyle = pixelSize
    ? { width: pixelSize, height: pixelSize }
    : undefined;

  return (
    <div className="flex flex-col gap-1">
      {title && (
        <div className="text-xs font-semibold text-foreground">{title}</div>
      )}
      {subtitle && (
        <div className="text-[10px] text-muted-foreground leading-tight">
          {subtitle}
        </div>
      )}
      <div className="relative">
        <canvas
          ref={canvasRef}
          className="block rounded-sm border border-border [image-rendering:pixelated] w-full aspect-square"
          style={dimStyle}
          aria-label={title ?? "heatmap"}
        />
        {showAxes && (
          <AxisOverlay lo={lattice.lo} hi={lattice.hi} />
        )}
      </div>
      {showColorbar && (
        <Colorbar
          colormap={colormap}
          lo={lo}
          hi={hi}
          label={colorbarLabel}
        />
      )}
    </div>
  );
}

function AxisOverlay({ lo, hi }: { lo: number; hi: number }) {
  // Two diagonal corner labels showing the lattice extent. Placed inside
  // the canvas with a translucent pill background so they're legible on
  // any heatmap color (bright viridis yellows, dark purples, neutral
  // residual whites). Reader infers axis direction from convention:
  // x → right, y → up. Earlier four-axis layout pushed labels outside
  // the canvas via translate, where they collided with the subtitle and
  // colorbar.
  const fmt = (v: number) => (Number.isInteger(v) ? `${v}` : v.toFixed(2));
  const cls =
    "absolute text-[9px] font-mono leading-none px-1 py-0.5 rounded-sm " +
    "bg-background/75 text-foreground/85 pointer-events-none";
  return (
    <>
      <span className={`${cls} left-1 bottom-1`}>
        ({fmt(lo)}, {fmt(lo)})
      </span>
      <span className={`${cls} right-1 top-1`}>
        ({fmt(hi)}, {fmt(hi)})
      </span>
    </>
  );
}

function Colorbar({
  colormap,
  lo,
  hi,
  label,
}: {
  colormap: Colormap;
  lo: number;
  hi: number;
  label?: string;
}) {
  // Render a 32-step gradient strip with min/max labels at the ends.
  const steps = 32;
  const cells: { color: string; t: number }[] = [];
  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    const [r, g, b] = colormap === "diverging-symlog" ? diverging(t) : viridis(t);
    cells.push({ color: `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`, t });
  }
  const fmt = (v: number) => {
    if (v === 0) return "0";
    const a = Math.abs(v);
    if (a >= 1000 || a < 0.01) return v.toExponential(1);
    return v.toFixed(2);
  };
  const labelLo = colormap === "diverging-symlog" ? `−${fmt(hi)}` : fmt(lo);
  const labelHi = fmt(hi);
  return (
    <div className="space-y-0.5">
      <div className="flex h-2 w-full overflow-hidden rounded-sm border border-border">
        {cells.map((c, i) => (
          <div
            key={i}
            className="flex-1"
            style={{ backgroundColor: c.color }}
            aria-hidden="true"
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[9px] text-muted-foreground font-mono leading-none">
        <span>{labelLo}</span>
        {label && <span className="text-[9px]">{label}</span>}
        <span>{labelHi}</span>
      </div>
    </div>
  );
}
