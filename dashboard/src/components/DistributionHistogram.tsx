"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

export type Scale = "linear" | "log";

interface Props {
  /** Series A values. */
  a: number[];
  /** Series B values (optional, for overlay comparisons). */
  b?: number[];
  bins: number;
  scale?: Scale;
  /** Domain hint, e.g. [1e-17, 1e0] for snap_rmse on log scale. */
  domain?: [number, number];
  labelA?: string;
  labelB?: string;
  /** Pretty title (used in legend, not as chart title). */
  xLabel?: string;
}

/** Compute bin edges for either linear or log binning. */
function makeEdges(
  values: number[],
  bins: number,
  scale: Scale,
  domain?: [number, number],
): number[] {
  if (values.length === 0) return Array(bins + 1).fill(0);
  let lo: number;
  let hi: number;
  if (domain) {
    [lo, hi] = domain;
  } else if (scale === "log") {
    // Auto-tight log: snap to powers of 10 around data range, with one decade
    // of padding on each side so bars don't sit flush against the axis.
    const positive = values.filter((v) => Number.isFinite(v) && v > 0);
    if (positive.length === 0) {
      lo = 1e-17;
      hi = 1;
    } else {
      const lLo = Math.floor(Math.log10(Math.min(...positive))) - 1;
      const lHi = Math.ceil(Math.log10(Math.max(...positive))) + 1;
      lo = Math.pow(10, lLo);
      hi = Math.pow(10, lHi);
    }
  } else {
    // Auto-tight linear: data range with 5% padding.
    const finite = values.filter((v) => Number.isFinite(v));
    if (finite.length === 0) {
      lo = 0;
      hi = 1;
    } else {
      const dLo = Math.min(...finite);
      const dHi = Math.max(...finite);
      const pad = Math.max(1, 0.05 * Math.max(1, dHi - dLo));
      lo = Math.floor(dLo - pad);
      hi = Math.ceil(dHi + pad);
    }
  }
  if (scale === "log") {
    const safeLo = lo > 0 ? lo : 1e-30;
    const safeHi = hi > 0 ? hi : safeLo * 10;
    const lLo = Math.log10(safeLo);
    const lHi = Math.log10(safeHi);
    if (lLo === lHi) return [safeLo, safeHi];
    return Array.from(
      { length: bins + 1 },
      (_, i) => Math.pow(10, lLo + ((lHi - lLo) * i) / bins),
    );
  } else {
    if (lo === hi) hi = lo + 1;
    return Array.from(
      { length: bins + 1 },
      (_, i) => lo + ((hi - lo) * i) / bins,
    );
  }
}

function bucket(values: number[], edges: number[]): number[] {
  const counts = Array(edges.length - 1).fill(0);
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    let placed = false;
    for (let i = 0; i < edges.length - 1; i++) {
      const upper = edges[i + 1];
      if (v < upper || (i === edges.length - 2 && v <= upper)) {
        counts[i] += 1;
        placed = true;
        break;
      }
    }
    if (!placed && v >= edges[edges.length - 1]) counts[counts.length - 1] += 1;
  }
  return counts;
}

function fmtTickLog(v: number): string {
  if (v <= 0) return "0";
  const exp = Math.log10(v);
  if (Math.abs(exp - Math.round(exp)) < 0.05) return `1e${Math.round(exp)}`;
  return v.toExponential(0);
}

function fmtTickLinear(v: number): string {
  if (Math.abs(v) >= 1000) return v.toExponential(1);
  if (Number.isInteger(v)) return v.toString();
  return v.toFixed(1);
}

export function DistributionHistogram({
  a,
  b,
  bins,
  scale = "linear",
  domain,
  labelA = "A",
  labelB = "B",
  xLabel,
}: Props) {
  const all = b ? [...a, ...b] : a;
  const edges = makeEdges(all, bins, scale, domain);
  const aCounts = bucket(a, edges);
  const bCounts = b ? bucket(b, edges) : null;

  const chartData = edges.slice(0, -1).map((edge, i) => {
    const bin =
      scale === "log"
        ? fmtTickLog(edge)
        : fmtTickLinear(edge);
    return {
      bin,
      [labelA]: aCounts[i],
      ...(bCounts ? { [labelB]: bCounts[i] } : {}),
    };
  });

  // When overlaying (B series present), use the dedicated compare A/B
  // colors so the two distributions are unmistakable. Single-series mode
  // keeps chart-1.
  const chartConfig: ChartConfig = {
    [labelA]: {
      label: labelA,
      color: b ? "var(--compare-a)" : "var(--chart-1)",
    },
    ...(b
      ? {
          [labelB]: {
            label: labelB,
            color: "var(--compare-b)",
          },
        }
      : {}),
  };

  return (
    <ChartContainer config={chartConfig} className="h-64 w-full">
      <BarChart data={chartData} accessibilityLayer>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="bin"
          tickLine={false}
          axisLine={false}
          fontSize={12}
          interval="preserveStartEnd"
          label={
            xLabel
              ? { value: xLabel, position: "insideBottom", offset: -2, fontSize: 11 }
              : undefined
          }
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          fontSize={12}
          width={32}
          allowDecimals={false}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey={labelA} fill={`var(--color-${labelA})`} fillOpacity={b ? 0.7 : 0.9} />
        {b && (
          <Bar
            dataKey={labelB}
            fill={`var(--color-${labelB})`}
            fillOpacity={0.7}
          />
        )}
      </BarChart>
    </ChartContainer>
  );
}
