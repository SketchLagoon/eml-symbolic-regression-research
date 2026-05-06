"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { annotateExpression } from "@/lib/expression-tree";
import type { SeedExpression } from "@/lib/types";
import type { ExpressionDiff } from "@/lib/expression-tree";

interface Props {
  expression: SeedExpression;
  /** Optional diff to visually mark divergent nodes (e.g. cross-seed compare). */
  diff?: ExpressionDiff;
  /** Compact mode shrinks node sizes (used in the side-by-side diff view). */
  compact?: boolean;
}

/**
 * Render a snapped EML tree as SVG. Encodes:
 *  - Leaves bottom-up: 1 / x / y choice for confident leaves, "?" with
 *    probabilities for uncertain ones.
 *  - Internal nodes: each labeled "Ω" (the EML primitive — the symbol
 *    used in Odrzywołek's paper for the eml_exact operator). The node itself
 *    just marks "EML is applied here" — the per-edge bypass state lives in
 *    the edge styling plus an explicit `1` badge on bypassed edges (because
 *    a bypassed edge means the input to the EML op becomes the constant
 *    `1+0i`, not the child's value).
 *  - Active vs dead branches: dead branches (confident bypass on this edge,
 *    or any ancestor bypass) are desaturated and dashed; active branches
 *    have full saturation.
 *  - Active uncertain vs dead uncertain: active-path uncertain nodes are
 *    outlined in amber (real ambiguity) — dead uncertain nodes get the same
 *    dashed treatment as confident dead nodes (don't-cares).
 *  - Diff: if `diff` provided, divergent nodes get a stronger red ring.
 */
