/**
 * Translate a snapped EML tree into a standard-math expression.
 *
 * The EML primitive is a single algebraic combinator:
 *     EML[L, R] = exp(L) - log(R)        // see tree_prototype_torch_v16_final.py:137
 *
 * So the tree at every internal node computes `exp(left) - log(right)`,
 * where each input is either a child subtree's value or — when the
 * corresponding bypass gate snaps to 1 — the constant 1+0i.
 *
 * Standard-form simplifications applied at format time:
 *   exp(1) - log(R)  → e - log(R)
 *   exp(L) - log(1)  → exp(L)            (log(1) = 0)
 *   exp(1) - log(1)  → e
 *
 * Uncertain leaves and gates do NOT short-circuit to "?". We always emit
 * the *snapped* form (argmax for leaves, 0.5 threshold for gates) so the
 * formula reflects what the trainer actually evaluates. Per-atom and
 * per-node confidence is preserved on the AST so callers can style
 * uncertain regions (italic, amber, etc.) without losing the structure.
 */

import type { SeedExpression } from "@/lib/types";
import { gateFlatIndex } from "@/lib/expression-tree";

export type Expr =
  | { kind: "atom"; symbol: "1" | "x" | "y"; confident: boolean }
  | { kind: "eml"; left: Expr; right: Expr; confident: boolean };

const LEAF_NAMES = ["1", "x", "y"] as const;

/** Build the expression AST. Uses argmax for uncertain leaves and the 0.5
 *  threshold for uncertain gates, mirroring what `hard_project_inplace_batched`
 *  does in the trainer. */
export function treeToExpression(snap: SeedExpression): Expr {
  const { depth, leaves, gates } = snap;

  function buildAt(level: number, pos: number): Expr {
    if (level === depth) {
      const leaf = leaves[pos];
      if (leaf.confident) {
        return { kind: "atom", symbol: leaf.choice, confident: true };
      }
      // Argmax of the soft probabilities.
      let bestIdx = 0;
      for (let i = 1; i < leaf.probs.length; i += 1) {
        if (leaf.probs[i] > leaf.probs[bestIdx]) bestIdx = i;
      }
      return { kind: "atom", symbol: LEAF_NAMES[bestIdx], confident: false };
    }
    const gate = gates[gateFlatIndex(depth, level, pos)];
    const leftBypassed = gate.confident
      ? gate.left === 1
      : gate.left > 0.5;
    const rightBypassed = gate.confident
      ? gate.right === 1
      : gate.right > 0.5;
    const left: Expr = leftBypassed
      ? { kind: "atom", symbol: "1", confident: gate.confident }
      : buildAt(level + 1, 2 * pos);
    const right: Expr = rightBypassed
      ? { kind: "atom", symbol: "1", confident: gate.confident }
      : buildAt(level + 1, 2 * pos + 1);
    return { kind: "eml", left, right, confident: gate.confident };
  }

  return buildAt(0, 0);
}

/** Plain-text render with bypass simplifications. */
export function formatExpression(expr: Expr): string {
  if (expr.kind === "atom") return expr.symbol;
  const leftIsOne = expr.left.kind === "atom" && expr.left.symbol === "1";
  const rightIsOne = expr.right.kind === "atom" && expr.right.symbol === "1";
  if (leftIsOne && rightIsOne) return "e";
  if (leftIsOne) return `e - log(${formatExpression(expr.right)})`;
  if (rightIsOne) return `exp(${formatExpression(expr.left)})`;
  return `exp(${formatExpression(expr.left)}) - log(${formatExpression(expr.right)})`;
}

/**
 * Stats useful for surfacing in a tooltip / aside.
 */
export interface FormulaStats {
  /** Atoms whose source was uncertain (soft, not yet snapped). */
  uncertainAtoms: number;
  /** EML applications whose bypass gate was uncertain. */
  uncertainOps: number;
  /** Total EML applications surviving bypass simplification. */
  emlOps: number;
}

/**
 * Group runs by their snapped-formula equivalence class. Two runs are in the
 * same class iff their snapped trees produce identical standard-form strings.
 * Returns classes sorted by size descending; each class carries the formula
 * key, the runs in it, and a representative run (lowest snap_rmse) for
 * "inspect this seed" linking. Runs without an `expression` field are
 * skipped — older metrics files predate the export.
 */
export interface TopologyClass {
  key: string;
  /** AST of the canonical form — useful for rendering. */
  expr: Expr;
  /** All runs that snap to this exact form. */
  runs: import("@/lib/types").PerSeedRun[];
  /** Representative — pick the smallest snap_rmse. */
  representative: import("@/lib/types").PerSeedRun;
}

export function groupByTopology(
  runs: readonly import("@/lib/types").PerSeedRun[],
): TopologyClass[] {
  const buckets = new Map<string, { expr: Expr; runs: import("@/lib/types").PerSeedRun[] }>();
  for (const r of runs) {
    if (!r.expression) continue;
    const ast = treeToExpression(r.expression);
    const key = formatExpression(ast);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.runs.push(r);
    } else {
      buckets.set(key, { expr: ast, runs: [r] });
    }
  }
  const classes: TopologyClass[] = [];
  for (const [key, { expr, runs: cls }] of buckets) {
    const sorted = [...cls].sort((a, b) => {
      const av = Number.isFinite(a.snap_rmse) ? a.snap_rmse : Infinity;
      const bv = Number.isFinite(b.snap_rmse) ? b.snap_rmse : Infinity;
      return av - bv;
    });
    classes.push({ key, expr, runs: sorted, representative: sorted[0] });
  }
  classes.sort((a, b) => b.runs.length - a.runs.length);
  return classes;
}

/** Failure-mode taxonomy (heuristic classification). See
 *  `bench_reports/FAILURE_MODE_ANALYSIS.md` for definitions and rationale. */
export type FailureMode = "constant" | "single_variable" | "wrong_shape";

/** Classify a snapped expression by which input variables it uses. Used
 *  by the no-fit failure-mode card to group seeds by mechanistic
 *  failure type rather than just by formula identity. */
export function classifyFailureMode(expr: Expr): FailureMode {
  const used = new Set<"x" | "y">();
  function walk(e: Expr): void {
    if (e.kind === "atom") {
      if (e.symbol === "x" || e.symbol === "y") used.add(e.symbol);
    } else {
      walk(e.left);
      walk(e.right);
    }
  }
  walk(expr);
  if (used.size === 0) return "constant";
  if (used.size === 1) return "single_variable";
  return "wrong_shape";
}

export function formulaStats(expr: Expr): FormulaStats {
  let uncertainAtoms = 0;
  let uncertainOps = 0;
  let emlOps = 0;

  function walk(e: Expr): void {
    if (e.kind === "atom") {
      if (!e.confident) uncertainAtoms += 1;
      return;
    }
    if (!e.confident) uncertainOps += 1;
    const leftIsOne = e.left.kind === "atom" && e.left.symbol === "1";
    const rightIsOne = e.right.kind === "atom" && e.right.symbol === "1";
    if (!(leftIsOne && rightIsOne)) emlOps += 1;
    walk(e.left);
    walk(e.right);
  }
  walk(expr);
  return { uncertainAtoms, uncertainOps, emlOps };
}
