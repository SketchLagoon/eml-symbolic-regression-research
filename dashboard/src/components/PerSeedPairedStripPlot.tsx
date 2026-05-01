"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  Customized,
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

interface Props {
  runsA: PerSeedRun[];
  runsB: PerSeedRun[];
  fitSuccessThr: number;
  labelA?: string;
  labelB?: string;
  /** Click handler — when set, dots get hover affordance and click opens
   *  a drilldown for the selected (seed, strategy) tuple. The `side`
   *  argument tells the caller whether the user clicked on the A or B
   *  series, so the drilldown's "compare picker" can offer same-side
   *  candidates. */
  onSelect?: (run: PerSeedRun, side: "A" | "B") => void;
}

interface Point {
  x: number;
  y: number;
  seed: number;
  strategy: string;
  snap_rmse: number;
  fit: boolean;
  side: "A" | "B";
}

interface Pair {
  xA: number;
  yA: number;
  xB: number;
  yB: number;
  aFit: boolean;
  bFit: boolean;
  seed: number;
  strategy: string;
}

/** Deterministic per-seed micro-jitter so lines don't all overlap. */
function jitter(seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  return ((h % 10000) / 10000 - 0.5) * 0.16;
}

function logSafe(x: number): number {
  return Number.isFinite(x) && x > 0 ? Math.log10(x) : 0.5;
}

interface CustomizedRenderProps {
  xAxisMap?: Record<string, { scale: (v: number) => number }>;
  yAxisMap?: Record<string, { scale: (v: number) => number }>;
}

function PairLines({ pairs }: { pairs: Pair[] }) {
  return (
    <Customized
      component={(props: unknown) => {
        const p = props as CustomizedRenderProps;
        const xAxes = Object.values(p.xAxisMap ?? {});
        const yAxes = Object.values(p.yAxisMap ?? {});
        if (xAxes.length === 0 || yAxes.length === 0) return null;
        const xScale = xAxes[0].scale;
        const yScale = yAxes[0].scale;
        return (
          <g pointerEvents="none">
            {pairs.map((pair, i) => {
              const flippedAtoNoFit = pair.aFit && !pair.bFit;
              const flippedNoToFit = !pair.aFit && pair.bFit;
              const flipped = flippedAtoNoFit || flippedNoToFit;
              // Use the actual A/B compare colors for flips so the line
              // visually inherits its endpoint color. Improvement (no-fit→fit
              // toward B) takes B's color; regression (fit→no-fit toward A)
              // shows in destructive red.
              const color = flippedAtoNoFit
                ? "var(--destructive)"
                : flippedNoToFit
                ? "var(--compare-b)"
                : "var(--muted-foreground)";
              const opacity = flipped ? 0.75 : 0.12;
              const strokeWidth = flipped ? 1.4 : 0.8;
              return (
                <line
                  key={i}
                  x1={xScale(pair.xA)}
                  y1={yScale(pair.yA)}
                  x2={xScale(pair.xB)}
                  y2={yScale(pair.yB)}
                  stroke={color}
                  strokeOpacity={opacity}
                  strokeWidth={strokeWidth}
                />
              );
            })}
          </g>
        );
      }}
    />
  );
}

/**
 * Paired strip plot. For each (seed, strategy) tuple shared between runs A
 * and B, draws two dots (A on the left half of the strategy lane, B on the
 * right) connected by a line. Line color encodes flip status:
 *   - red: succeeded in A, failed in B (regression)
 *   - chart-1: failed in A, succeeded in B (improvement)
 *   - faint grey: same fit status in both (no flip)
 *
 * Distribution shifts show as vertical drift in the line bundle. Bit-exact
 * reproducibility runs (e.g. d4 baseline vs d4 run-2) produce perfectly
 * horizontal lines — visual confirmation that ablation produces a flat
 * field.
 */
