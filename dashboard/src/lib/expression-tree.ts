/**
 * Expression-tree utilities. Maps the flat (leaves, gates) layout the trainer
 * emits onto the conceptual binary tree, and computes which nodes are in the
 * "active path" (i.e. their value can influence the output) vs dead branches.
 *
 * Conventions:
 * - Leaves index 0..n_leaves-1, left-to-right at the bottom.
 * - Gates flat-index 0..n_internal-1; trainer fills bottom-up. For a tree
 *   of depth d, gates at tree-level l (l=0 is root, l=d-1 is leaf-adjacent)
 *   span [2^d - 2^(l+1), 2^d - 2^l). See gateFlatIndex.
 *
 * EML semantics for a gate:
 *   { left: 1 }  → bypass left child (its value is replaced by 1+0i; child
 *                  becomes a don't-care, gradients are dead)
 *   { left: 0 }  → use left child (its value flows into the EML combinator)
 *   ditto for `right`. Uncertain gates are treated conservatively as
 *   "use" — we can't prove the child is dead.
 */

import type { SeedExpression, ExpressionGate, ExpressionLeaf } from "@/lib/types";

/** Flat index of the gate at (level=0..depth-1, pos=0..2^level-1). */
export function gateFlatIndex(depth: number, level: number, pos: number): number {
  const gatesBelow = (1 << depth) - (1 << (level + 1));
  return gatesBelow + pos;
}

/** Inverse of gateFlatIndex — recover (level, pos) from a flat gate index. */
export function gateLevelPos(depth: number, flatIdx: number): { level: number; pos: number } {
  for (let level = depth - 1; level >= 0; level -= 1) {
    const start = (1 << depth) - (1 << (level + 1));
    const count = 1 << level;
    if (flatIdx >= start && flatIdx < start + count) {
      return { level, pos: flatIdx - start };
    }
  }
  // unreachable for valid input
  return { level: 0, pos: 0 };
}

export type NodeStatus = "active" | "dead" | "active-uncertain";

export interface AnnotatedNode {
  /** Tree level: 0=root, depth-1=just-above-leaves, depth=leaves. */
  level: number;
  /** Position within level, left-to-right (0-indexed). */
  pos: number;
  /** Active = value flows to root. Dead = parent bypassed it. */
  status: "active" | "dead";
  /** True if this node's parent gate is itself uncertain (so "active" is
   *  conservative — could be partially dead). Helps the viz signal "yes
   *  this is uncertain but probably benign". */
  parentUncertain: boolean;
}

export interface AnnotatedExpression {
  depth: number;
  /** All internal gates indexed by (level, pos). Level 0..depth-1. */
  gateNodes: (AnnotatedNode & { gate: ExpressionGate; flatIdx: number })[];
  /** All leaves indexed left-to-right (level=depth, pos=0..n_leaves-1). */
  leafNodes: (AnnotatedNode & { leaf: ExpressionLeaf; flatIdx: number })[];
  /** Counts useful for headline metadata. */
  counts: {
    leavesActive: number;
    leavesDead: number;
    leavesUncertainActive: number;
    leavesUncertainDead: number;
    gatesActive: number;
    gatesDead: number;
    gatesUncertainActive: number;
    gatesUncertainDead: number;
  };
}

/**
 * Walk the tree top-down, propagating active/dead status from parent gate
 * decisions. The root is always active. For each gate, "left=1" means the
 * left child subtree is dead; "left=0" means active. Uncertain sides are
 * conservatively treated as active (we can't prove they're dead).
 */
