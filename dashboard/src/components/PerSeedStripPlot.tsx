"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  ReferenceArea,
  ReferenceLine,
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
import { compressLogAxis, tightLogDomain } from "@/lib/axis";
import type { PerSeedRun } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  runs: PerSeedRun[];
  fitSuccessThr: number;
  /** Optional click handler — when set, dots get hover affordance and click
   *  opens a drilldown panel for the selected (seed, strategy) tuple. */
  onSelect?: (run: PerSeedRun) => void;
}

/** Deterministic per-seed jitter in [-1, 1]. Same seed → same x offset. */
function jitterUnit(seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  return ((h % 10000) / 10000 - 0.5) * 2;
}

/**
 * Strip plot: one dot per (seed, strategy). x = strategy lane (with jitter),
 * y = log10(snap_rmse). Color = fit / no-fit.
 *
 * Strategy selector above the chart lets users zoom into one strategy at a
 * time — single-strategy mode uses a wider jitter range and bigger dots so
 * each dot is distinct and clickable. "All" preserves the cross-strategy
 * pattern view.
 */
export function PerSeedStripPlot({ runs, fitSuccessThr, onSelect }: Props) {
  const strategies = useMemo(
    () => Array.from(new Set(runs.map((r) => r.strategy))).sort(),
    [runs],
  );
  const [selectedStrategy, setSelectedStrategy] = useState<string>("all");
  const isSingle = selectedStrategy !== "all";

  // Filter runs to selected strategy (or all). The y-domain stays computed
  // from the *visible* set so a single-strategy view tightens to its own data.
  const visibleRuns = useMemo(
    () => (isSingle ? runs.filter((r) => r.strategy === selectedStrategy) : runs),
    [runs, isSingle, selectedStrategy],
  );

  // Auto-tight y-domain: floor and ceil to nearest powers of 10 around the
  // data, including the fit-success threshold so the reference line is always
  // visible. Non-finite snap_rmse are pinned at the ceiling sentinel.
  const yDomainLog = useMemo(() => {
    const positives = visibleRuns
      .map((r) => r.snap_rmse)
      .filter((v) => Number.isFinite(v) && v > 0);
    const [lo, hi] = tightLogDomain([...positives, fitSuccessThr], {
      padDecades: 0.5,
      floorLog: -18,
      ceilLog: 1,
    });
    return [Math.log10(lo), Math.log10(hi)] as [number, number];
  }, [visibleRuns, fitSuccessThr]);
  const [yLo, yHi] = yDomainLog;
  const ySentinel = yHi - 0.05 * (yHi - yLo);

  // Compressor: detects bimodal distributions with a wide empty middle and
  // collapses that empty band to a fixed visual height. fit_thr is added as
  // an extraTick so it's included even when the threshold itself sits inside
  // the compressed gap.
  const thrLog = Math.log10(fitSuccessThr);
  const compressor = useMemo(() => {
    const allLogValues = visibleRuns
      .map((r) =>
        Number.isFinite(r.snap_rmse) && r.snap_rmse > 0
          ? Math.log10(r.snap_rmse)
          : ySentinel,
      );
    return compressLogAxis(allLogValues, [yLo, yHi], {
      minGapDecades: 4,
      // Tight visual height for the compressed band — just enough room
      // for the threshold line label and the "≈ collapsed" annotation,
      // no more. Matches the user's pushback that the band was hogging
      // vertical real estate.
      compressedGapDecades: 0.6,
      extraTicks: [thrLog],
    });
  }, [visibleRuns, yLo, yHi, ySentinel, thrLog]);

  // Jitter half-width in lane units. With many strategies sharing the
  // x-axis we keep dots well within their lane (0.18); in single-strategy
  // mode we spread to 0.4 to give ~80% of the width to 200 dots.
  const jitterHalf = isSingle ? 0.4 : 0.18;

  // Lane positions: in single-strategy mode the lane is centered at 0.
  // In multi mode each strategy occupies its sorted index.
  const laneIndex = (strategy: string): number => {
    if (isSingle) return 0;
    return strategies.indexOf(strategy);
  };

  // Pre-bucket by fit / no-fit to render two Scatter series with distinct
  // colors. y is *transformed* through the compressor before passing to
  // Recharts; tick labels and the threshold reference line are transformed
  // identically below.
  const { fitSeries, noFitSeries } = useMemo(() => {
    const fit: { x: number; y: number; seed: number; strategy: string; snap_rmse: number }[] = [];
    const noFit: typeof fit = [];
    for (const r of visibleRuns) {
      const idx = laneIndex(r.strategy);
      if (idx < 0) continue;
      const yRaw =
        Number.isFinite(r.snap_rmse) && r.snap_rmse > 0
          ? Math.log10(r.snap_rmse)
          : ySentinel;
      const point = {
        x: idx + jitterUnit(r.seed) * jitterHalf,
        y: compressor.transform(yRaw),
        seed: r.seed,
        strategy: r.strategy,
        snap_rmse: r.snap_rmse,
      };
      (r.fit_success ? fit : noFit).push(point);
    }
    return { fitSeries: fit, noFitSeries: noFit };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleRuns, ySentinel, isSingle, compressor]);

  const chartConfig: ChartConfig = {
    fit: { label: "fit", color: "var(--chart-1)" },
    no_fit: { label: "no fit", color: "var(--muted-foreground)" },
  };

  // Pre-compute transformed y-positions for the YAxis ticks, threshold
  // reference line, and the visual break-marker band.
  const yTicks = compressor.ticks.map((t) => t.transformed);
  const yLabelByTransformed = new Map(
    compressor.ticks.map((t) => [t.transformed, t.value]),
  );
  const thrTransformed = compressor.transform(thrLog);

  // Larger dots in single-strategy mode (fewer dots → more room → bigger
  // hover targets). ZAxis range is the size in px².
  const dotSize = isSingle ? 64 : 28;
  // Modestly taller chart in single-strategy mode. With axis compression
  // active the data clusters now occupy almost all the visible height, so
  // we don't need the extra-tall canvas the all-strategies view uses to
  // fit 4 lanes — h-96 (384px) gives clusters good vertical room without
  // empty padding above or below.
  const heightClass = isSingle ? "h-96" : "h-80";
  // X-axis domain follows lane count.
  const xDomain: [number, number] = isSingle
    ? [-0.5, 0.5]
    : [-0.5, strategies.length - 0.5];
  const xTicks = isSingle ? [0] : strategies.map((_, i) => i);
  const xLabels = isSingle ? [selectedStrategy] : strategies;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Strategy:</span>
        <div className="inline-flex rounded-md border bg-card overflow-hidden">
          <StrategyButton
            label="all"
            active={selectedStrategy === "all"}
            onClick={() => setSelectedStrategy("all")}
          />
          {strategies.map((s) => (
            <StrategyButton
              key={s}
              label={s}
              active={selectedStrategy === s}
              onClick={() => setSelectedStrategy(s)}
            />
          ))}
        </div>
        {isSingle && (
          <span className="text-xs text-muted-foreground ml-auto">
            {visibleRuns.length} seeds shown
          </span>
        )}
      </div>
      <ChartContainer config={chartConfig} className={cn(heightClass, "w-full")}>
        <ScatterChart accessibilityLayer margin={{ top: 8, right: 16, bottom: 28, left: 16 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <Legend
            verticalAlign="top"
            align="right"
            height={20}
            iconSize={10}
            wrapperStyle={{ fontSize: 12 }}
          />
          <XAxis
            type="number"
            dataKey="x"
            domain={xDomain}
            ticks={xTicks}
            tickFormatter={(v) => xLabels[Math.round(v as number)] ?? ""}
            tickLine={false}
            fontSize={13}
            interval={0}
          />
          <YAxis
            type="number"
            dataKey="y"
            domain={compressor.domainTransformed}
            ticks={yTicks}
            tickLine={false}
            fontSize={12}
            width={56}
            tickFormatter={(v) => {
              const orig = yLabelByTransformed.get(v as number);
              return orig != null ? `1e${Math.round(orig)}` : "";
            }}
            label={{
              value: "snap_rmse (log)",
              angle: -90,
              position: "insideLeft",
              style: { textAnchor: "middle", fontSize: 11 },
            }}
          />
          <ZAxis range={[dotSize, dotSize]} />
          <ChartTooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={
              <ChartTooltipContent
                labelKey="strategy"
                formatter={(_v, _name, item) => {
                  const p = item.payload as {
                    seed?: number;
                    strategy?: string;
                    snap_rmse?: number;
                  };
                  return (
                    <span className="font-mono">
                      seed {p.seed} ({p.strategy}) · rmse {p.snap_rmse?.toExponential(2)}
                    </span>
                  );
                }}
              />
            }
          />
          <ReferenceLine
            y={thrTransformed}
            stroke="var(--chart-1)"
            strokeDasharray="4 4"
            strokeOpacity={0.5}
            label={{
              value: `fit_thr (${fitSuccessThr.toExponential(0)})`,
              fontSize: 10,
              fill: "var(--muted-foreground)",
              position: "insideTopLeft",
            }}
          />
          {/* Visual indicator for the compressed gap: hatched band with a
              small label noting the empty decades the chart elided. */}
          {compressor.breakRange && compressor.rawGap && (
            <ReferenceArea
              y1={compressor.breakRange.lo}
              y2={compressor.breakRange.hi}
              stroke="var(--muted-foreground)"
              strokeOpacity={0.3}
              strokeDasharray="2 2"
              fill="var(--muted-foreground)"
              fillOpacity={0.06}
              label={{
                value: `≈ collapsed: 1e${compressor.rawGap.lo} – 1e${compressor.rawGap.hi}`,
                fontSize: 10,
                fill: "var(--muted-foreground)",
                position: "insideTopRight",
              }}
            />
          )}
          <Scatter
            name="no fit"
            data={noFitSeries}
            fill="var(--color-no_fit)"
            fillOpacity={isSingle ? 0.6 : 0.4}
            onClick={
              onSelect
                ? (p: { payload?: { seed?: number; strategy?: string } }) => {
                    const r = runs.find(
                      (x) =>
                        x.seed === p.payload?.seed &&
                        x.strategy === p.payload?.strategy,
                    );
                    if (r) onSelect(r);
                  }
                : undefined
            }
            style={onSelect ? { cursor: "pointer" } : undefined}
          />
          <Scatter
            name="fit"
            data={fitSeries}
            fill="var(--color-fit)"
            fillOpacity={0.85}
            onClick={
              onSelect
                ? (p: { payload?: { seed?: number; strategy?: string } }) => {
                    const r = runs.find(
                      (x) =>
                        x.seed === p.payload?.seed &&
                        x.strategy === p.payload?.strategy,
                    );
                    if (r) onSelect(r);
                  }
                : undefined
            }
            style={onSelect ? { cursor: "pointer" } : undefined}
          />
        </ScatterChart>
      </ChartContainer>
    </div>
  );
}

function StrategyButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-3 py-1.5 text-xs font-mono transition-colors border-r last:border-r-0 border-border",
        active
          ? "bg-foreground text-background"
          : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted",
      )}
    >
      {label}
    </button>
  );
}
