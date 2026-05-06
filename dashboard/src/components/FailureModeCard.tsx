"use client";

import { useMemo, useState } from "react";
import { ChartBarStacked } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { cn } from "@/lib/utils";
import {
  classifyFailureMode,
  groupByTopology,
} from "@/lib/expression-formula";
import type {
  FailureMode,
  TopologyClass,
} from "@/lib/expression-formula";
import { FormulaHeatmaps } from "@/components/FormulaHeatmaps";
import { isKnownTarget } from "@/lib/target-functions";
import type { PerSeedRun } from "@/lib/types";

interface Props {
  runs: PerSeedRun[];
  /** Target function name. When provided, expanded rows show a 3-up
   *  heatmap thumbnail of the failure shape vs the target — making the
   *  failure mode visually obvious (constant collapse → flat plane,
   *  single-variable → ridge, etc). */
  targetFn?: string;
  /** Click handler for inspecting a specific seed (opens drilldown). */
  onInspect?: (run: PerSeedRun) => void;
}

const DEFAULT_VISIBLE = 10;

/**
 * Failure-mode summary card — symmetric counterpart to the canonical-fit
 * topology card. Groups no-fit seeds by snapped formula, classifies each
 * class as constant / single-variable / wrong-shape, and surfaces the
 * top entries in a sortable table. Click a row to expand the seed list;
 * click any seed to open its drilldown.
 *
 * Hidden when there are no no-fit seeds (e.g. d2 baselines that fit ~all
 * tuples). The card answers "what do failures look like in aggregate" —
 * the per-seed flyout already answers "what does any individual failure
 * look like in detail".
 */
export function FailureModeCard({ runs, targetFn, onInspect }: Props) {
  const noFits = useMemo(
    () => runs.filter((r) => !r.fit_success && r.expression),
    [runs],
  );

  const classified = useMemo(() => {
    const classes = groupByTopology(noFits);
    return classes.map((c) => ({
      ...c,
      mode: classifyFailureMode(c.expr),
    }));
  }, [noFits]);

  const totals = useMemo(() => {
    const t = { constant: 0, single_variable: 0, wrong_shape: 0 };
    for (const c of classified) t[c.mode] += c.runs.length;
    return t;
  }, [classified]);

  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  if (noFits.length === 0 || classified.length === 0) return null;

  const total = noFits.length;
  const visible = showAll ? classified : classified.slice(0, DEFAULT_VISIBLE);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <ChartBarStacked className="h-4 w-4 shrink-0" aria-hidden="true" />
          No-fit failure modes
        </CardTitle>
        <CardDescription className="text-xs">
          {total} no-fit seed{total === 1 ? "" : "s"} grouped by snapped
          formula across {classified.length} distinct shape
          {classified.length === 1 ? "" : "s"}.
        </CardDescription>
        <CardAction>
          <InfoTooltip maxWidth={420}>
            <FailureModeHelp />
          </InfoTooltip>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <CategorySummary totals={totals} total={total} />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[110px]">Type</TableHead>
              <TableHead className="text-right w-[60px]">Count</TableHead>
              <TableHead className="text-right w-[80px]">% no-fit</TableHead>
              <TableHead>Snapped formula</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((c) => {
              const isExpanded = expanded === c.key;
              const share = (100 * c.runs.length) / total;
              return (
                <FailureRow
                  key={c.key}
                  cls={c}
                  share={share}
                  expanded={isExpanded}
                  onToggle={() => setExpanded(isExpanded ? null : c.key)}
                  onInspect={onInspect}
                  targetFn={targetFn}
                />
              );
            })}
          </TableBody>
        </Table>
        {classified.length > DEFAULT_VISIBLE && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll
                ? `Show top ${DEFAULT_VISIBLE}`
                : `Show all ${classified.length} formulas`}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface ClassifiedClass extends TopologyClass {
  mode: FailureMode;
}

