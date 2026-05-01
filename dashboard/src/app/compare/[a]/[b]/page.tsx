"use client";

import { use, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import {
  ChartBar,
  ChartLine,
  Clock,
  GitCompareArrows,
  Table2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ComparisonDeltaTable } from "@/components/ComparisonDeltaTable";
import { FlippedTuplesTable } from "@/components/FlippedTuplesTable";
import { DistributionHistogram } from "@/components/DistributionHistogram";
import { StrategyPairedBar } from "@/components/StrategyPairedBar";
import { CumulativeConvergence } from "@/components/CumulativeConvergence";
import { CanonicalTopologyComparisonCard } from "@/components/CanonicalTopologyComparisonCard";
import { ExportButton } from "@/components/ExportButton";
import { PerSeedPairedStripPlot } from "@/components/PerSeedPairedStripPlot";
import { SeedDrilldown } from "@/components/SeedDrilldown";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CompareSkeleton } from "@/components/skeletons";
import { Spinner } from "@/components/Spinner";
import useSWRImmutable from "swr/immutable";
import type { PerSeedRun, RunDetail } from "@/lib/types";
import { fmtDepth, fmtFitRatio, fmtWall } from "@/lib/format";
import type { ComparisonResult } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export default function ComparePage({
  params,
}: {
  params: Promise<{ a: string; b: string }>;
}) {
  const { a, b } = use(params);
  const aId = decodeURIComponent(a);
  const bId = decodeURIComponent(b);
  const url = `/api/compare?a=${encodeURIComponent(aId)}&b=${encodeURIComponent(bId)}`;
  const { data, error, isLoading } = useSWR<ComparisonResult>(url, fetcher);
  // Fetch per-run details separately so we can build per-seed convergence
  // curves. SWR dedupes if the user navigates from /runs/[id] to /compare.
  const { data: detailA } = useSWRImmutable<RunDetail>(
    `/api/runs/${encodeURIComponent(aId)}`,
    fetcher,
  );
  const { data: detailB } = useSWRImmutable<RunDetail>(
    `/api/runs/${encodeURIComponent(bId)}`,
    fetcher,
  );
  const reportRef = useRef<HTMLDivElement>(null);
  const [drilldown, setDrilldown] = useState<
    { run: PerSeedRun; side: "A" | "B" } | null
  >(null);

  if (isLoading) return <CompareSkeleton />;
  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Failed to load comparison.</AlertDescription>
      </Alert>
    );
  }

  const { run_a, run_b, config_match, per_strategy_delta, flipped_tuples,
    distribution_shifts, wall_seconds_delta } = data;

  const labelA = "A";
  const labelB = "B";

  const allFlippedSeen =
    flipped_tuples.a_only.length === 0 && flipped_tuples.b_only.length === 0;

  const exportStem = `compare_${aId.replace(/\//g, "_")}_vs_${bId.replace(/\//g, "_")}`;

  return (
    <div className="space-y-6">
      <div className="flex justify-end items-center gap-2" data-export-ignore>
        <ExportButton targetRef={reportRef} filenameStem={exportStem} />
        <Link href="/">
          <Button variant="outline">← All runs</Button>
        </Link>
      </div>
      <div ref={reportRef} className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-3 flex-wrap">
          <GitCompareArrows className="h-7 w-7 text-foreground shrink-0" aria-hidden="true" />
          <h1>Run comparison</h1>
        </div>
        <div className="text-sm text-muted-foreground font-mono">
          <span className="text-[var(--compare-a)]">A</span> {run_a.display_name}{" "}
          <span className="text-muted-foreground/60">vs</span>{" "}
          <span className="text-[var(--compare-b)]">B</span> {run_b.display_name}
        </div>
      </div>

      {!config_match && (
        <Alert variant="destructive">
          <AlertTitle>Configuration mismatch</AlertTitle>
          <AlertDescription>
            The two runs differ in depth or target_fn. Per-strategy comparisons
            are still computed but may not be meaningful.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <RunHeaderCard
          label={`A · ${labelA}`}
          run={run_a}
          accentClass="text-[var(--compare-a)]"
          ringClass="ring-1 ring-[var(--compare-a)]/30"
        />
        <RunHeaderCard
          label={`B · ${labelB}`}
          run={run_b}
          accentClass="text-[var(--compare-b)]"
          ringClass="ring-1 ring-[var(--compare-b)]/30"
        />
      </div>

      {detailA && detailB && (
        <CanonicalTopologyComparisonCard
          runsA={detailA.runs}
          runsB={detailB.runs}
          labelA={labelA}
          labelB={labelB}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
              Per-strategy delta
            </CardTitle>
            <CardDescription>
              Two-proportion z-test, * marks p &lt; 0.05.
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  Per-strategy fit-rate difference (B − A) in percentage
                  points. The asterisk (*) marks rows where a two-proportion
                  z-test rejects the null at p &lt; 0.05 — i.e. the gap is
                  unlikely to be sampling noise. Small absolute deltas can
                  still be significant on large seed counts; large deltas
                  on small counts may not be. Treat unmarked rows as
                  &quot;noise level&quot; differences regardless of sign.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ComparisonDeltaTable
              rows={per_strategy_delta}
              labelA={`${labelA} fit`}
              labelB={`${labelB} fit`}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
              Per-strategy fit count
            </CardTitle>
            <CardDescription>
              Side-by-side bars for each strategy. Same colors used in the
              distribution overlays.
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  Visual analog of the delta table — A&apos;s fit count next
                  to B&apos;s for every strategy. Useful for scanning which
                  strategies dominate vs which fail across both runs.
                  Identical bar heights mean the change between A and B had
                  no effect for that strategy; large gaps point to where
                  the change mattered most.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <StrategyPairedBar rows={per_strategy_delta} labelA={labelA} labelB={labelB} />
          </CardContent>
        </Card>
      </div>

      {detailA && detailB && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ChartLine className="h-4 w-4 shrink-0" aria-hidden="true" />
              Cumulative convergence
            </CardTitle>
            <CardDescription>
              How many seeds reached terminal state by each iter. Step curves;
              steeper = faster convergence; higher final value = more seeds
              converged.
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  Compare convergence dynamics, not just final outcomes. A
                  curve that climbs earlier means seeds reach terminal state
                  faster — a useful win even if the final fit count is
                  similar. Y is fraction (0–100%) so different campaign
                  sizes are still comparable. If A and B overlap exactly,
                  the change between them didn&apos;t affect convergence
                  speed.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <CumulativeConvergence
              runs={detailA.runs}
              runsB={detailB.runs}
              totalIters={Math.max(
                detailA.search_iters + detailA.hardening_iters,
                detailB.search_iters + detailB.hardening_iters,
              )}
              labelA={labelA}
              labelB={labelB}
              asFraction
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Table2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Per-seed comparison
          </CardTitle>
          <CardDescription>
            {flipped_tuples.common_fits} tuples succeeded in both runs ·{" "}
            {flipped_tuples.a_only.length} only-in-A · {flipped_tuples.b_only.length}{" "}
            only-in-B.
            {allFlippedSeen && " No flips: identical fit-success sets."}
          </CardDescription>
          <CardAction>
            <InfoTooltip>
              <p>
                The most direct A-vs-B view. &quot;Flipped&quot; tuples are
                seeds that fit in one run but not the other — those are the
                seeds where the change between A and B mattered. Bit-exact
                runs produce zero flips. The plot view shows direction (red
                = regression, green = improvement) per strategy lane; the
                table view lists each flipped seed for further inspection.
              </p>
            </InfoTooltip>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="plot">
            <TabsList className="mb-4">
              <TabsTrigger value="plot">Plot</TabsTrigger>
              <TabsTrigger value="table">Tables</TabsTrigger>
            </TabsList>
            <TabsContent value="plot" className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Per-strategy lanes; A on the left half, B on the right. Lines
                connect each (seed, strategy) tuple. <span className="text-destructive">Red</span>{" "}
                = succeeded in A but failed in B (regression). <span style={{ color: "var(--chart-1)" }}>Green</span>{" "}
                = failed in A, succeeded in B (improvement). Faint grey = no flip.
                Bit-exact runs produce perfectly horizontal lines.
              </p>
              {detailA && detailB ? (
                <PerSeedPairedStripPlot
                  runsA={detailA.runs}
                  runsB={detailB.runs}
                  fitSuccessThr={1e-6}
                  labelA={labelA}
                  labelB={labelB}
                  onSelect={(run, side) => setDrilldown({ run, side })}
                />
              ) : (
                <div className="flex items-center justify-center h-96">
                  <Spinner label="Loading per-seed data…" />
                </div>
              )}
            </TabsContent>
            <TabsContent value="table">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-sm font-semibold mb-2">
                    Succeeded only in A ({flipped_tuples.a_only.length})
                  </h3>
                  <FlippedTuplesTable
                    rows={flipped_tuples.a_only}
                    emptyText="No A-only successes."
                  />
                </div>
                <div>
                  <h3 className="text-sm font-semibold mb-2">
                    Succeeded only in B ({flipped_tuples.b_only.length})
                  </h3>
                  <FlippedTuplesTable
                    rows={flipped_tuples.b_only}
                    emptyText="No B-only successes."
                  />
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
              snap_rmse (fit seeds)
            </CardTitle>
            <CardAction>
              <InfoTooltip>
                <p>
                  Overlay of A&apos;s and B&apos;s post-snap RMSE
                  distributions for fit-success seeds, log scale. A shift
                  toward smaller values means tighter fits; a wider spread
                  means more variance in fit quality. Histogram shape often
                  shows whether the change between A and B compressed the
                  distribution to the precision floor or just shifted its
                  mass.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            {distribution_shifts.snap_rmse_a.length === 0 &&
            distribution_shifts.snap_rmse_b.length === 0 ? (
              <p className="text-sm text-muted-foreground">No fit seeds.</p>
            ) : (
              <DistributionHistogram
                a={distribution_shifts.snap_rmse_a}
                b={distribution_shifts.snap_rmse_b}
                bins={20}
                scale="log"
                labelA={labelA}
                labelB={labelB}
                xLabel="snap_rmse"
              />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
              hardening_iter
            </CardTitle>
            <CardAction>
              <InfoTooltip>
                <p>
                  Overlay of A and B hardening_iter distributions — when
                  seeds in each run committed to a topology. Earlier mass
                  on B vs A means B hardens faster. Bimodal patterns that
                  shift between runs suggest the change affects different
                  seed populations differently (e.g. one basin tightened,
                  another stayed slow).
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <DistributionHistogram
              a={distribution_shifts.hardening_iter_a}
              b={distribution_shifts.hardening_iter_b}
              bins={20}
              scale="linear"
              labelA={labelA}
              labelB={labelB}
              xLabel="iter"
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
              nan_restarts
            </CardTitle>
            <CardAction>
              <InfoTooltip>
                <p>
                  Overlay of NaN-restart counts. A taller bar at zero means
                  more numerically clean seeds; a longer right tail means
                  more seeds needed multiple restarts. Use to confirm a
                  numerical-stability change between runs (e.g. tighter
                  EML clamp, gradient clipping) actually moved the
                  distribution.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <DistributionHistogram
              a={distribution_shifts.nan_restarts_a}
              b={distribution_shifts.nan_restarts_b}
              bins={20}
              scale="linear"
              labelA={labelA}
              labelB={labelB}
              xLabel="restarts"
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            Wall time
          </CardTitle>
          <CardAction>
            <InfoTooltip>
              <p>
                End-to-end wall time per run (parsed from stdout log).
                Δ (B − A) is positive when B is slower, negative when
                faster. Shown to monitor regressions from optimizer or
                grad-norm changes; a meaningful jump with the same
                campaign shape suggests the change had compute cost.
              </p>
            </InfoTooltip>
          </CardAction>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">A</div>
              <div className="font-mono tabular-nums">{fmtWall(run_a.wall_seconds)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">B</div>
              <div className="font-mono tabular-nums">{fmtWall(run_b.wall_seconds)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Δ (B − A)</div>
              <div
                className={
                  "font-mono tabular-nums " +
                  (wall_seconds_delta == null
                    ? "text-muted-foreground"
                    : wall_seconds_delta > 0
                    ? "text-red-500"
                    : wall_seconds_delta < 0
                    ? "text-green-500"
                    : "text-muted-foreground")
                }
              >
                {wall_seconds_delta == null
                  ? "—"
                  : (wall_seconds_delta > 0 ? "+" : "") + fmtWall(Math.abs(wall_seconds_delta)) +
                    " " +
                    (wall_seconds_delta > 0 ? "slower" : wall_seconds_delta < 0 ? "faster" : "")}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      </div>

      <SeedDrilldown
        focused={drilldown?.run ?? null}
        // Compare-picker scope is the side the user clicked from. Mixing
        // A and B seeds in the picker would be confusing — the diff view
        // assumes both sides are conceptually the same campaign-axis.
        allRuns={
          drilldown
            ? drilldown.side === "A"
              ? detailA?.runs ?? []
              : detailB?.runs ?? []
            : []
        }
        fitSuccessThr={1e-6}
        onClose={() => setDrilldown(null)}
      />
    </div>
  );
}

function RunHeaderCard({
  label,
  run,
  accentClass,
  ringClass,
}: {
  label: string;
  run: ComparisonResult["run_a"];
  accentClass: string;
  ringClass?: string;
}) {
  return (
    <Card className={"card-hoverable " + (ringClass ?? "")}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className={`font-mono text-sm font-semibold ${accentClass}`}>
            {label}
          </span>
          {run.is_baseline && <Badge variant="default">baseline</Badge>}
          {run.is_archive && <Badge variant="destructive">archive</Badge>}
        </div>
        <CardTitle className="text-base font-mono">
          <Link
            href={`/runs/${encodeURIComponent(run.id)}`}
            className="hover:underline"
          >
            {run.display_name}
          </Link>
        </CardTitle>
        <CardDescription className="font-mono text-xs">{run.id}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-muted-foreground">Depth</dt>
          <dd className="font-mono">{fmtDepth(run.depth)}</dd>
          <dt className="text-muted-foreground">Target</dt>
          <dd className="font-mono">{run.target_fn}</dd>
          <dt className="text-muted-foreground">Tuples</dt>
          <dd className="font-mono tabular-nums">{run.total_tuples}</dd>
          <dt className="text-muted-foreground">Fit</dt>
          <dd className="font-mono tabular-nums">
            {fmtFitRatio(run.fit_success_total, run.total_tuples)}
          </dd>
          <dt className="text-muted-foreground">Wall</dt>
          <dd className="font-mono tabular-nums">{fmtWall(run.wall_seconds)}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}
