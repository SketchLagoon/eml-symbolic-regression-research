"use client";

/**
 * Truth-vs-prediction overlay (PySR/Eureqa convention).
 *
 * Evaluates target and prediction at the trainer's 21×21 grid over
 * [1, 3]² (441 samples), sorts the samples by target value ascending,
 * then renders both as 1D lines on a sample-index axis. The sort makes
 * truth a smooth monotone curve from min to max; prediction overlays
 * on top, so failure modes pop visually:
 *
 *   - fit-success → lines coincide (prediction hidden under truth)
 *   - cc-to-0     → truth sweeps, prediction flat at 0
 *   - cc-to-e     → truth sweeps, prediction flat at e ≈ 2.718
 *   - wrong-shape → prediction traces a visibly different curve
 *   - complex over part of the domain → prediction line has gaps
 *
 * The x-axis is purely a sample index — there is no spatial meaning to
 * the position. The y-axis is the function output; both lines share it.
 */

import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { evaluateExpression } from "@/lib/expression-evaluator";
import { evaluateTarget, isKnownTarget } from "@/lib/target-functions";
import {
  DEFAULT_LATTICE_HI,
  DEFAULT_LATTICE_LO,
  IMAG_TOL,
  makeLattice,
} from "@/lib/surface-grid";
import type { Expr } from "@/lib/expression-formula";

interface Props {
  expr: Expr;
  targetFn: string;
  /** Grid resolution along each axis. 21 matches the trainer's
   *  default training-data sampling (21×21 = 441 points). */
  resolution?: number;
  /** Compact mode (smaller height, no legend) for thumbnail use. */
  compact?: boolean;
}

const chartConfig: ChartConfig = {
  target: { label: "truth", color: "var(--muted-foreground)" },
  prediction: { label: "prediction", color: "var(--primary)" },
};

interface Datum {
  sample: number;
  target: number;
  prediction: number | null;
}

export function FormulaFitPlot({
  expr,
  targetFn,
  resolution = 21,
  compact = false,
}: Props) {
  const data = useMemo<Datum[] | null>(() => {
    if (!isKnownTarget(targetFn)) return null;

    const lattice = makeLattice(
      resolution,
      DEFAULT_LATTICE_LO,
      DEFAULT_LATTICE_HI,
    );
    const { xs, ys, n } = lattice;
    const raw: { target: number; prediction: number | null }[] = [];
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const x = xs[i];
        const y = ys[j];
        const t = evaluateTarget(targetFn, x, y);
        const p = evaluateExpression(expr, x, y);
        const tValid =
          t !== null &&
          Number.isFinite(t.re) &&
          Number.isFinite(t.im) &&
          Math.abs(t.im) <= IMAG_TOL;
        if (!tValid) continue; // exclude points where the target itself is invalid
        const pValid =
          Number.isFinite(p.re) &&
          Number.isFinite(p.im) &&
          Math.abs(p.im) <= IMAG_TOL;
        raw.push({
          target: t!.re,
          prediction: pValid ? p.re : null,
        });
      }
    }
    // Sort ascending by target — produces a smooth monotone "truth"
    // backbone against which prediction's deviations read clearly.
    raw.sort((a, b) => a.target - b.target);
    return raw.map((d, idx) => ({ sample: idx, ...d }));
  }, [expr, targetFn, resolution]);

  if (!data) {
    return (
      <div className="text-xs text-muted-foreground italic">
        Fit plot unavailable — unknown target function {`"${targetFn}"`}.
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="text-xs text-muted-foreground italic">
        Fit plot unavailable — target produces no real-valued samples on
        the training grid.
      </div>
    );
  }

  const totalSamples = resolution * resolution;
  const validPredCount = data.filter((d) => d.prediction !== null).length;
  const dropped = data.length - validPredCount;
  const targetDropped = totalSamples - data.length;

  return (
    <div className="flex flex-col gap-1.5">
      <ChartContainer
        config={chartConfig}
        className={
          compact
            ? "h-32 w-full"
            : // Tall enough to balance the EML tree card visually when
              // the two share a 2-col grid row. Trees in d2-d6 land
              // roughly 280-360px depending on depth; h-80 (320px)
              // sits comfortably in the middle.
              "h-80 w-full"
        }
      >
        <LineChart
          data={data}
          accessibilityLayer
          margin={{ top: 4, right: 8, bottom: 4, left: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          {!compact && (
            <Legend
              verticalAlign="top"
              align="right"
              height={20}
              iconSize={10}
              wrapperStyle={{ fontSize: 11 }}
            />
          )}
          <XAxis
            dataKey="sample"
            type="number"
            domain={[0, data.length - 1]}
            tickLine={false}
            fontSize={11}
            label={{
              value: "sample (sorted by truth)",
              position: "insideBottom",
              offset: -2,
              fontSize: 11,
            }}
          />
          <YAxis
            tickLine={false}
            fontSize={11}
            width={40}
            tickFormatter={(v: number) =>
              Number.isFinite(v) ? v.toFixed(2) : ""
            }
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                // Read the actual sample index from the payload's datum;
                // ChartTooltipContent's `label` argument is a config key,
                // not the axis value. (See note in chart.tsx.)
                labelFormatter={(_, payload) => {
                  const s = payload?.[0]?.payload?.sample;
                  if (typeof s !== "number") return null;
                  return `sample ${s}`;
                }}
              />
            }
          />
          <Line
            dataKey="target"
            stroke="var(--color-target)"
            strokeWidth={2}
            strokeDasharray="4 2"
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
          <Line
            dataKey="prediction"
            stroke="var(--color-prediction)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
        </LineChart>
      </ChartContainer>
      {!compact && (dropped > 0 || targetDropped > 0) && (
        <div className="text-[11px] text-muted-foreground">
          {targetDropped > 0 && (
            <>
              {targetDropped} / {totalSamples} sample
              {totalSamples === 1 ? "" : "s"} excluded (target outside
              real domain)
              {dropped > 0 && "; "}
            </>
          )}
          {dropped > 0 && (
            <>
              {dropped} / {data.length} sample{data.length === 1 ? "" : "s"}{" "}
              with prediction outside real domain (line gaps)
            </>
          )}
        </div>
      )}
    </div>
  );
}
