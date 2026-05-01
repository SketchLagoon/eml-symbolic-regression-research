"use client";

import {
  CartesianGrid,
  Legend,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  CHART_COLORS,
  suggestIterTicks,
  tightIterDomain,
  tightLogDomain,
} from "@/lib/axis";
import type { PerSeedRun } from "@/lib/types";

interface Props {
  runs: PerSeedRun[];
  totalIters: number;
}

/**
 * Scatter: when a seed entered hardening (x) vs final snap_rmse (y, log).
 * Color by strategy. Reveals whether seeds that hardened earlier reach
 * better final snap_rmse, and whether failure modes cluster.
 *
 * Only includes seeds with hardening_iter set and finite snap_rmse.
 */
export function SnapVsHardeningScatter({ runs, totalIters }: Props) {
  const strategies = Array.from(new Set(runs.map((r) => r.strategy))).sort();

  const chartConfig: ChartConfig = {};
  strategies.forEach((s, i) => {
    chartConfig[s] = { label: s, color: CHART_COLORS[i % CHART_COLORS.length] };
  });

  // Build per-strategy series. Y is log-transformed so we can plot on linear axis
  // with formatted ticks, since Recharts log scale is flaky for some configs.
  const series = strategies.map((s) => ({
    name: s,
    data: runs
      .filter((r) => r.strategy === s)
      .filter(
        (r) =>
          r.hardening_iter != null && Number.isFinite(r.snap_rmse) && r.snap_rmse > 0,
      )
      .map((r) => ({
        x: r.hardening_iter as number,
        y: Math.log10(r.snap_rmse),
        seed: r.seed,
        snap_rmse: r.snap_rmse,
      })),
  }));

  const allPoints = series.flatMap((s) => s.data);
  const xDomain = tightIterDomain(allPoints.map((p) => p.x), totalIters);
  const xTicks = suggestIterTicks(xDomain);
  const yLogDomain = tightLogDomain(
    allPoints.map((p) => p.snap_rmse),
    { padDecades: 0.5, floorLog: -18, ceilLog: 1 },
  );
  const yDomainLog: [number, number] = [
    Math.log10(yLogDomain[0]),
    Math.log10(yLogDomain[1]),
  ];
  // Integer-decade ticks so we never get duplicate labels from fractional
  // tick positions rounding to the same exponent.
  const yTicks: number[] = [];
  for (let v = Math.ceil(yDomainLog[0]); v <= Math.floor(yDomainLog[1]); v += 1) {
    yTicks.push(v);
  }

  return (
    <ChartContainer config={chartConfig} className="h-72 w-full">
      <ScatterChart accessibilityLayer margin={{ top: 8, right: 16, bottom: 24, left: 16 }}>
        <Legend
          verticalAlign="top"
          align="right"
          height={20}
          iconSize={10}
          wrapperStyle={{ fontSize: 12 }}
        />
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          type="number"
          dataKey="x"
          name="hardening_iter"
          fontSize={12}
          tickLine={false}
          domain={xDomain}
          ticks={xTicks}
          allowDataOverflow
          label={{ value: "hardening_iter", position: "insideBottom", offset: -8, fontSize: 11 }}
        />
        <YAxis
          type="number"
          dataKey="y"
          name="log10(snap_rmse)"
          fontSize={12}
          tickLine={false}
          width={48}
          domain={yDomainLog}
          ticks={yTicks.length >= 2 ? yTicks : undefined}
          tickFormatter={(v) => `1e${Math.round(v as number)}`}
        />
        <ZAxis range={[24, 24]} />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelKey="name"
              formatter={(_v, name, item) => {
                const p = item.payload as {
                  x?: number;
                  seed?: number;
                  snap_rmse?: number;
                };
                return (
                  <span className="font-mono">
                    seed {p.seed} · iter {p.x} · rmse {p.snap_rmse?.toExponential(2)}
                  </span>
                );
              }}
            />
          }
          cursor={{ strokeDasharray: "3 3" }}
        />
        {series.map((s) => (
          <Scatter
            key={s.name}
            name={s.name}
            data={s.data}
            fill={`var(--color-${s.name})`}
            fillOpacity={0.6}
          />
        ))}
      </ScatterChart>
    </ChartContainer>
  );
}
