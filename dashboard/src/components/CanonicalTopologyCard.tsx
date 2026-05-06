"use client";

import { useMemo } from "react";
import { Mountain, Sparkles } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { SeedExpressionTree } from "@/components/SeedExpressionTree";
import { FormulaHeatmaps } from "@/components/FormulaHeatmaps";
import { FormulaFitPlot } from "@/components/FormulaFitPlot";
import { groupByTopology } from "@/lib/expression-formula";
import { snapToCanonicalForm } from "@/lib/expression-tree";
import { isKnownTarget } from "@/lib/target-functions";
import type { Expr } from "@/lib/expression-formula";
import type { PerSeedRun } from "@/lib/types";

interface Props {
  runs: PerSeedRun[];
  /** Target function name for the surface visualization. When provided
   *  and known, the card renders a 3-up heatmap thumbnail showing the
   *  canonical formula's surface vs the target. */
  targetFn?: string;
  /** Click handler — opens the drilldown for the representative seed. */
  onInspect?: (run: PerSeedRun) => void;
}

/**
 * Summary card surfacing the shape that fit-success seeds converged to.
 * Groups fit seeds by snapped-form equivalence (same standard-form string =
 * same class), shows the largest class's formula and tree, and notes the
 * share. Hidden entirely when no seeds reached fit-success — those runs
 * (e.g. d6) have nothing canonical to surface.
 *
 * Equivalence is computed from the snapped form, mirroring what the trainer
 * actually evaluates against the target — so two seeds whose continuous
 * trees haven't fully crisped but snap to the same discrete topology are
 * treated as the same class. This is the right semantic for "what shape
 * does this run produce".
 */
