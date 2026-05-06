"use client";

import { use, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  ChartScatter,
  ClipboardList,
  FlaskConical,
  Mountain,
  Table2,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PerStrategyTable } from "@/components/PerStrategyTable";
import { PerSeedTable } from "@/components/PerSeedTable";
import { DistributionHistogram } from "@/components/DistributionHistogram";
import { CumulativeConvergence } from "@/components/CumulativeConvergence";
import { SnapVsHardeningScatter } from "@/components/SnapVsHardeningScatter";
import { RunPickerModal } from "@/components/RunPickerModal";
import { ExportButton } from "@/components/ExportButton";
import { PerSeedStripPlot } from "@/components/PerSeedStripPlot";
import { CanonicalTopologyCard } from "@/components/CanonicalTopologyCard";
import { FailureModeCard } from "@/components/FailureModeCard";
import { SeedDrilldown } from "@/components/SeedDrilldown";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RunDetailSkeleton } from "@/components/skeletons";
import type { PerSeedRun } from "@/lib/types";
import { fmtDepth, fmtFitRatio, fmtWall } from "@/lib/format";
import type { RunDetail, RunSummary } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export default function RunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const decodedId = decodeURIComponent(id);
  const { data, error, isLoading } = useSWR<RunDetail>(
    `/api/runs/${encodeURIComponent(decodedId)}`,
    fetcher,
  );
  const { data: allRuns } = useSWR<RunSummary[]>("/api/runs", fetcher);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [drilldownSeed, setDrilldownSeed] = useState<PerSeedRun | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  if (isLoading) return <RunDetailSkeleton />;
  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Failed to load run.</AlertDescription>
      </Alert>
    );
  }

  const fitTotal = data.n_fit_success ?? data.runs.filter((r) => r.fit_success).length;
  const total = data.n_total ?? data.runs.length;

  // Distributions for fit-success seeds (snap_rmse) and all seeds (hardening_iter, nan_restarts)
  const snapRmseFit = data.runs
    .filter((r) => r.fit_success && Number.isFinite(r.snap_rmse))
    .map((r) => r.snap_rmse);
  const hardeningIter = data.runs
    .map((r) => r.hardening_iter)
    .filter((x): x is number => x != null);
  const nanRestarts = data.runs.map((r) => r.nan_restarts ?? 0);
  const anyNan = nanRestarts.some((x) => x > 0);

  // Degenerate-distribution detection: if all snap_rmse values lie within
  // 2 decades of each other we collapse the histogram to a one-liner. The
  // histogram is designed to surface spread; a near-point distribution is
  // better summarized as text.
  const snapDegenerate = (() => {
    if (snapRmseFit.length < 2) return null;
    const positives = snapRmseFit.filter((v) => v > 0);
    if (positives.length === 0) return null;
    const lo = Math.min(...positives);
    const hi = Math.max(...positives);
    const spread = Math.log10(hi) - Math.log10(lo);
    if (spread < 2) return { lo, hi, n: snapRmseFit.length };
    return null;
  })();

  const sourceSummary: RunSummary | null = allRuns?.find((r) => r.id === decodedId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex justify-end items-center gap-2" data-export-ignore>
        <ExportButton targetRef={reportRef} filenameStem={`run_${data.id.replace(/\//g, "_")}`} />
        <Link href={`/runs/${encodeURIComponent(decodedId)}/surfaces`}>
          <Button variant="secondary">
            <Mountain className="h-4 w-4" aria-hidden="true" />
            Surface gallery
          </Button>
        </Link>
        <Button variant="secondary" onClick={() => setPickerOpen(true)}>
          Compare to…
        </Button>
        <Link href="/">
          <Button variant="outline">← All runs</Button>
        </Link>
      </div>
      <div ref={reportRef} className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-3 flex-wrap">
          <FlaskConical className="h-7 w-7 text-foreground shrink-0" aria-hidden="true" />
          <h1 className="font-mono">{data.display_name}</h1>
          {data.is_baseline && <Badge variant="default">baseline</Badge>}
          {data.is_archive && <Badge variant="destructive">archive</Badge>}
        </div>
        <div className="text-sm text-muted-foreground font-mono">{data.id}</div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
            Run summary
          </CardTitle>
          <CardAction>
            <InfoTooltip>
              <p>
                Top-level configuration for this campaign run: tree depth and
                target function (defines the search space and ground truth),
                seed count and strategies (campaign size = seeds × strategies),
                iter budget split between search and hardening phases, and
                wall time. Use to confirm two runs are comparable before
                drawing conclusions from their metrics.
              </p>
            </InfoTooltip>
          </CardAction>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Depth</dt>
              <dd className="font-mono">{fmtDepth(data.depth)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Target</dt>
              <dd className="font-mono">{data.target_fn}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Tuples</dt>
              <dd className="font-mono tabular-nums">{total}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fit</dt>
              <dd className="font-mono tabular-nums">
                {fmtFitRatio(fitTotal, total)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Strategies</dt>
              <dd className="font-mono">
                {Object.keys(data.per_strategy).sort().join(", ")}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Seeds</dt>
              <dd className="font-mono tabular-nums">{data.n_seeds}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Wall time</dt>
              <dd className="font-mono tabular-nums">{fmtWall(data.wall_seconds)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Device</dt>
              <dd className="font-mono">{data.device}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Search iters</dt>
              <dd className="font-mono tabular-nums">{data.search_iters}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Hardening iters</dt>
              <dd className="font-mono tabular-nums">{data.hardening_iters}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Batch seeds</dt>
              <dd className="font-mono tabular-nums">{data.batch_seeds}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Schema version</dt>
              <dd className="font-mono">{data.version ?? "—"}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <CanonicalTopologyCard
        runs={data.runs}
        targetFn={data.target_fn}
        onInspect={setDrilldownSeed}
      />

      <FailureModeCard
        runs={data.runs}
        targetFn={data.target_fn}
        onInspect={setDrilldownSeed}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
            Per-strategy results
          </CardTitle>
          <CardDescription className="text-xs">
            Fit count and fit rate per strategy. Inline bars enable side-by-side
            comparison within this run.
          </CardDescription>
          <CardAction>
            <InfoTooltip>
              <p>
                A seed counts as &quot;fit&quot; when its post-snap RMSE falls
                below the fit-success threshold (default 1e-6). Strategies
                differ only in initialization (biased / uniform / xy-biased /
                random_hot) — same seeds, same target — so any rate gap
                here is purely an init-strategy effect. Inline bars make
                small differences visible without reading numbers.
              </p>
            </InfoTooltip>
          </CardAction>
        </CardHeader>
        <CardContent>
          <PerStrategyTable perStrategy={data.per_strategy} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ChartLine className="h-4 w-4 shrink-0" aria-hidden="true" />
              Cumulative convergence by strategy
            </CardTitle>
            <CardDescription className="text-xs">
              # seeds reaching terminal state (early-stop or hardening complete)
              by iter, one curve per strategy.
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  Step curves show when each strategy&apos;s seeds finished
                  (either via in-loop early-stop or by completing the
                  hardening budget). Steeper rise = faster convergence;
                  higher final value = more seeds converged. The leftmost
                  step is the earliest converger across the run; flat
                  segments are dead time. Diverging curves are the clearest
                  sign that a strategy&apos;s init geometry matters.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <CumulativeConvergence
              runs={data.runs}
              totalIters={data.search_iters + data.hardening_iters}
              byStrategy
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ChartScatter className="h-4 w-4 shrink-0" aria-hidden="true" />
              snap_rmse vs hardening_iter
            </CardTitle>
            <CardDescription className="text-xs">
              one dot per seed (fit successful). Color = strategy. Y is log10(snap_rmse).
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  X is the iter at which each seed entered the hardening
                  phase; Y is its final post-snap RMSE on log scale. Reveals
                  whether seeds that hardened earlier reach a tighter final
                  fit, and whether failure modes cluster by strategy.
                  Excludes no-fit seeds (no informative RMSE).
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <SnapVsHardeningScatter
              runs={data.runs.filter((r) => r.fit_success)}
              totalIters={data.search_iters + data.hardening_iters}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
              snap_rmse (fit seeds)
            </CardTitle>
            <CardDescription className="text-xs">
              {snapDegenerate
                ? "all values clustered tightly — chart collapsed"
                : "log scale, auto-scaled to data"}
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  Distribution of post-snap RMSE for fit-success seeds, log
                  scale. A tight pile near machine precision (1e-16) means
                  successful seeds all reached the precision floor — the
                  ideal outcome. A spread across decades indicates partial
                  fits. When all values lie within 2 decades the chart
                  collapses to a one-line summary, since histogram shape
                  isn&apos;t informative at that scale.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            {snapRmseFit.length === 0 ? (
              <p className="text-sm text-muted-foreground">No fit-success seeds.</p>
            ) : snapDegenerate ? (
              <div className="space-y-2 text-sm">
                {snapDegenerate.lo === snapDegenerate.hi ? (
                  <>
                    <p>
                      All <span className="font-mono tabular-nums">{snapDegenerate.n}</span>{" "}
                      fit seeds equal:
                    </p>
                    <p className="font-mono tabular-nums text-base">
                      {snapDegenerate.lo.toExponential(2)}
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      All <span className="font-mono tabular-nums">{snapDegenerate.n}</span>{" "}
                      fit seeds within range:
                    </p>
                    <p className="font-mono tabular-nums text-base">
                      [{snapDegenerate.lo.toExponential(2)},{" "}
                      {snapDegenerate.hi.toExponential(2)}]
                    </p>
                  </>
                )}
                <p className="text-xs text-muted-foreground">
                  Spread &lt; 2 decades — distribution shape isn&apos;t informative.
                </p>
              </div>
            ) : (
              <DistributionHistogram
                a={snapRmseFit}
                bins={20}
                scale="log"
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
            <CardDescription className="text-xs">
              when each seed entered hardening
            </CardDescription>
            <CardAction>
              <InfoTooltip>
                <p>
                  Iter at which each seed transitioned from search to
                  hardening (when its tau decay schedule begins crisping the
                  topology). Earlier values mean faster commitment to a
                  topology; later values mean prolonged exploration.
                  Bimodal distributions often indicate two basins — one
                  &quot;easy&quot; pattern that hardens fast and a slower
                  group that stays diffuse.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            {hardeningIter.length > 0 ? (
              <DistributionHistogram
                a={hardeningIter}
                bins={30}
                scale="linear"
                xLabel="iter"
              />
            ) : (
              <p className="text-sm text-muted-foreground">No data.</p>
            )}
          </CardContent>
        </Card>
        {anyNan && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <ChartBar className="h-4 w-4 shrink-0" aria-hidden="true" />
                nan_restarts
              </CardTitle>
              <CardDescription className="text-xs">
                lifetime restart count per seed
              </CardDescription>
              <CardAction>
                <InfoTooltip>
                  <p>
                    Number of times each seed&apos;s training was restarted
                    after a NaN/Inf event (gradient blew up — the trainer
                    restored the best-soft snapshot and reset the optimizer).
                    Persistent restarts on a seed indicate numerical
                    fragility for that init; campaign-wide spikes flag a
                    systemic issue. Seeds with zero restarts are omitted
                    from this chart by design.
                  </p>
                </InfoTooltip>
              </CardAction>
            </CardHeader>
            <CardContent>
              <DistributionHistogram
                a={nanRestarts}
                bins={20}
                scale="linear"
                xLabel="restarts"
              />
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Table2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Per-seed metrics
          </CardTitle>
          <CardDescription className="text-xs">
            All {total} (seed, strategy) tuples. Plot view for pattern-spotting,
            table view for filtering / lookup.
          </CardDescription>
          <CardAction>
            <InfoTooltip>
              <p>
                Strip plot for visual pattern-spotting; table for precise
                lookup, filtering, and per-seed inspection. Each row /
                dot is one (seed, strategy) tuple. The plot reveals
                bimodal recovery patterns at a glance — typically a tight
                pile of fits at the machine-precision floor and a band of
                no-fits near the chart top.
              </p>
            </InfoTooltip>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="plot">
            <TabsList className="mb-4">
              <TabsTrigger value="plot">Plot</TabsTrigger>
              <TabsTrigger value="table">Table</TabsTrigger>
            </TabsList>
            <TabsContent value="plot" className="space-y-2">
              <p className="text-xs text-muted-foreground">
                One dot per seed. X = strategy lane (small jitter is
                deterministic per-seed). Y = snap_rmse on log scale.{" "}
                <span style={{ color: "var(--chart-1)" }}>Cyan</span> dots are
                fit-success (snap_rmse below the dashed{" "}
                <span className="font-mono">fit_thr</span> of{" "}
                {(1e-6).toExponential(0)});{" "}
                <span className="text-muted-foreground/80">grey</span> dots are
                fit-failure (above threshold). Click any dot to inspect that
                seed&apos;s snapped tree.
              </p>
              <PerSeedStripPlot
                runs={data.runs}
                fitSuccessThr={1e-6}
                onSelect={setDrilldownSeed}
              />
            </TabsContent>
            <TabsContent value="table">
              <PerSeedTable runs={data.runs} onSelect={setDrilldownSeed} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
      </div>

      {allRuns && (
        <RunPickerModal
          open={pickerOpen}
          sourceRun={sourceSummary}
          runs={allRuns}
          onClose={() => setPickerOpen(false)}
        />
      )}

      <SeedDrilldown
        focused={drilldownSeed}
        allRuns={data.runs}
        fitSuccessThr={1e-6}
        targetFn={data.target_fn}
        onClose={() => setDrilldownSeed(null)}
      />
    </div>
  );
}