export function annotateExpression(expr: SeedExpression): AnnotatedExpression {
  const { depth, gates, leaves } = expr;
  // status[level][pos] = "active" | "dead"
  // parentUncertain[level][pos] = boolean
  const status: ("active" | "dead")[][] = [];
  const parentUncertain: boolean[][] = [];
  for (let l = 0; l <= depth; l += 1) {
    status.push(new Array(1 << l).fill("dead"));
    parentUncertain.push(new Array(1 << l).fill(false));
  }
  status[0][0] = "active"; // root

  for (let l = 0; l < depth; l += 1) {
    for (let p = 0; p < 1 << l; p += 1) {
      const myStatus = status[l][p];
      const myParentUncertain = parentUncertain[l][p];
      const idx = gateFlatIndex(depth, l, p);
      const gate = gates[idx];
      // Snap-based bypass — uncertain gates use the same 0.5 threshold the
      // trainer applies in `hard_project_inplace_batched`. This keeps the
      // tree's active/dead encoding consistent with the symbolic formula:
      // a gate whose sigmoid sits at 0.6 will both render as bypassed AND
      // show its right subtree as dead, matching the snapped expression.
      const leftBypassed = gate.confident ? gate.left === 1 : gate.left > 0.5;
      const rightBypassed = gate.confident ? gate.right === 1 : gate.right > 0.5;
      // If I'm dead, both children are dead. If I'm active, child status
      // depends on my gate's snapped bypass decision.
      const leftDead = myStatus === "dead" || leftBypassed;
      const rightDead = myStatus === "dead" || rightBypassed;
      // Inherited uncertainty: if my parent was uncertain OR my gate is
      // uncertain (and I'm active), the children inherit it.
      const childUnc = myParentUncertain || (myStatus === "active" && !gate.confident);
      status[l + 1][2 * p] = leftDead ? "dead" : "active";
      status[l + 1][2 * p + 1] = rightDead ? "dead" : "active";
      parentUncertain[l + 1][2 * p] = childUnc;
      parentUncertain[l + 1][2 * p + 1] = childUnc;
    }
  }

  const counts = {
    leavesActive: 0,
    leavesDead: 0,
    leavesUncertainActive: 0,
    leavesUncertainDead: 0,
    gatesActive: 0,
    gatesDead: 0,
    gatesUncertainActive: 0,
    gatesUncertainDead: 0,
  };

  const gateNodes = gates.map((g, flatIdx) => {
    const { level, pos } = gateLevelPos(depth, flatIdx);
    const node: AnnotatedNode & { gate: ExpressionGate; flatIdx: number } = {
      level,
      pos,
      status: status[level][pos],
      parentUncertain: parentUncertain[level][pos],
      gate: g,
      flatIdx,
    };
    if (node.status === "active") {
      counts.gatesActive += 1;
      if (!g.confident) counts.gatesUncertainActive += 1;
    } else {
      counts.gatesDead += 1;
      if (!g.confident) counts.gatesUncertainDead += 1;
    }
    return node;
  });

  const leafNodes = leaves.map((leaf, flatIdx) => {
    const node: AnnotatedNode & { leaf: ExpressionLeaf; flatIdx: number } = {
      level: depth,
      pos: flatIdx,
      status: status[depth][flatIdx],
      parentUncertain: parentUncertain[depth][flatIdx],
      leaf,
      flatIdx,
    };
    if (node.status === "active") {
      counts.leavesActive += 1;
      if (!leaf.confident) counts.leavesUncertainActive += 1;
    } else {
      counts.leavesDead += 1;
      if (!leaf.confident) counts.leavesUncertainDead += 1;
    }
    return node;
  });

  return { depth, gateNodes, leafNodes, counts };
}

/** Diff two annotated expressions. Both must have the same depth. */
export interface ExpressionDiff {
  depth: number;
  /** flatIdx → kind of difference. Missing key = identical. */
  leafDiffs: Map<number, "choice" | "confidence">;
  gateDiffs: Map<number, "bypass" | "confidence">;
  /** Total counts. */
  divergentLeaves: number;
  divergentGates: number;
}

/**
 * Return a copy of the SeedExpression with every leaf and gate marked as
 * confident, snapping uncertain entries via argmax (leaves) and 0.5
 * threshold (gates). Used by the canonical-topology card to render the
 * fully-determined snapped form without per-seed continuous-tree noise.
 *
 * Without this, a representative seed whose sigmoids haven't fully crisped
 * (a common state for fit-success seeds — the trainer evaluates against
 * the snapped form, so it never has reason to push every soft gate to
 * 0 or 1) would render with `?` markers even though the snapped form is
 * unambiguous and shared across the entire fit-success population.
 */
export function snapToCanonicalForm(expr: SeedExpression): SeedExpression {
  const LEAF_NAMES = ["1", "x", "y"] as const;
  return {
    depth: expr.depth,
    leaves: expr.leaves.map((leaf): ExpressionLeaf => {
      if (leaf.confident) return leaf;
      let bestIdx = 0;
      for (let i = 1; i < leaf.probs.length; i += 1) {
        if (leaf.probs[i] > leaf.probs[bestIdx]) bestIdx = i;
      }
      return { choice: LEAF_NAMES[bestIdx], confident: true };
    }),
    gates: expr.gates.map((gate): ExpressionGate => {
      if (gate.confident) return gate;
      return {
        left: gate.left > 0.5 ? 1 : 0,
        right: gate.right > 0.5 ? 1 : 0,
        confident: true,
      };
    }),
  };
}

export function diffExpressions(
  a: SeedExpression,
  b: SeedExpression,
): ExpressionDiff {
  if (a.depth !== b.depth) {
    throw new Error(`Depth mismatch: ${a.depth} vs ${b.depth}`);
  }
  const leafDiffs = new Map<number, "choice" | "confidence">();
  for (let i = 0; i < a.leaves.length; i += 1) {
    const la = a.leaves[i];
    const lb = b.leaves[i];
    if (la.confident && lb.confident) {
      if (la.choice !== lb.choice) leafDiffs.set(i, "choice");
    } else if (la.confident !== lb.confident) {
      leafDiffs.set(i, "confidence");
    }
    // both uncertain: skip; soft prob differences are noise unless we threshold
  }
  const gateDiffs = new Map<number, "bypass" | "confidence">();
  for (let i = 0; i < a.gates.length; i += 1) {
    const ga = a.gates[i];
    const gb = b.gates[i];
    if (ga.confident && gb.confident) {
      if (ga.left !== gb.left || ga.right !== gb.right) gateDiffs.set(i, "bypass");
    } else if (ga.confident !== gb.confident) {
      gateDiffs.set(i, "confidence");
    }
  }
  return {
    depth: a.depth,
    leafDiffs,
    gateDiffs,
    divergentLeaves: leafDiffs.size,
    divergentGates: gateDiffs.size,
  };
}
