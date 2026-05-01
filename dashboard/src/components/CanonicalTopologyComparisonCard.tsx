"use client";

import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { SeedExpressionTree } from "@/components/SeedExpressionTree";
import { groupByTopology } from "@/lib/expression-formula";
import type { Expr, TopologyClass } from "@/lib/expression-formula";
import { snapToCanonicalForm } from "@/lib/expression-tree";
import type { PerSeedRun } from "@/lib/types";

interface Props {
  runsA: PerSeedRun[];
  runsB: PerSeedRun[];
  labelA?: string;
  labelB?: string;
}

/**
 * Side-by-side canonical topology summary for A vs B comparison. Computes
 * the modal fit-success class for each run independently. If both runs
 * converged to the same canonical form the card collapses to a single
 * tree with a "shape preserved" callout — that's the most valuable signal
 * for cross-run comparison ("did the change keep the answer or change
 * it?"). If they differ, the trees render side-by-side with their
 * respective formulas and seed-count shares.
 */
export function CanonicalTopologyComparisonCard({
  runsA,
  runsB,
  labelA = "A",
  labelB = "B",
}: Props) {
  const modalA = useTopModal(runsA);
  const modalB = useTopModal(runsB);

  // Hide if neither side has any fit-success seeds — no canonical to surface.
  if (!modalA && !modalB) return null;

  const sameShape =
    modalA != null &&
    modalB != null &&
    modalA.cls.key === modalB.cls.key;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          Canonical fit topology — {labelA} vs {labelB}
        </CardTitle>
        <CardDescription className="text-xs">
          Modal snapped expression for each run&apos;s fit-success seeds.
        </CardDescription>
        <CardAction>
          <InfoTooltip maxWidth={420}>
            <div className="space-y-2 text-xs leading-relaxed">
              <p>
                The shape each run&apos;s fit-success population converged
                to. Same key means the runs structurally agree on the
                answer (a strong signal that the change between A and B
                preserved correctness); different keys means the change
                shifted which symbolic form fits.
              </p>
              <p>
                Each side groups its fit-success seeds by snapped-form
                equivalence and shows the modal class. Hidden when neither
                side has any fit-success seeds.
              </p>
            </div>
          </InfoTooltip>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {sameShape ? (
          <SameShapeView
            modalA={modalA!}
            modalB={modalB!}
            labelA={labelA}
            labelB={labelB}
          />
        ) : (
          <DifferingShapeView
            modalA={modalA}
            modalB={modalB}
            labelA={labelA}
            labelB={labelB}
          />
        )}
      </CardContent>
    </Card>
  );
}

interface ModalView {
  cls: TopologyClass;
  total: number;
  share: number;
  classCount: number;
}

function useTopModal(runs: PerSeedRun[]): ModalView | null {
  return useMemo(() => {
    const fits = runs.filter((r) => r.fit_success && r.expression);
    if (fits.length === 0) return null;
    const classes = groupByTopology(fits);
    if (classes.length === 0) return null;
    const cls = classes[0];
    return {
      cls,
      total: fits.length,
      share: (100 * cls.runs.length) / fits.length,
      classCount: classes.length,
    };
  }, [runs]);
}

function SameShapeView({
  modalA,
  modalB,
  labelA,
  labelB,
}: {
  modalA: ModalView;
  modalB: ModalView;
  labelA: string;
  labelB: string;
}) {
  return (
    <>
      <div className="rounded-md border bg-card/30 p-3 space-y-2">
        <p className="text-sm leading-relaxed">
          <span className="font-semibold text-[var(--chart-1)]">
            Shape preserved.
          </span>{" "}
          Both runs converged to the same canonical form.{" "}
          <span className="font-mono">{labelA}</span>:{" "}
          <span className="font-mono tabular-nums">
            {modalA.cls.runs.length}/{modalA.total}
          </span>{" "}
          ({modalA.share.toFixed(1)}%) ·{" "}
          <span className="font-mono">{labelB}</span>:{" "}
          <span className="font-mono tabular-nums">
            {modalB.cls.runs.length}/{modalB.total}
          </span>{" "}
          ({modalB.share.toFixed(1)}%) of fit-success seeds.
        </p>
      </div>
      <div className="rounded-md border bg-card/50 p-4 font-mono text-base break-words leading-relaxed">
        <ReadOnlyFormula expr={modalA.cls.expr} />
      </div>
      <div className="rounded-md border bg-card/50 p-3">
        <SeedExpressionTree
          expression={snapToCanonicalForm(modalA.cls.representative.expression!)}
        />
      </div>
    </>
  );
}

function DifferingShapeView({
  modalA,
  modalB,
  labelA,
  labelB,
}: {
  modalA: ModalView | null;
  modalB: ModalView | null;
  labelA: string;
  labelB: string;
}) {
  return (
    <>
      <div className="rounded-md border bg-card/30 p-3">
        <p className="text-sm leading-relaxed">
          <span className="font-semibold text-destructive">Shape changed.</span>{" "}
          {modalA && modalB
            ? "The two runs converged to different canonical forms."
            : modalA
            ? `${labelB} has no fit-success seeds; only ${labelA}'s shape is shown.`
            : `${labelA} has no fit-success seeds; only ${labelB}'s shape is shown.`}
        </p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {modalA && (
          <SidePanel
            label={labelA}
            modal={modalA}
            accentColor="var(--compare-a)"
          />
        )}
        {modalB && (
          <SidePanel
            label={labelB}
            modal={modalB}
            accentColor="var(--compare-b)"
          />
        )}
      </div>
    </>
  );
}

function SidePanel({
  label,
  modal,
  accentColor,
}: {
  label: string;
  modal: ModalView;
  accentColor: string;
}) {
  return (
    <div className="rounded-md border bg-card/50 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <span
          className="font-mono text-sm font-semibold"
          style={{ color: accentColor }}
        >
          {label}
        </span>
        <span className="text-xs text-muted-foreground">
          <span className="font-mono tabular-nums text-foreground">
            {modal.cls.runs.length}
          </span>
          /{modal.total} (
          {modal.share.toFixed(1)}%)
          {modal.classCount > 1 &&
            ` · modal of ${modal.classCount} class${modal.classCount === 1 ? "" : "es"}`}
        </span>
      </div>
      <div className="rounded-md border bg-card/50 p-3 font-mono text-sm break-words leading-relaxed">
        <ReadOnlyFormula expr={modal.cls.expr} />
      </div>
      <SeedExpressionTree
        expression={snapToCanonicalForm(modal.cls.representative.expression!)}
        compact
      />
    </div>
  );
}

/** Read-only formula renderer — same as the single-run canonical card. */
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