export function PerSeedPairedStripPlot({
  runsA,
  runsB,
  fitSuccessThr,
  labelA = "A",
  labelB = "B",
  onSelect,
}: Props) {
  const strategies = useMemo(
    () =>
      Array.from(
        new Set([
          ...runsA.map((r) => r.strategy),
          ...runsB.map((r) => r.strategy),
        ]),
      ).sort(),
    [runsA, runsB],
  );

  // (Compressor is set up below — see the y-axis useMemo. Points use its
  // transform so dots and pair-lines all live in compressed log space.
  // pairLookup is built AFTER `pairs` is computed, further down.)

  const chartConfig: ChartConfig = {
    [labelA]: { label: labelA, color: "var(--compare-a)" },
    [labelB]: { label: labelB, color: "var(--compare-b)" },
  };

  // Auto-tighten the y-domain to the union of both runs' data (with the
  // fit threshold pulled in so the reference line is always visible),
  // then run it through the bimodal-gap compressor so empty decades
  // between the fit cluster and no-fit cluster don't waste vertical
  // space. Same treatment as the single-run strip plot for consistency.
  const thrLog = Math.log10(fitSuccessThr);
  const compressor = useMemo(() => {
    const positives: number[] = [];
    for (const r of [...runsA, ...runsB]) {
      const v = r.snap_rmse;
      if (Number.isFinite(v) && v > 0) positives.push(v);
    }
    const [lo, hi] = tightLogDomain([...positives, fitSuccessThr], {
      padDecades: 0.5,
      floorLog: -18,
      ceilLog: 1,
    });
    const yLoLocal = Math.log10(lo);
    const yHiLocal = Math.log10(hi);
    const sentinelRaw = yHiLocal - 0.05 * (yHiLocal - yLoLocal);
    const seriesLogs = positives.map((v) => Math.log10(v));
    const haveSentinels =
      runsA.some((r) => !Number.isFinite(r.snap_rmse) || r.snap_rmse <= 0) ||
      runsB.some((r) => !Number.isFinite(r.snap_rmse) || r.snap_rmse <= 0);
    if (haveSentinels) seriesLogs.push(sentinelRaw);
    return compressLogAxis(seriesLogs, [yLoLocal, yHiLocal], {
      minGapDecades: 4,
      compressedGapDecades: 0.6,
      extraTicks: [thrLog],
    });
  }, [runsA, runsB, fitSuccessThr, thrLog]);
  const yTicks = compressor.ticks.map((t) => t.transformed);
  const yLabelByTransformed = new Map(
    compressor.ticks.map((t) => [t.transformed, t.value]),
  );
  const thrTransformed = compressor.transform(thrLog);
  const sentinelTransformed = compressor.transform(
    compressor.domainTransformed[1] - 0.001, // top of visible range
  );

  // Build points (in compressed log space). logSafe maps non-finite values
  // to a sentinel near the chart top before transformation.
  const { aPoints, bPoints, pairs } = useMemo(() => {
    const transform = (v: number) =>
      Number.isFinite(v) && v > 0
        ? compressor.transform(Math.log10(v))
        : sentinelTransformed;
    const aMap = new Map<string, PerSeedRun>();
    const bMap = new Map<string, PerSeedRun>();
    for (const r of runsA) aMap.set(`${r.seed}|${r.strategy}`, r);
    for (const r of runsB) bMap.set(`${r.seed}|${r.strategy}`, r);

    const aPts: Point[] = [];
    const bPts: Point[] = [];
    const ps: Pair[] = [];
    const allKeys = new Set<string>([...aMap.keys(), ...bMap.keys()]);
    for (const key of allKeys) {
      const a = aMap.get(key);
      const b = bMap.get(key);
      const sample = a ?? b;
      if (!sample) continue;
      const sIdx = strategies.indexOf(sample.strategy);
      if (sIdx < 0) continue;
      const j = jitter(sample.seed);
      const xA = sIdx - 0.2 + j;
      const xB = sIdx + 0.2 + j;
      if (a) {
        aPts.push({
          x: xA,
          y: transform(a.snap_rmse),
          seed: a.seed,
          strategy: a.strategy,
          snap_rmse: a.snap_rmse,
          fit: a.fit_success,
          side: "A",
        });
      }
      if (b) {
        bPts.push({
          x: xB,
          y: transform(b.snap_rmse),
          seed: b.seed,
          strategy: b.strategy,
          snap_rmse: b.snap_rmse,
          fit: b.fit_success,
          side: "B",
        });
      }
      if (a && b) {
        ps.push({
          xA,
          yA: transform(a.snap_rmse),
          xB,
          yB: transform(b.snap_rmse),
          aFit: a.fit_success,
          bFit: b.fit_success,
          seed: a.seed,
          strategy: a.strategy,
        });
      }
    }
    return { aPoints: aPts, bPoints: bPts, pairs: ps };
  }, [runsA, runsB, strategies, compressor, sentinelTransformed]);

  // Lookup keyed by (seed|strategy) so the tooltip can show A, B, and the
  // delta together when a single dot is hovered. Built after the points
  // useMemo since it depends on the freshly-computed pairs.
  const pairLookup = useMemo(() => {
    const m = new Map<string, Pair>();
    for (const p of pairs) m.set(`${p.seed}|${p.strategy}`, p);
    return m;
  }, [pairs]);

  // Format x ticks as strategy names
  return (
    <ChartContainer config={chartConfig} className="h-96 w-full">
      <ScatterChart accessibilityLayer margin={{ top: 8, right: 16, bottom: 32, left: 16 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis
          type="number"
          dataKey="x"
          domain={[-0.5, strategies.length - 0.5]}
          ticks={strategies.map((_, i) => i)}
          tickFormatter={(v) => strategies[Math.round(v as number)] ?? ""}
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
        <ZAxis range={[24, 24]} />
        <ChartTooltip
          cursor={{ strokeDasharray: "3 3" }}
          content={
            <ChartTooltipContent
              labelKey="strategy"
              formatter={(_v, _name, item) => {
                const p = item.payload as Point;
                const pair = pairLookup.get(`${p.seed}|${p.strategy}`);
                if (pair) {
                  // Both runs have this tuple — show the paired view.
                  const aRmse = Math.pow(10, pair.yA);
                  const bRmse = Math.pow(10, pair.yB);
                  const delta = pair.bFit !== pair.aFit
                    ? pair.aFit && !pair.bFit
                      ? "regressed"
                      : "improved"
                    : "no flip";
                  const deltaColor = pair.aFit && !pair.bFit
                    ? "text-destructive"
                    : !pair.aFit && pair.bFit
                    ? "text-[var(--compare-b)]"
                    : "text-muted-foreground";
                  return (
                    <div className="font-mono space-y-0.5">
                      <div className="text-foreground font-semibold">
                        seed {p.seed} · {p.strategy}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-block w-2 h-2 rounded-full" style={{ background: "var(--compare-a)" }} />
                        <span>{labelA}: {aRmse.toExponential(2)}</span>
                        {pair.aFit && <span className="text-xs text-muted-foreground">fit</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-block w-2 h-2 rounded-full" style={{ background: "var(--compare-b)" }} />
                        <span>{labelB}: {bRmse.toExponential(2)}</span>
                        {pair.bFit && <span className="text-xs text-muted-foreground">fit</span>}
                      </div>
                      <div className={"text-xs " + deltaColor}>{delta}</div>
                    </div>
                  );
                }
                // Tuple only present in one run.
                return (
                  <span className="font-mono">
                    {p.side} · seed {p.seed} ({p.strategy}) · rmse{" "}
                    {p.snap_rmse?.toExponential(2)}{" "}
                    <span className="text-muted-foreground text-xs">
                      (only in {p.side})
                    </span>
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
        {/* Vertical strategy separators */}
        {strategies.slice(1).map((_, i) => (
          <ReferenceLine
            key={i}
            x={i + 0.5}
            stroke="var(--border)"
            strokeOpacity={0.5}
          />
        ))}
        {/* Pair-connecting lines render BEFORE scatters so dots land on top */}
        <PairLines pairs={pairs} />
        <Scatter
          name={labelA}
          data={aPoints}
          fill={`var(--color-${labelA})`}
          fillOpacity={0.85}
          onClick={
            onSelect
              ? (p: { payload?: Point }) => {
                  const point = p.payload;
                  if (!point) return;
                  const r = runsA.find(
                    (x) => x.seed === point.seed && x.strategy === point.strategy,
                  );
                  if (r) onSelect(r, "A");
                }
              : undefined
          }
          style={onSelect ? { cursor: "pointer" } : undefined}
        />
        <Scatter
          name={labelB}
          data={bPoints}
          fill={`var(--color-${labelB})`}
          fillOpacity={0.85}
          onClick={
            onSelect
              ? (p: { payload?: Point }) => {
                  const point = p.payload;
                  if (!point) return;
                  const r = runsB.find(
                    (x) => x.seed === point.seed && x.strategy === point.strategy,
                  );
                  if (r) onSelect(r, "B");
                }
              : undefined
          }
          style={onSelect ? { cursor: "pointer" } : undefined}
        />
      </ScatterChart>
    </ChartContainer>
  );
}
