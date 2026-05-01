"use client";

import {
  Area,
  AreaChart,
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
import { CHART_COLORS, suggestIterTicks, tightIterDomain } from "@/lib/axis";
import type { PerSeedRun } from "@/lib/types";

interface Props {
  runs: PerSeedRun[];
  /** For overlay mode (compare view), pass a second run set. */
  runsB?: PerSeedRun[];
  totalIters: number;
  step?: number;
  labelA?: string;
  labelB?: string;
  /** Display as fraction (0–1) instead of absolute counts. */
  asFraction?: boolean;
  /**
   * Single-run mode: fan one curve out per strategy instead of a single
   * aggregate curve. Ignored when runsB is set (compare view stays A vs B).
   */
  byStrategy?: boolean;
}

type Datum = {
  iter: number;
  [k: string]: number;
};

function eventIter(r: PerSeedRun, totalIters: number): number | null {
  if (r.converged_at_iter != null) return r.converged_at_iter;
  if (r.fit_success && r.hardening_iter != null) return totalIters;
  return null;
}

function buildCdf(runs: PerSeedRun[], totalIters: number, step: number): { iter: number; n: number }[] {
  const events: number[] = [];
  for (const r of runs) {
    const ev = eventIter(r, totalIters);
    if (ev != null) events.push(ev);
  }
  events.sort((a, b) => a - b);
  const points: { iter: number; n: number }[] = [];
  let idx = 0;
  for (let k = 0; k <= totalIters; k += step) {
    while (idx < events.length && events[idx] <= k) idx += 1;
    points.push({ iter: k, n: idx });
  }
  if (points[points.length - 1].iter < totalIters) {
    points.push({ iter: totalIters, n: events.length });
  }
  return points;
}

export function CumulativeConvergence({
  runs,
  runsB,
  totalIters,
  step = 100,
  labelA = "A",
  labelB = "B",
  asFraction = false,
  byStrategy = false,
}: Props) {
  // Collect all event iters for x-domain tightening.
  const allEvents: number[] = [];
  for (const r of runs) {
    const ev = eventIter(r, totalIters);
    if (ev != null) allEvents.push(ev);
  }
  if (runsB) {
    for (const r of runsB) {
      const ev = eventIter(r, totalIters);
      if (ev != null) allEvents.push(ev);
    }
  }
  const xDomain = tightIterDomain(allEvents, totalIters);
  const xTicks = suggestIterTicks(xDomain);

  // Per-strategy mode overrides A/B mode.
  if (byStrategy && !runsB) {
    const strategies = Array.from(new Set(runs.map((r) => r.strategy))).sort();
    const cdfs = strategies.map((s) => ({
      strategy: s,
      cdf: buildCdf(runs.filter((r) => r.strategy === s), totalIters, step),
      total: runs.filter((r) => r.strategy === s).length,
    }));
    const map = new Map<number, Datum>();
    for (const { strategy, cdf, total } of cdfs) {
      const denom = asFraction ? Math.max(1, total) : 1;
      for (const p of cdf) {
        const d = map.get(p.iter) ?? { iter: p.iter };
        d[strategy] = p.n / denom;
        map.set(p.iter, d);
      }
    }
    // Drop points outside the tightened domain so Recharts can't
    // auto-extend the x-axis back to iter=0 to fit them. We seed a
    // boundary point at the domain start (carrying the running counts)
    // so step lines render correctly from the left edge.
    const allSorted = Array.from(map.values()).sort((a, b) => a.iter - b.iter);
    const data = allSorted.filter((d) => d.iter >= xDomain[0]);

    const chartConfig: ChartConfig = {};
    strategies.forEach((s, i) => {
      chartConfig[s] = { label: s, color: CHART_COLORS[i % CHART_COLORS.length] };
    });

    return (
      <ChartContainer config={chartConfig} className="h-64 w-full">
        <LineChart data={data} accessibilityLayer margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <Legend
            verticalAlign="top"
            align="right"
            height={20}
            iconSize={10}
            wrapperStyle={{ fontSize: 12 }}
          />
          <XAxis
            dataKey="iter"
            tickLine={false}
            fontSize={12}
            type="number"
            domain={xDomain}
            ticks={xTicks}
            allowDataOverflow
            label={{ value: "iter", position: "insideBottom", offset: -2, fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            fontSize={12}
            width={40}
            domain={asFraction ? [0, 1] : [0, "auto"]}
            tickFormatter={asFraction ? (v) => `${Math.round((v as number) * 100)}%` : undefined}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          {strategies.map((s) => (
            <Line
              key={s}
              dataKey={s}
              type="stepAfter"
              stroke={`var(--color-${s})`}
              strokeWidth={2}
              dot={false}
            />
          ))}
        </LineChart>
      </ChartContainer>
    );
  }

  const cdfA = buildCdf(runs, totalIters, step);
  const cdfB = runsB ? buildCdf(runsB, totalIters, step) : null;
  const denomA = asFraction ? Math.max(1, runs.length) : 1;
  const denomB = asFraction ? Math.max(1, (runsB ?? []).length) : 1;

  const map = new Map<number, Datum>();
  for (const p of cdfA) {
    map.set(p.iter, { iter: p.iter, [labelA]: p.n / denomA });
  }
  if (cdfB) {
    for (const p of cdfB) {
      const d = map.get(p.iter) ?? { iter: p.iter };
      d[labelB] = p.n / denomB;
      map.set(p.iter, d);
    }
  }
  const data = Array.from(map.values()).sort((a, b) => a.iter - b.iter);

  const chartConfig: ChartConfig = {
    [labelA]: {
      label: labelA,
      color: cdfB ? "var(--compare-a)" : "var(--chart-1)",
    },
    ...(cdfB ? { [labelB]: { label: labelB, color: "var(--compare-b)" } } : {}),
  };

  if (cdfB) {
    return (
      <ChartContainer config={chartConfig} className="h-64 w-full">
        <LineChart data={data} accessibilityLayer>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="iter"
            tickLine={false}
            fontSize={12}
            type="number"
            domain={xDomain}
            ticks={xTicks}
            allowDataOverflow
            label={{ value: "iter", position: "insideBottom", offset: -2, fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            fontSize={12}
            width={40}
            domain={asFraction ? [0, 1] : [0, "auto"]}
            tickFormatter={asFraction ? (v) => `${Math.round((v as number) * 100)}%` : undefined}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Line
            dataKey={labelA}
            type="stepAfter"
            stroke={`var(--color-${labelA})`}
            strokeWidth={2}
            dot={false}
          />
          <Line
            dataKey={labelB}
            type="stepAfter"
            stroke={`var(--color-${labelB})`}
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ChartContainer>
    );
  }
  return (
    <ChartContainer config={chartConfig} className="h-64 w-full">
      <AreaChart data={data} accessibilityLayer>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="iter"
          tickLine={false}
          fontSize={12}
          type="number"
          domain={xDomain}
          label={{ value: "iter", position: "insideBottom", offset: -2, fontSize: 11 }}
        />
        <YAxis
          tickLine={false}
          fontSize={12}
          width={40}
          domain={asFraction ? [0, 1] : [0, "auto"]}
          tickFormatter={asFraction ? (v) => `${Math.round((v as number) * 100)}%` : undefined}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Area
          dataKey={labelA}
          type="stepAfter"
          stroke={`var(--color-${labelA})`}
          fill={`var(--color-${labelA})`}
          fillOpacity={0.2}
          strokeWidth={2}
        />
      </AreaChart>
    </ChartContainer>
  );
}
