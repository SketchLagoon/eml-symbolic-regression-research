"use client";

import { use, useMemo, useState } from "react";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Mountain, Sparkles, ChartBarStacked } from "lucide-react";
import { FormulaHeatmaps } from "@/components/FormulaHeatmaps";
import { SeedDrilldown } from "@/components/SeedDrilldown";
import { RunDetailSkeleton } from "@/components/skeletons";
import { cn } from "@/lib/utils";
import {
  classifyFailureMode,
  groupByTopology,
  type FailureMode,
  type TopologyClass,
} from "@/lib/expression-formula";
import { isKnownTarget } from "@/lib/target-functions";
import { fmtSci } from "@/lib/format";
import type { PerSeedRun, RunDetail } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Surface gallery — every distinct topology class in the run as a 3-up
 * heatmap thumbnail (target / prediction / residual). Sorted by class
 * size: the canonical fit-success class is usually the first card,
 * followed by the dominant failure modes (cc-to-0, cc-to-e at d3).
 *
 * Click a card to inspect its representative seed in the drilldown.
 * The same drilldown surfaces 2D + 3D in expanded form.
 */
export default function SurfaceGalleryPage({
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
  const [drilldownSeed, setDrilldownSeed] = useState<PerSeedRun | null>(null);

  const fitClasses = useMemo(() => {
    if (!data) return [];
    const fitRuns = data.runs.filter((r) => r.fit_success && r.expression);
    return groupByTopology(fitRuns);
  }, [data]);

  const noFitClasses = useMemo(() => {
    if (!data) return [];
    const noFitRuns = data.runs.filter((r) => !r.fit_success && r.expression);
    return groupByTopology(noFitRuns).map((c) => ({
      ...c,
      mode: classifyFailureMode(c.expr),
    }));
  }, [data]);

  if (isLoading) return <RunDetailSkeleton />;
  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Failed to load run.</AlertDescription>
      </Alert>
    );
  }

  if (!isKnownTarget(data.target_fn)) {
    return (
      <Alert>
        <AlertDescription>
          Target function <code className="font-mono">{data.target_fn}</code>{" "}
          is unknown to the visualizer. Add it to{" "}
          <code>src/lib/target-functions.ts</code> to enable this page.
        </AlertDescription>
      </Alert>
    );
  }

  const totalRuns = data.runs.length;
  const fitTotal = fitClasses.reduce((acc, c) => acc + c.runs.length, 0);
  const noFitTotal = noFitClasses.reduce((acc, c) => acc + c.runs.length, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href={`/runs/${encodeURIComponent(decodedId)}`}>
          <Button variant="outline">← Back to run</Button>
        </Link>
        <Link href="/">
          <Button variant="ghost">All runs</Button>
        </Link>
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-3 flex-wrap">
          <Mountain className="h-7 w-7 text-foreground shrink-0" aria-hidden="true" />
          <h1 className="font-mono">{data.display_name}</h1>
          <Badge variant="secondary">surfaces</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Every distinct snapped topology in this run, plotted against the
          target function <code className="font-mono">{data.target_fn}</code>.
          Cards are sorted by class size; click any to inspect the
          representative seed.
        </p>
      </div>

      {fitClasses.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              Fit-success topologies
            </CardTitle>
            <CardDescription className="text-xs">
              {fitTotal} of {totalRuns} seed{totalRuns === 1 ? "" : "s"}{" "}
              ({((100 * fitTotal) / totalRuns).toFixed(1)}%) reached fit
              across {fitClasses.length} distinct topolog
              {fitClasses.length === 1 ? "y" : "ies"}.
            </CardDescription>
            <CardAction>
              <InfoTooltip maxWidth={420}>
                <p className="text-xs leading-relaxed">
                  Two seeds are in the same class iff their snapped trees
                  produce identical standard-form expressions. When the
                  fit-success population converges to a single class, that
                  class is the canonical solution. Multiple classes here
                  indicate symbolically-distinct paths to fit-success.
                </p>
              </InfoTooltip>
            </CardAction>
          </CardHeader>
          <CardContent>
            <SurfaceGrid
              classes={fitClasses}
              targetFn={data.target_fn}
              onInspect={setDrilldownSeed}
              variant="fit"
            />
          </CardContent>
        </Card>
      )}

      {noFitClasses.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ChartBarStacked className="h-4 w-4 shrink-0" aria-hidden="true" />
              No-fit topologies
            </CardTitle>
            <CardDescription className="text-xs">
              {noFitTotal} no-fit seed{noFitTotal === 1 ? "" : "s"} across{" "}
              {noFitClasses.length} distinct shape
              {noFitClasses.length === 1 ? "" : "s"}. Hole patterns mark
              regions where the expression goes complex.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SurfaceGrid
              classes={noFitClasses}
              targetFn={data.target_fn}
              onInspect={setDrilldownSeed}
              variant="nofit"
            />
          </CardContent>
        </Card>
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

interface ClassifiedClass extends TopologyClass {
  mode?: FailureMode;
}

function SurfaceGrid({
  classes,
  targetFn,
  onInspect,
  variant,
}: {
  classes: ClassifiedClass[];
  targetFn: string;
  onInspect: (run: PerSeedRun) => void;
  variant: "fit" | "nofit";
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {classes.map((c) => (
        <SurfaceCard
          key={c.key}
          cls={c}
          targetFn={targetFn}
          onInspect={onInspect}
          variant={variant}
        />
      ))}
    </div>
  );
}

function SurfaceCard({
  cls,
  targetFn,
  onInspect,
  variant,
}: {
  cls: ClassifiedClass;
  targetFn: string;
  onInspect: (run: PerSeedRun) => void;
  variant: "fit" | "nofit";
}) {
  const accent = variant === "fit"
    ? "border-[var(--chart-1)]/40"
    : cls.mode === "constant"
    ? "border-muted-foreground/20"
    : cls.mode === "single_variable"
    ? "border-[var(--chart-5)]/30"
    : "border-[var(--chart-2)]/30";
  return (
    <button
      type="button"
      onClick={() => onInspect(cls.representative)}
      className={cn(
        "text-left rounded-md border bg-card/50 p-3 space-y-2",
        "transition-colors hover:bg-accent/30 focus:outline-none focus:ring-2 focus:ring-ring",
        accent,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <Badge variant="outline" className="font-mono tabular-nums">
          {cls.runs.length} seed{cls.runs.length === 1 ? "" : "s"}
        </Badge>
        {variant === "fit" ? (
          <Badge variant="default">fit</Badge>
        ) : (
          cls.mode && <ModeBadge mode={cls.mode} />
        )}
      </div>
      <div className="font-mono text-xs break-all leading-relaxed line-clamp-3">
        {cls.key}
      </div>
      <FormulaHeatmaps
        expr={cls.expr}
        targetFn={targetFn}
        resolution={49}
        compact
      />
      <div className="text-[10px] text-muted-foreground">
        Repr: seed{" "}
        <span className="font-mono tabular-nums text-foreground">
          {cls.representative.seed}
        </span>{" "}
        (<span className="font-mono">{cls.representative.strategy}</span>) ·
        snap_rmse{" "}
        <span className="font-mono tabular-nums">
          {fmtSci(cls.representative.snap_rmse, 2)}
        </span>
      </div>
    </button>
  );
}

function ModeBadge({ mode }: { mode: FailureMode }) {
  const config = {
    constant: {
      label: "constant",
      className: "bg-muted text-muted-foreground border-muted-foreground/20",
    },
    single_variable: {
      label: "single-var",
      className:
        "bg-[var(--chart-5)]/10 text-[var(--chart-5)] border-[var(--chart-5)]/30",
    },
    wrong_shape: {
      label: "wrong-shape",
      className:
        "bg-[var(--chart-2)]/10 text-[var(--chart-2)] border-[var(--chart-2)]/30",
    },
  } as const;
  const c = config[mode];
  return (
    <Badge variant="outline" className={cn("font-mono text-[10px]", c.className)}>
      {c.label}
    </Badge>
  );
}
