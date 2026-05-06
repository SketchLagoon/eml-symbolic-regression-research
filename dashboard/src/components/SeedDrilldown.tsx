"use client";

import { useMemo, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GitCompare, Mountain, Network, Sigma } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { SeedExpressionTree } from "@/components/SeedExpressionTree";
import { FormulaHeatmaps } from "@/components/FormulaHeatmaps";
import { FormulaFitPlot } from "@/components/FormulaFitPlot";
import { FormulaSurface3D } from "@/components/FormulaSurface3D";
import { annotateExpression, diffExpressions } from "@/lib/expression-tree";
import {
  formatExpression,
  formulaStats,
  treeToExpression,
  type Expr,
} from "@/lib/expression-formula";
import { isKnownTarget } from "@/lib/target-functions";
import { fmtSci } from "@/lib/format";
import type { PerSeedRun, SeedExpression } from "@/lib/types";

interface Props {
  /** Currently focused seed (clicked from strip plot or table). null = closed. */
  focused: PerSeedRun | null;
  /** All per-seed runs in this campaign — for the compare picker. */
  allRuns: PerSeedRun[];
  /** Threshold used to label fit-success in this run. */
  fitSuccessThr: number;
  /** Target function name from the run metadata (e.g. "eml_depth3"). Drives
   *  the surface visualization — without it we can't compute the residual
   *  panel or the translucent target overlay in 3D. Optional so older
   *  callers / tests don't have to wire it through; the surface section
   *  hides itself when the target is unknown. */
  targetFn?: string;
  onClose: () => void;
}

/**
 * Side-panel drilldown for a single seed: snapped tree topology + key
 * outcome metrics + active-path/dead-branch encoding. Optionally diff
 * against a second seed in the same campaign to highlight which leaves /
 * gates differ — useful for understanding why two seeds with the same
 * strategy reach different fit outcomes.
 */