export function CanonicalTopologyCard({ runs, targetFn, onInspect }: Props) {
  const fitSuccessRuns = useMemo(
    () => runs.filter((r) => r.fit_success && r.expression),
    [runs],
  );

  const classes = useMemo(
    () => groupByTopology(fitSuccessRuns),
    [fitSuccessRuns],
  );

  if (fitSuccessRuns.length === 0 || classes.length === 0) {
    return null;
  }

  const total = fitSuccessRuns.length;
  const modal = classes[0];
  const modalShare = (100 * modal.runs.length) / total;
  const minorityClasses = classes.slice(1);
  const minorityCount = minorityClasses.reduce(
    (acc, c) => acc + c.runs.length,
    0,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          Canonical fit topology
        </CardTitle>
        <CardDescription className="text-xs">
          Modal snapped expression among the {total} fit-success seed
          {total === 1 ? "" : "s"} in this run.
        </CardDescription>
        <CardAction>
          <InfoTooltip maxWidth={420}>
            <div className="space-y-2 text-xs leading-relaxed">
              <p>
                Two seeds belong to the same topology class iff their{" "}
                <em>snapped</em> trees produce identical standard-form
                expressions (after applying argmax for soft leaves and the
                0.5 threshold for soft gates). This mirrors what the trainer
                evaluates when computing <code>snap_rmse</code>, so a seed
                whose continuous tree hasn&apos;t fully crisped but{" "}
                <em>would</em> snap to the same discrete shape as another
                seed is considered equivalent.
              </p>
              <p>
                The card shows only the modal class — the most-common shape
                fit-success seeds converged to. When the population splits
                across several classes, the share number tells you whether
                the modal form is dominant (→ canonical) or just one of
                several (→ heterogeneous run, look at the drilldown for the
                full picture).
              </p>
            </div>
          </InfoTooltip>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
        <ShareHeadline
          modalCount={modal.runs.length}
          total={total}
          modalShare={modalShare}
          classCount={classes.length}
        />
        <div className="rounded-md border bg-card/50 p-4 font-mono text-base break-words leading-relaxed">
          <ReadOnlyFormula expr={modal.expr} />
        </div>
        {/* Tree + fit plot side-by-side at md+. The tree shows the
            symbolic topology; the fit plot confirms it numerically.
            Both wrapped in matching card chrome so they read as paired
            views of the same expression. Falls back to full-width tree
            when the target isn't known.
            Render the snapped/canonical form on the tree side, not the
            representative's residual continuous-tree state. All 122
            seeds in the modal class snap to the same discrete
            topology — per-seed softness is rendering noise here. */}
        {targetFn && isKnownTarget(targetFn) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-md border bg-card/50 p-3">
              <SeedExpressionTree
                expression={snapToCanonicalForm(modal.representative.expression!)}
              />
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
              <FormulaFitPlot expr={modal.expr} targetFn={targetFn} />
            </div>
          </div>
        ) : (
          <div className="rounded-md border bg-card/50 p-3">
            <SeedExpressionTree
              expression={snapToCanonicalForm(modal.representative.expression!)}
            />
          </div>
        )}
        {targetFn && isKnownTarget(targetFn) && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Mountain className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h4 className="text-sm font-semibold">Surface vs target</h4>
              <InfoTooltip maxWidth={460}>
                <SurfaceVsTargetHelp />
              </InfoTooltip>
            </div>
            <FormulaHeatmaps
              expr={modal.expr}
              targetFn={targetFn}
              hideStaticCaption
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>
            Representative: seed{" "}
            <span className="font-mono tabular-nums text-foreground">
              {modal.representative.seed}
            </span>{" "}
            (
            <span className="font-mono">{modal.representative.strategy}</span>)
            · snap_rmse{" "}
            <span className="font-mono tabular-nums">
              {modal.representative.snap_rmse.toExponential(2)}
            </span>
          </span>
          {onInspect && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onInspect(modal.representative)}
              className="ml-auto"
            >
              Inspect seed
            </Button>
          )}
        </div>
        {minorityClasses.length > 0 && (
          <div className="text-xs text-muted-foreground border-t pt-3">
            <span className="text-foreground">Other classes:</span>{" "}
            {minorityCount} seed{minorityCount === 1 ? "" : "s"} across{" "}
            {minorityClasses.length} distinct topolog
            {minorityClasses.length === 1 ? "y" : "ies"}{" "}
            ({minorityClasses
              .slice(0, 5)
              .map((c) => `${c.runs.length}`)
              .join(", ")}
            {minorityClasses.length > 5 ? ", …" : ""} seeds each). Click
            individual dots in the per-seed plot below to inspect divergent
            shapes.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Read-only formula renderer (snapped-only, no per-atom uncertainty
 *  styling — the canonical form is the same regardless of which seed in
 *  the class produced it). */
function ReadOnlyFormula({ expr }: { expr: Expr }) {
  if (expr.kind === "atom") return <span>{expr.symbol}</span>;
  const leftIsOne = expr.left.kind === "atom" && expr.left.symbol === "1";
  const rightIsOne = expr.right.kind === "atom" && expr.right.symbol === "1";
  if (leftIsOne && rightIsOne) return <span>e</span>;
  if (leftIsOne) {
    return (
      <span>
        e − log(<ReadOnlyFormula expr={expr.right} />)
      </span>
    );
  }
  if (rightIsOne) {
    return (
      <span>
        exp(<ReadOnlyFormula expr={expr.left} />)
      </span>
    );
  }
  return (
    <span>
      exp(<ReadOnlyFormula expr={expr.left} />) − log(
      <ReadOnlyFormula expr={expr.right} />)
    </span>
  );
}

function ShareHeadline({
  modalCount,
  total,
  modalShare,
  classCount,
}: {
  modalCount: number;
  total: number;
  modalShare: number;
  classCount: number;
}) {
  const dominant = modalShare >= 75;
  const split = classCount > 1;
  return (
    <p className="text-sm leading-relaxed">
      <span className="font-mono tabular-nums text-foreground">
        {modalCount}
      </span>{" "}
      of{" "}
      <span className="font-mono tabular-nums text-foreground">{total}</span>{" "}
      fit-success seeds (
      <span className="font-mono tabular-nums">{modalShare.toFixed(1)}%</span>)
      converged to this shape
      {!split && " — the entire fit-success population shares one canonical form."}
      {split && dominant &&
        ` — clearly canonical, with ${classCount - 1} minority shape${
          classCount - 1 === 1 ? "" : "s"
        }.`}
      {split && !dominant &&
        ` — fit-success splits across ${classCount} topologies, the modal one shown.`}
    </p>
  );
}

function FitPlotHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        Truth vs prediction across the 21×21 training grid, samples
        sorted by truth ascending. The x-axis is sample index after the
        sort — there's no spatial meaning to position. Both lines share
        the y-axis (function output value).
      </p>
      <p>
        <span className="font-semibold">Fit-success</span> seeds:
        lines coincide (prediction sits on top of truth). Failure modes
        read as visible deviation —{' '}
        <span className="font-semibold">cc-to-0</span> stays flat at
        zero,{' '}
        <span className="font-semibold">cc-to-e</span> stays flat at
        e ≈ 2.718,{' '}
        <span className="font-semibold">wrong shape</span> traces a
        visibly different curve. Cells where the prediction goes complex
        render as gaps in the prediction line.
      </p>
    </div>
  );
}

function SurfaceVsTargetHelp() {
  return (
    <div className="space-y-2 text-xs leading-relaxed">
      <p>
        Three side-by-side 2D heatmaps for the modal expression:
        target, prediction, and pointwise residual (prediction − target).
        Confirms the modal topology evaluates to the target function over
        the training-grid range.
      </p>
      <p>
        Lattice: 81×81 over [1, 3]² (x → right, y → up). Shared color
        range across target / prediction so they're directly comparable;
        residual uses a symmetric-log diverging scale with linthresh =
        1e-6. Blank cells (transparent) indicate{' '}
        <span className="font-mono">|imag| &gt; 1e-6</span> or
        non-finite output — categorically complex regions, not data
        missing.
      </p>
    </div>
  );
}