function FailureRow({
  cls,
  share,
  expanded,
  onToggle,
  onInspect,
  targetFn,
}: {
  cls: ClassifiedClass;
  share: number;
  expanded: boolean;
  onToggle: () => void;
  onInspect?: (run: PerSeedRun) => void;
  targetFn?: string;
}) {
  return (
    <>
      <TableRow
        className={cn("cursor-pointer hover:bg-muted/40", expanded && "bg-muted/30")}
        onClick={onToggle}
      >
        <TableCell>
          <ModeBadge mode={cls.mode} />
        </TableCell>
        <TableCell className="text-right font-mono tabular-nums">
          {cls.runs.length}
        </TableCell>
        <TableCell className="text-right font-mono tabular-nums">
          {share.toFixed(1)}%
        </TableCell>
        <TableCell className="font-mono text-xs break-all leading-relaxed">
          {cls.key}
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow>
          <TableCell colSpan={4} className="bg-muted/20">
            <div className="space-y-3 py-2">
              {targetFn && isKnownTarget(targetFn) && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Target / prediction / residual on the [1, 3]² lattice.
                    Holes mark <code className="font-mono">|imag| &gt; 1e-6</code>.
                  </p>
                  <FormulaHeatmaps
                    expr={cls.expr}
                    targetFn={targetFn}
                    resolution={49}
                  />
                </div>
              )}
              <SeedList runs={cls.runs} onInspect={onInspect} />
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function SeedList({
  runs,
  onInspect,
}: {
  runs: PerSeedRun[];
  onInspect?: (run: PerSeedRun) => void;
}) {
  const [expandedAll, setExpandedAll] = useState(false);
  const visible = expandedAll ? runs : runs.slice(0, 24);
  return (
    <div className="space-y-2 py-2">
      <p className="text-xs text-muted-foreground">
        Click any seed to inspect its tree in the side panel.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {visible.map((r) => (
          <button
            key={`${r.seed}-${r.strategy}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspect?.(r);
            }}
            className={cn(
              "rounded-md border px-2 py-1 text-xs font-mono transition-colors",
              onInspect
                ? "hover:bg-accent hover:text-accent-foreground cursor-pointer"
                : "cursor-default",
            )}
          >
            <span className="tabular-nums">{r.seed}</span>
            <span className="text-muted-foreground"> · {r.strategy}</span>
          </button>
        ))}
      </div>
      {runs.length > 24 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpandedAll(!expandedAll);
          }}
          className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
        >
          {expandedAll
            ? "Show first 24"
            : `Show all ${runs.length} seeds`}
        </button>
      )}
    </div>
  );
}

function CategorySummary({
  totals,
  total,
}: {
  totals: { constant: number; single_variable: number; wrong_shape: number };
  total: number;
}) {
  const pct = (n: number) => ((100 * n) / total).toFixed(1);
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs">
      <CategoryStat
        mode="constant"
        count={totals.constant}
        pct={pct(totals.constant)}
      />
      <CategoryStat
        mode="single_variable"
        count={totals.single_variable}
        pct={pct(totals.single_variable)}
      />
      <CategoryStat
        mode="wrong_shape"
        count={totals.wrong_shape}
        pct={pct(totals.wrong_shape)}
      />
    </div>
  );
}

function CategoryStat({
  mode,
  count,
  pct,
}: {
  mode: FailureMode;
  count: number;
  pct: string;
}) {
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <ModeBadge mode={mode} />
      <span className="font-mono tabular-nums text-foreground">{count}</span>
      <span className="text-muted-foreground">({pct}%)</span>
    </span>
  );
}

function ModeBadge({ mode }: { mode: FailureMode }) {
  const config = {
    constant: {
      label: "constant",
      className:
        "bg-muted text-muted-foreground border-muted-foreground/20",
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

function FailureModeHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        Groups no-fit seeds by their snapped expression and classifies each
        class by which input variables the expression uses. The taxonomy is
        heuristic but maps to mechanistically distinct failure modes:
      </p>
      <ul className="space-y-1 list-disc ml-4">
        <li>
          <span className="font-semibold">constant</span> — no variables;
          seed routed computation through degenerate bypass gates so leaves
          don&apos;t contribute. Predicts a number.
        </li>
        <li>
          <span className="font-semibold">single-var</span> — only{" "}
          <code>x</code> or only <code>y</code>; partial bypass, one
          variable&apos;s contribution masked.
        </li>
        <li>
          <span className="font-semibold">wrong-shape</span> — both
          variables present but composed wrong. Includes near-misses that
          contain the canonical fit-success expression as a sub-expression.
        </li>
      </ul>
      <p>
        Click a row to see the seeds in that class; click any seed to open
        its drilldown. See{" "}
        <code>bench_reports/FAILURE_MODE_ANALYSIS.md</code> for the full
        rationale and depth-by-depth observations.
      </p>
    </div>
  );
}