export function SeedDrilldown({ focused, allRuns, fitSuccessThr, targetFn, onClose }: Props) {
  const [compareSeed, setCompareSeed] = useState<string | null>(null);

  // When the focused seed changes, reset the compare selection.
  // (Kept simple — could persist if same strategy, but easier to reset.)
  useMemo(() => {
    setCompareSeed(null);
  }, [focused?.seed, focused?.strategy]);

  const compare = compareSeed
    ? allRuns.find(
        (r) => `${r.seed}-${r.strategy}` === compareSeed,
      ) ?? null
    : null;

  // Memoize the AST conversion so the FitPlot's inner useMemo (which
  // evaluates 441 grid samples) doesn't invalidate on unrelated re-renders.
  const focusedAst = useMemo(
    () =>
      focused?.expression ? treeToExpression(focused.expression) : null,
    [focused?.expression],
  );

  const open = focused != null;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="!max-w-none w-full sm:w-[640px] sm:max-w-[640px] lg:w-[820px] lg:max-w-[820px] overflow-y-auto"
      >
        {focused && (
          <>
            <SheetHeader>
              <SheetTitle className="font-mono flex items-center gap-2.5 flex-wrap">
                <SeedStatusIcon run={focused} />
                <span>seed {focused.seed} · {focused.strategy}</span>
                <FitBadge run={focused} />
              </SheetTitle>
              <SheetDescription>
                Snapped expression tree with active-path encoding.{" "}
                {focused.fit_success
                  ? "This seed reached fit-success."
                  : "This seed did not reach fit-success."}
              </SheetDescription>
            </SheetHeader>

            <div className="px-4 space-y-5">
              <OutcomeMetrics run={focused} fitSuccessThr={fitSuccessThr} />

              {focused.expression ? (
                <>
                  <FormulaBlock expression={focused.expression} />

                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Network className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold">Topology</h3>
                      <InfoTooltip maxWidth={420}>
                        <TopologyHelp />
                      </InfoTooltip>
                    </div>
                    {/* Tree + fit plot side-by-side at md+: symbolic
                        shape on the left, sample-by-sample agreement on
                        the right. Both wrapped in matching card chrome
                        so they read as paired views. Falls back to
                        tree-only when no target. */}
                    {targetFn && isKnownTarget(targetFn) ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-md border bg-card/50 p-3">
                          <SeedExpressionTree expression={focused.expression} />
                        </div>
                        <div className="rounded-md border bg-card/50 p-3 flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground/80">
                              Truth vs prediction
                            </span>
                            <InfoTooltip maxWidth={420}>
                              <FitPlotHelp />
                            </InfoTooltip>
                          </div>
                          {focusedAst && (
                            <FormulaFitPlot
                              expr={focusedAst}
                              targetFn={targetFn}
                            />
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-md border bg-card/50 p-3">
                        <SeedExpressionTree expression={focused.expression} />
                      </div>
                    )}
                    <Legend />
                    <UncertaintyAnalysis run={focused} />
                  </div>

                  {targetFn && isKnownTarget(targetFn) && (
                    <SurfaceSection
                      expression={focused.expression}
                      targetFn={targetFn}
                    />
                  )}

                  <Separator />

                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <GitCompare className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold">
                        Compare to another seed
                      </h3>
                      <InfoTooltip maxWidth={360}>
                        <p>
                          Pick another (seed, strategy) tuple to render its
                          tree side-by-side. Divergent leaves and gates are
                          ringed in red. Useful for asking &quot;why did
                          seed N fit but seed M didn&apos;t?&quot; — when
                          two seeds reach different outcomes, the diff
                          shows whether the structural choice differs or
                          whether they share topology and just diverge in
                          uncertain (don&apos;t-care) regions.
                        </p>
                      </InfoTooltip>
                    </div>
                    <ComparePicker
                      focused={focused}
                      allRuns={allRuns}
                      value={compareSeed}
                      onChange={setCompareSeed}
                    />
                    {compare && compare.expression && (
                      <DiffView a={focused} b={compare} />
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-md border bg-card/50 p-4 text-sm text-muted-foreground">
                  This run predates the per-seed expression export. Re-run
                  the trainer to populate <code>expression</code> on each
                  seed.
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function OutcomeMetrics({
  run,
  fitSuccessThr,
}: {
  run: PerSeedRun;
  fitSuccessThr: number;
}) {
  // Fit/no-fit badge lives in the SheetTitle now; this block surfaces only
  // the additional flags (stable-symbol, NaN restarts) that aren't already
  // conveyed by the title.
  const hasFlags =
    run.stable_symbol_success || (run.nan_restarts ?? 0) > 0;
  return (
    <div className="space-y-3">
      {hasFlags && (
        <div className="flex flex-wrap items-center gap-2">
          {run.stable_symbol_success && (
            <Badge variant="default">stable-symbol</Badge>
          )}
          {(run.nan_restarts ?? 0) > 0 && (
            <Badge variant="outline">
              {run.nan_restarts} NaN restart{run.nan_restarts === 1 ? "" : "s"}
            </Badge>
          )}
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <Metric label="snap_rmse">
          <span
            className={
              run.fit_success ? "text-foreground" : "text-destructive"
            }
          >
            {fmtSci(run.snap_rmse)}
          </span>
          <span className="text-muted-foreground"> (thr {fmtSci(fitSuccessThr, 0)})</span>
        </Metric>
        <Metric label="gen_mse">
          <GenMseValue value={run.gen_mse} />
        </Metric>
        <Metric label="hardening_iter">{run.hardening_iter ?? "—"}</Metric>
        <Metric label="converged_at_iter">{run.converged_at_iter ?? "—"}</Metric>
        <Metric label="n_uncertain">{run.n_uncertain}</Metric>
        <Metric label="snap_max (real / imag)">
          {fmtSci(run.snap_max_real, 1)} / {fmtSci(run.snap_max_imag, 1)}
        </Metric>
      </dl>
    </div>
  );
}

function GenMseValue({ value }: { value: number }) {
  if (!Number.isFinite(value)) return <span>—</span>;
  // Color-code generalization: machine-precision green, modest yellow,
  // significant red. Same thresholds as the run-page bucketing analysis.
  const color =
    value < 1e-20
      ? "text-foreground"
      : value < 1e-10
      ? "text-yellow-500"
      : "text-destructive";
  return <span className={color}>{fmtSci(value)}</span>;
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-mono tabular-nums text-right">{children}</dd>
    </>
  );
}

/**
 * Compact fit/no-fit badge — used in the diff view per-tree captions to
 * label the comparison seed (whose outcome differs from the focused
 * seed's). The focused seed's status is shown by SeedStatusIcon in the
 * SheetTitle instead.
 */
function FitBadge({ run }: { run: PerSeedRun }) {
  return run.fit_success ? (
    <Badge variant="default">fit</Badge>
  ) : (
    <Badge variant="destructive">no-fit</Badge>
  );
}

/**
 * Seed-status icon: a target-style concentric circle whose color reflects
 * the seed's fit outcome. Green = fit-success, red = fit-failure. Sits
 * next to the seed name in the SheetTitle so the outcome reads at a
 * glance without scrolling to the metrics block.
 */
function SeedStatusIcon({ run }: { run: PerSeedRun }) {
  const color = run.fit_success
    ? "var(--chart-1)"
    : "var(--destructive)";
  const label = run.fit_success ? "fit-success" : "fit-failure";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex shrink-0"
    >
      <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
        <circle
          cx={10}
          cy={10}
          r={9}
          fill="none"
          stroke={color}
          strokeWidth={1.6}
        />
        <circle cx={10} cy={10} r={4} fill={color} />
      </svg>
    </span>
  );
}

/**
 * Surface visualization: 2D heatmaps (target / prediction / residual) and
 * a 3D Plotly surface overlay. Heatmaps default — they render instantly
 * via canvas. The 3D panel lazy-loads Plotly only when its tab is opened
 * so the drilldown stays light when the user just wants the formula
 * and tree.
 */
function SurfaceSection({
  expression,
  targetFn,
}: {
  expression: SeedExpression;
  targetFn: string;
}) {
  const ast = useMemo(() => treeToExpression(expression), [expression]);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Mountain className="h-4 w-4 shrink-0" aria-hidden="true" />
        <h3 className="text-sm font-semibold">Surface vs target</h3>
        <InfoTooltip maxWidth={420}>
          <SurfaceHelp />
        </InfoTooltip>
      </div>
      {/* The truth-vs-prediction overlay lives next to the topology
          tree above (paired symbolic + numeric view). This section
          handles the 2D / 3D surface views only. */}
      <Tabs defaultValue="heatmaps">
        <TabsList className="mb-3">
          <TabsTrigger value="heatmaps">2D heatmaps</TabsTrigger>
          <TabsTrigger value="surface3d">3D surface</TabsTrigger>
        </TabsList>
        <TabsContent value="heatmaps">
          <FormulaHeatmaps
            expr={ast}
            targetFn={targetFn}
            hideStaticCaption
          />
        </TabsContent>
        <TabsContent value="surface3d">
          <FormulaSurface3D expr={ast} targetFn={targetFn} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SurfaceHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        Plots the snapped expression as a function of <code>(x, y)</code>{" "}
        over the [1, 3]² training-grid range. Heatmaps show target,
        prediction, and pointwise residual side-by-side; 3D surface
        overlays the prediction (viridis) on a translucent reference of
        the target.
      </p>
      <p>
        <span className="font-semibold">Holes</span> in either view mark
        cells where <code>|imag| &gt; 1e-6</code> (the seed produces a
        complex value at that point). A wrong-shape failure that goes
        complex over part of the domain reads as a literal hole pattern;
        a constant-collapse-to-zero failure is a flat real-valued plane
        (just wrong).
      </p>
      <p>
        Heatmaps are pure SVG/canvas (instant). The 3D surface lazy-loads
        Plotly (~3 MB) on demand.
      </p>
    </div>
  );
}

function FitPlotHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        Truth vs prediction across the 21×21 training grid, samples
        sorted by truth ascending. The x-axis is sample index after the
        sort — there&apos;s no spatial meaning to position. Both lines
        share the y-axis (function output value).
      </p>
      <p>
        <span className="font-semibold">Fit-success</span> seeds: lines
        coincide (prediction sits on top of truth). Failure modes read
        as visible deviation —{" "}
        <span className="font-semibold">cc-to-0</span> stays flat at
        zero, <span className="font-semibold">cc-to-e</span> stays flat
        at e ≈ 2.718,{" "}
        <span className="font-semibold">wrong shape</span> traces a
        visibly different curve. Cells where the prediction goes complex
        render as gaps in the prediction line.
      </p>
    </div>
  );
}

function FormulaBlock({ expression }: { expression: SeedExpression }) {
  const ast = useMemo(() => treeToExpression(expression), [expression]);
  const stats = useMemo(() => formulaStats(ast), [ast]);
  const totalUncertain = stats.uncertainAtoms + stats.uncertainOps;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Sigma className="h-4 w-4 shrink-0" aria-hidden="true" />
        <h3 className="text-sm font-semibold">Symbolic expression</h3>
        <InfoTooltip maxWidth={420}>
          <FormulaHelp />
        </InfoTooltip>
      </div>
      <div className="rounded-md border bg-card/50 p-4 font-mono text-base break-words leading-relaxed">
        <FormulaJsx expr={ast} />
      </div>
      <p className="text-xs text-muted-foreground">
        {totalUncertain === 0 ? (
          <>
            Fully determined ·{" "}
            <span className="font-mono tabular-nums">{stats.emlOps}</span> EML
            op{stats.emlOps === 1 ? "" : "s"} after bypass simplification.
          </>
        ) : (
          <>
            Snapped form (argmax / 0.5-threshold) shown.{" "}
            {stats.uncertainAtoms > 0 && (
              <>
                <span className="font-mono tabular-nums text-[var(--chart-5)]">
                  {stats.uncertainAtoms}
                </span>{" "}
                atom{stats.uncertainAtoms === 1 ? "" : "s"}
              </>
            )}
            {stats.uncertainAtoms > 0 && stats.uncertainOps > 0 && " and "}
            {stats.uncertainOps > 0 && (
              <>
                <span className="font-mono tabular-nums text-[var(--chart-5)]">
                  {stats.uncertainOps}
                </span>{" "}
                EML op{stats.uncertainOps === 1 ? "" : "s"}
              </>
            )}
            {" "}
            inferred from soft probabilities (highlighted{" "}
            <span className="text-[var(--chart-5)]">amber</span>) ·{" "}
            <span className="font-mono tabular-nums">{stats.emlOps}</span>{" "}
            EML op{stats.emlOps === 1 ? "" : "s"} total.
          </>
        )}
      </p>
    </div>
  );
}

/**
 * Recursive JSX renderer for an `Expr`. Uncertain atoms/ops are wrapped in
 * an amber-colored span so users see at a glance which parts of the formula
 * came from soft (not-yet-snapped) decisions. Mirrors the simplifications
 * in `formatExpression`.
 */
function FormulaJsx({ expr }: { expr: Expr }) {
  if (expr.kind === "atom") {
    if (expr.confident) return <span>{expr.symbol}</span>;
    return (
      <span
        className="text-[var(--chart-5)] underline decoration-dotted underline-offset-4"
        title="Inferred from soft probabilities — leaf hadn't snapped to a confident choice"
      >
        {expr.symbol}
      </span>
    );
  }
  const leftIsOne = expr.left.kind === "atom" && expr.left.symbol === "1";
  const rightIsOne = expr.right.kind === "atom" && expr.right.symbol === "1";
  const opCls = expr.confident
    ? ""
    : "text-[var(--chart-5)] underline decoration-dotted underline-offset-4";
  // Both bypassed → just `e`. The "e" itself isn't uncertain unless the gate was.
  if (leftIsOne && rightIsOne) {
    return <span className={opCls} title={expr.confident ? undefined : "EML op with uncertain bypass gate"}>e</span>;
  }
  if (leftIsOne) {
    return (
      <span>
        <span className={opCls}>e − log(</span>
        <FormulaJsx expr={expr.right} />
        <span className={opCls}>)</span>
      </span>
    );
  }
  if (rightIsOne) {
    return (
      <span>
        <span className={opCls}>exp(</span>
        <FormulaJsx expr={expr.left} />
        <span className={opCls}>)</span>
      </span>
    );
  }
  return (
    <span>
      <span className={opCls}>exp(</span>
      <FormulaJsx expr={expr.left} />
      <span className={opCls}>) − log(</span>
      <FormulaJsx expr={expr.right} />
      <span className={opCls}>)</span>
    </span>
  );
}

function FormulaHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        The EML primitive is{" "}
        <code className="font-mono">EML[L, R] = exp(L) − log(R)</code>. Each
        internal node in the tree applies it to its two inputs, where each
        input is either the corresponding child subtree&apos;s value or the
        constant <code>1</code> (when the bypass gate is set).
      </p>
      <p>
        Standard simplifications applied here:{" "}
        <code>exp(1) → e</code>, <code>log(1) → 0</code>. So{" "}
        <code>exp(1) − log(R)</code> renders as <code>e − log(R)</code>;{" "}
        <code>exp(L) − log(1)</code> renders as <code>exp(L)</code>.
      </p>
      <p>
        The <em>snapped</em> form is shown — leaves with no clear softmax
        winner are filled in by argmax, and gates with sigmoids that
        haven&apos;t fully crisped are thresholded at 0.5. This mirrors what
        the trainer evaluates when it computes <code>snap_rmse</code>.
        Atoms or operators inferred this way are highlighted{" "}
        <span className="text-[var(--chart-5)]">amber</span> with a dotted
        underline so you can still see where the uncertainty sits without
        losing the function&apos;s structure.
      </p>
    </div>
  );
}

function Legend() {
  return (
    <div className="rounded-md border bg-card/30 p-3 space-y-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-semibold">Legend</span>
        <InfoTooltip maxWidth={420}>
          <TopologyHelp />
        </InfoTooltip>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-muted-foreground">
        <LegendRow icon={<NodeSwatch label="Ω" />}>
          <span className="text-foreground">EML primitive</span> — every
          internal node combines its two inputs via <code>eml_exact</code>.
        </LegendRow>
        <LegendRow icon={<NodeSwatch label="x" leaf />}>
          <span className="text-foreground">leaf</span> — confident pick
          from <code>{`{1, x, y}`}</code>.
        </LegendRow>
        <LegendRow icon={<NodeSwatch label="?" dashed />}>
          <span className="text-foreground">uncertain</span> — softmax /
          sigmoid not yet snapped (probabilities shown under leaves).
        </LegendRow>
        <LegendRow icon={<EdgeSwatch />}>
          <span className="text-foreground">solid edge</span> — child
          subtree&apos;s value flows into the parent EML op.
        </LegendRow>
        <LegendRow icon={<EdgeSwatch dashed withBadge />}>
          <span className="text-foreground">dashed edge with</span>{" "}
          <span className="font-mono">1</span> badge — input bypassed:
          replaced with the constant <code>1+0i</code>.
        </LegendRow>
        <LegendRow icon={<EdgeSwatch dashed muted />}>
          <span className="text-foreground">faded dashed</span> — dead
          branch: ancestor bypassed it, the value can&apos;t reach the root.
        </LegendRow>
        <LegendRow icon={<NodeSwatch label="?" amber />}>
          <span className="text-[var(--chart-5)]">amber outline</span> —
          uncertainty in the active path (real ambiguity, can affect
          generalization).
        </LegendRow>
        <LegendRow icon={<NodeSwatch label="?" red />}>
          <span className="text-destructive">red outline</span> — diff:
          this node differs from the comparison seed&apos;s topology.
        </LegendRow>
      </div>
    </div>
  );
}

function LegendRow({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0">{icon}</span>
      <span className="leading-snug">{children}</span>
    </div>
  );
}

function NodeSwatch({
  label,
  leaf,
  dashed,
  amber,
  red,
}: {
  label: string;
  leaf?: boolean;
  dashed?: boolean;
  amber?: boolean;
  red?: boolean;
}) {
  const stroke = red
    ? "var(--destructive)"
    : amber
    ? "var(--chart-5)"
    : "var(--foreground)";
  const strokeWidth = red || amber ? 2 : 1.2;
  return (
    <svg width={20} height={16} aria-hidden="true">
      {leaf ? (
        <rect
          x={2}
          y={2}
          width={16}
          height={12}
          rx={3}
          fill="var(--card)"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={dashed ? "3 2" : undefined}
        />
      ) : (
        <circle
          cx={10}
          cy={8}
          r={7}
          fill="var(--card)"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={dashed ? "3 2" : undefined}
        />
      )}
      <text
        x={10}
        y={11}
        textAnchor="middle"
        fontSize={9}
        fontFamily="var(--font-mono)"
        // No italic special-case: lowercase Greek (ε) was traditionally
        // italicized; uppercase Greek (Ω) renders upright in math.
        fontStyle={undefined}
        fill="currentColor"
      >
        {label}
      </text>
    </svg>
  );
}

function EdgeSwatch({
  dashed,
  muted,
  withBadge,
}: {
  dashed?: boolean;
  muted?: boolean;
  withBadge?: boolean;
}) {
  return (
    <svg width={36} height={16} aria-hidden="true" opacity={muted ? 0.4 : 1}>
      <line
        x1={2}
        y1={2}
        x2={34}
        y2={14}
        stroke="currentColor"
        strokeWidth={1.4}
        strokeOpacity={muted ? 0.3 : 0.6}
        strokeDasharray={dashed ? "3 2" : undefined}
      />
      {withBadge && (
        <>
          <circle
            cx={14}
            cy={6}
            r={5}
            fill="var(--background)"
            stroke="currentColor"
            strokeOpacity={0.4}
            strokeWidth={0.8}
          />
          <text
            x={14}
            y={9}
            textAnchor="middle"
            fontSize={7}
            fontFamily="var(--font-mono)"
            fill="currentColor"
            fillOpacity={0.7}
          >
            1
          </text>
        </>
      )}
    </svg>
  );
}

function TopologyHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        <span className="font-semibold">EML tree</span>: a fixed-depth full
        binary tree where every internal node applies a single algebraic
        primitive, <code>eml_exact(left, right)</code>, to its two complex
        inputs. The leaves are picked from{" "}
        <code>{`{1, x, y}`}</code> (the inputs to the regression problem).
      </p>
      <p>
        <span className="font-semibold">Bypass gates</span>: at each
        internal node, two binary flags decide whether the EML op&apos;s
        left and right inputs are the corresponding{" "}
        <em>child subtree&apos;s value</em> or the constant{" "}
        <code>1+0i</code>. A bypassed input means that whole subtree
        becomes a don&apos;t-care — its leaves are still emitted by the
        snap process but they don&apos;t influence the output.
      </p>
      <p>
        <span className="font-semibold">Active vs dead</span>: a node is{" "}
        <em>active</em> if its value reaches the root, <em>dead</em> if
        any ancestor bypassed it. Uncertainty in dead nodes is harmless
        (the trainer never had a gradient signal to crisp them up);
        uncertainty in active nodes is real ambiguity that can hurt
        generalization.
      </p>
    </div>
  );
}