export function SeedExpressionTree({ expression, diff, compact = false }: Props) {
  const annotated = useMemo(() => annotateExpression(expression), [expression]);
  const depth = expression.depth;
  const nLeaves = 1 << depth;

  // Layout: node radius scales with depth so deep trees stay readable.
  // Width grows with leaf count so leaves don't overlap.
  const minLeafGap = compact ? 36 : 52;
  const margin = 16;
  const width = Math.max(420, margin * 2 + nLeaves * minLeafGap);
  const levelGap = compact ? 56 : 72;
  const height = margin * 2 + (depth + 1) * levelGap;
  const nodeR = compact ? 14 : 18;

  function nodeX(level: number, pos: number) {
    const slots = 1 << level;
    return margin + ((pos + 0.5) / slots) * (width - margin * 2);
  }
  function nodeY(level: number) {
    return margin + level * levelGap + nodeR;
  }

  const leafDiffSet = diff?.leafDiffs ?? null;
  const gateDiffSet = diff?.gateDiffs ?? null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      role="img"
      aria-label="EML expression tree"
      className="text-foreground"
    >
      {/* Edges first so nodes sit on top */}
      <g>
        {annotated.gateNodes.map((g) => {
          const myX = nodeX(g.level, g.pos);
          const myY = nodeY(g.level);
          const childY = nodeY(g.level + 1);
          const lX = nodeX(g.level + 1, 2 * g.pos);
          const rX = nodeX(g.level + 1, 2 * g.pos + 1);
          // Per-edge state. An edge is "bypassed" when this gate's
          // snapped value for that side is 1 — that means the EML op's
          // input on that side is the constant 1+0i instead of the child
          // subtree. We use snap rules (argmax / 0.5 threshold) for
          // uncertain gates so the tree visually matches the formula.
          // An edge is "dead" when bypassed OR an ancestor bypassed it.
          const leftBypassed = g.gate.confident
            ? g.gate.left === 1
            : g.gate.left > 0.5;
          const rightBypassed = g.gate.confident
            ? g.gate.right === 1
            : g.gate.right > 0.5;
          const leftDead = g.status === "dead" || leftBypassed;
          const rightDead = g.status === "dead" || rightBypassed;
          return (
            <g key={`edges-${g.flatIdx}`}>
              <line
                x1={myX}
                y1={myY}
                x2={lX}
                y2={childY}
                stroke="currentColor"
                strokeWidth={leftDead ? 1 : 1.6}
                strokeOpacity={leftDead ? 0.18 : 0.55}
                strokeDasharray={leftDead ? "4 3" : undefined}
              />
              <line
                x1={myX}
                y1={myY}
                x2={rX}
                y2={childY}
                stroke="currentColor"
                strokeWidth={rightDead ? 1 : 1.6}
                strokeOpacity={rightDead ? 0.18 : 0.55}
                strokeDasharray={rightDead ? "4 3" : undefined}
              />
              {/* "1" badge on bypassed edges — makes explicit that the
                  input to the EML op becomes the constant 1+0i, not the
                  child subtree's value. Only shown on edges where the
                  PARENT is active; dead-subtree edges are bypassed too
                  but their behavior doesn't reach the root, so showing a
                  "1" badge there adds noise without information. */}
              {leftBypassed && g.status === "active" && (
                <BypassBadge
                  cx={myX + (lX - myX) * 0.35}
                  cy={myY + (childY - myY) * 0.35}
                  compact={compact}
                />
              )}
              {rightBypassed && g.status === "active" && (
                <BypassBadge
                  cx={myX + (rX - myX) * 0.35}
                  cy={myY + (childY - myY) * 0.35}
                  compact={compact}
                />
              )}
            </g>
          );
        })}
      </g>

      {/* Internal gate nodes */}
      <g>
        {annotated.gateNodes.map((g) => {
          const cx = nodeX(g.level, g.pos);
          const cy = nodeY(g.level);
          const dead = g.status === "dead";
          const diverged = gateDiffSet?.has(g.flatIdx) ?? false;
          const realUncertainty = !g.gate.confident && !dead;
          return (
            <g
              key={`gate-${g.flatIdx}`}
              opacity={dead ? 0.4 : 1}
            >
              <circle
                cx={cx}
                cy={cy}
                r={nodeR}
                className={cn(
                  "fill-card stroke-foreground/60",
                )}
                fill="var(--card)"
                stroke={
                  diverged
                    ? "var(--destructive)"
                    : realUncertainty
                    ? "var(--chart-5)"
                    : "var(--foreground)"
                }
                strokeWidth={diverged ? 2.5 : realUncertainty ? 2.5 : 1.2}
                strokeOpacity={dead ? 0.5 : 1}
                strokeDasharray={
                  !g.gate.confident ? "3 2" : diverged ? undefined : undefined
                }
              />
              {/* Every internal node is an EML primitive — label it Ω,
                  always (no `?` glyph for uncertain gates). The bypass
                  state is encoded per-edge: dashed/faded for dead, plus
                  an explicit "1" badge on bypassed edges. Continuous-tree
                  uncertainty in the gate is signaled via the dashed
                  border on the node circle, not its label. Uppercase
                  Greek conventionally renders upright in math, hence no
                  italic style. */}
              <text
                x={cx}
                y={cy + 5}
                textAnchor="middle"
                className="font-mono"
                fontSize={compact ? 13 : 15}
                fontWeight={500}
                fill="currentColor"
                fillOpacity={dead ? 0.5 : 0.9}
              >
                Ω
              </text>
            </g>
          );
        })}
      </g>

      {/* Leaves */}
      <g>
        {annotated.leafNodes.map((l) => {
          const cx = nodeX(l.level, l.pos);
          const cy = nodeY(l.level);
          const dead = l.status === "dead";
          const diverged = leafDiffSet?.has(l.flatIdx) ?? false;
          const realUncertainty = !l.leaf.confident && !dead;
          const w = compact ? 30 : 36;
          const h = compact ? 22 : 26;
          return (
            <g
              key={`leaf-${l.flatIdx}`}
              opacity={dead ? 0.45 : 1}
            >
              <rect
                x={cx - w / 2}
                y={cy - h / 2}
                width={w}
                height={h}
                rx={6}
                fill="var(--card)"
                stroke={
                  diverged
                    ? "var(--destructive)"
                    : realUncertainty
                    ? "var(--chart-5)"
                    : "var(--foreground)"
                }
                strokeWidth={diverged ? 2.5 : realUncertainty ? 2.5 : 1.2}
                strokeOpacity={dead ? 0.5 : 1}
                strokeDasharray={!l.leaf.confident ? "3 2" : undefined}
              />
              <text
                x={cx}
                y={cy + 4}
                textAnchor="middle"
                className="font-mono"
                fontSize={compact ? 12 : 13}
                fontWeight={l.leaf.confident ? 600 : 400}
                fill="currentColor"
              >
                {/* Always show the snapped symbol — argmax for soft leaves,
                    confident choice otherwise. The dashed border on the
                    leaf rectangle (and probability annotation below)
                    surfaces the underlying continuous uncertainty. */}
                {leafSnappedSymbol(l.leaf)}
              </text>
              {/* Probability annotation under uncertain leaves */}
              {!l.leaf.confident && !compact && (
                <text
                  x={cx}
                  y={cy + h / 2 + 12}
                  textAnchor="middle"
                  className="font-mono"
                  fontSize={9}
                  fill="currentColor"
                  fillOpacity={0.65}
                >
                  {fmtProb(l.leaf.probs)}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** Argmax of a (potentially uncertain) leaf — the snapped symbol the
 *  trainer would evaluate against. Confident leaves return their `choice`;
 *  uncertain ones return whichever of {1, x, y} has the highest probability. */
function leafSnappedSymbol(
  leaf: import("@/lib/types").ExpressionLeaf,
): "1" | "x" | "y" {
  if (leaf.confident) return leaf.choice;
  const labels = ["1", "x", "y"] as const;
  let best = 0;
  for (let i = 1; i < leaf.probs.length; i += 1) {
    if (leaf.probs[i] > leaf.probs[best]) best = i;
  }
  return labels[best];
}

/** Small "1" badge positioned along a bypassed edge. Communicates that the
 *  EML op receives the constant 1+0i on this side rather than the child
 *  subtree's value. Sits inside a faint pill so it reads as a marker, not
 *  noise from the dashed line. */
function BypassBadge({
  cx,
  cy,
  compact,
}: {
  cx: number;
  cy: number;
  compact: boolean;
}) {
  const r = compact ? 7 : 8;
  return (
    <g aria-hidden="true">
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="var(--background)"
        stroke="currentColor"
        strokeOpacity={0.4}
        strokeWidth={1}
      />
      <text
        x={cx}
        y={cy + 3}
        textAnchor="middle"
        className="font-mono"
        fontSize={compact ? 9 : 10}
        fill="currentColor"
        fillOpacity={0.7}
      >
        1
      </text>
    </g>
  );
}

/** Format probabilities as a tiny "p1/px/py" annotation. Picks the top two
 *  values for compactness. */
function fmtProb(probs: [number, number, number]): string {
  const labels = ["1", "x", "y"];
  const idxs = [0, 1, 2].sort((a, b) => probs[b] - probs[a]);
  const top = idxs[0];
  const second = idxs[1];
  return `${labels[top]}:${(probs[top] * 100).toFixed(0)} ${labels[second]}:${(probs[second] * 100).toFixed(0)}`;
}