function UncertaintyAnalysis({ run }: { run: PerSeedRun }) {
  if (!run.expression) return null;
  const annotated = annotateExpression(run.expression);
  const c = annotated.counts;
  const totalUncertainActive = c.leavesUncertainActive + c.gatesUncertainActive;
  const totalUncertainDead = c.leavesUncertainDead + c.gatesUncertainDead;
  return (
    <div className="rounded-md border bg-card/30 p-3 text-xs space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="font-semibold">Uncertainty analysis</span>
      </div>
      <div className="text-muted-foreground leading-relaxed">
        <span className="font-mono tabular-nums text-foreground">
          {totalUncertainActive}
        </span>{" "}
        uncertain node{totalUncertainActive === 1 ? "" : "s"} in the{" "}
        <span className="text-[var(--chart-5)]">active path</span> ·{" "}
        <span className="font-mono tabular-nums text-foreground">
          {totalUncertainDead}
        </span>{" "}
        in dead branches (don&apos;t-cares).
        {totalUncertainActive === 0 && totalUncertainDead > 0 && (
          <>
            {" "}
            All ambiguity sits under closed gates — topology is functionally
            determined.
          </>
        )}
        {totalUncertainActive > 0 && run.fit_success && Number.isFinite(run.gen_mse) && run.gen_mse > 1e-10 && (
          <>
            {" "}
            Active-path uncertainty correlates with this seed&apos;s
            generalization gap (gen_mse = {fmtSci(run.gen_mse)}).
          </>
        )}
      </div>
    </div>
  );
}

function ComparePicker({
  focused,
  allRuns,
  value,
  onChange,
}: {
  focused: PerSeedRun;
  allRuns: PerSeedRun[];
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  // Default to other seeds in the same strategy, sorted by seed.
  const candidates = useMemo(() => {
    return allRuns
      .filter(
        (r) =>
          !(r.seed === focused.seed && r.strategy === focused.strategy) &&
          r.expression != null,
      )
      .sort((a, b) => {
        if (a.strategy !== b.strategy) {
          if (a.strategy === focused.strategy) return -1;
          if (b.strategy === focused.strategy) return 1;
          return a.strategy.localeCompare(b.strategy);
        }
        return a.seed - b.seed;
      });
  }, [allRuns, focused.seed, focused.strategy]);

  return (
    <div className="flex items-center gap-2">
      <Select
        value={value ?? ""}
        onValueChange={(v) => onChange(v || null)}
      >
        <SelectTrigger className="flex-1">
          <SelectValue placeholder="Pick another (seed, strategy)…" />
        </SelectTrigger>
        <SelectContent>
          {candidates.map((r) => (
            <SelectItem key={`${r.seed}-${r.strategy}`} value={`${r.seed}-${r.strategy}`}>
              <span className="font-mono">
                seed {r.seed} · {r.strategy}
              </span>
              <span className="ml-2 text-xs text-muted-foreground">
                {r.fit_success ? "fit" : "no-fit"} · n_unc {r.n_uncertain}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value && (
        <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
          Clear
        </Button>
      )}
    </div>
  );
}

function DiffView({ a, b }: { a: PerSeedRun; b: PerSeedRun }) {
  if (!a.expression || !b.expression) return null;
  const diff = useMemo(
    () => diffExpressions(a.expression!, b.expression!),
    [a.expression, b.expression],
  );

  return (
    <div className="space-y-3">
      <div className="text-xs text-muted-foreground">
        <span className="font-mono tabular-nums text-foreground">
          {diff.divergentLeaves}
        </span>{" "}
        leaf diff{diff.divergentLeaves === 1 ? "" : "s"} ·{" "}
        <span className="font-mono tabular-nums text-foreground">
          {diff.divergentGates}
        </span>{" "}
        gate diff{diff.divergentGates === 1 ? "" : "s"} highlighted in red.
        Soft-probability differences between two uncertain nodes are not flagged.
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-md border bg-card/50 p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <span>seed {a.seed} · {a.strategy}</span>
            <FitBadge run={a} />
          </div>
          <SeedExpressionTree expression={a.expression!} diff={diff} compact />
        </div>
        <div className="rounded-md border bg-card/50 p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <span>seed {b.seed} · {b.strategy}</span>
            <FitBadge run={b} />
          </div>
          <SeedExpressionTree expression={b.expression!} diff={diff} compact />
        </div>
      </div>
    </div>
  );
}
