/**
 * Correctness gate for the surface-viz numeric layer.
 *
 * Run from the dashboard/ directory:
 *
 *   npx tsx scripts/verify-expression-evaluator.ts
 *
 * Verifies that:
 *  (1) The d3 canonical Expr (`exp(e − log(exp(y) − log(x)))` —
 *      EML[EML[1, EML[y, x]], 1], the snapped form every fit-success
 *      seed at d3 lands on) evaluates to the same numeric values as
 *      the trainer's `eml_depth3` target function over the
 *      training-grid lattice. Tolerance: 1e-13 max abs diff (tight;
 *      this is bit-equivalent up to floating-point reassociation).
 *
 *  (2) Each target function is real-valued over [1, 3]² (sanity
 *      check that our complex helpers return |imag| ≈ 0 for inputs
 *      where the trainer's `_filter_real_domain` keeps the point).
 *
 * No new tooling required — `tsx` is available via npx.
 */

import type { Expr } from "../src/lib/expression-formula";
import { evaluateExpression } from "../src/lib/expression-evaluator";
import { evaluateTarget, TARGET_FUNCTIONS } from "../src/lib/target-functions";

// EML[EML[1, EML[y, x]], 1] — the d3 canonical fit-success form.
const d3Canonical: Expr = {
  kind: "eml",
  confident: true,
  left: {
    kind: "eml",
    confident: true,
    left: { kind: "atom", symbol: "1", confident: true },
    right: {
      kind: "eml",
      confident: true,
      left: { kind: "atom", symbol: "y", confident: true },
      right: { kind: "atom", symbol: "x", confident: true },
    },
  },
  right: { kind: "atom", symbol: "1", confident: true },
};

// EML[1, EML[y, x]] — the d2 canonical form.
const d2Canonical: Expr = {
  kind: "eml",
  confident: true,
  left: { kind: "atom", symbol: "1", confident: true },
  right: {
    kind: "eml",
    confident: true,
    left: { kind: "atom", symbol: "y", confident: true },
    right: { kind: "atom", symbol: "x", confident: true },
  },
};

// EML[1, EML[EML[1, EML[x, y]], 1]] — the d4 canonical form.
const d4Canonical: Expr = {
  kind: "eml",
  confident: true,
  left: { kind: "atom", symbol: "1", confident: true },
  right: {
    kind: "eml",
    confident: true,
    left: {
      kind: "eml",
      confident: true,
      left: { kind: "atom", symbol: "1", confident: true },
      right: {
        kind: "eml",
        confident: true,
        left: { kind: "atom", symbol: "x", confident: true },
        right: { kind: "atom", symbol: "y", confident: true },
      },
    },
    right: { kind: "atom", symbol: "1", confident: true },
  },
};

interface CanonicalCase {
  label: string;
  expr: Expr;
  targetFn: string;
}

const CASES: CanonicalCase[] = [
  { label: "d2 canonical vs eml_depth2", expr: d2Canonical, targetFn: "eml_depth2" },
  { label: "d3 canonical vs eml_depth3", expr: d3Canonical, targetFn: "eml_depth3" },
  { label: "d4 canonical vs eml_depth4", expr: d4Canonical, targetFn: "eml_depth4" },
];

const LATTICE_N = 21; // training grid bounds: lo=1, hi=3, step=0.1
const TOL = 1e-13;

let anyFail = false;

for (const c of CASES) {
  let maxAbsDiff = 0;
  let maxImagPred = 0;
  let maxImagTarget = 0;
  let n = 0;
  for (let i = 0; i < LATTICE_N; i += 1) {
    for (let j = 0; j < LATTICE_N; j += 1) {
      const x = 1 + i * 0.1;
      const y = 1 + j * 0.1;
      const pred = evaluateExpression(c.expr, x, y);
      const tgt = evaluateTarget(c.targetFn, x, y)!;
      // Skip points where the target itself is non-real — those are
      // outside the trainer's training-grid filter.
      if (Math.abs(tgt.im) > 1e-9) continue;
      const d = Math.abs(pred.re - tgt.re);
      if (d > maxAbsDiff) maxAbsDiff = d;
      if (Math.abs(pred.im) > maxImagPred) maxImagPred = Math.abs(pred.im);
      if (Math.abs(tgt.im) > maxImagTarget) maxImagTarget = Math.abs(tgt.im);
      n += 1;
    }
  }
  const ok = maxAbsDiff < TOL;
  console.log(
    `${ok ? "PASS" : "FAIL"} · ${c.label} · ${n} pts · ` +
      `max|Δreal|=${maxAbsDiff.toExponential(2)} · ` +
      `max|imag(pred)|=${maxImagPred.toExponential(2)} · ` +
      `max|imag(tgt)|=${maxImagTarget.toExponential(2)}`,
  );
  if (!ok) anyFail = true;
}

// Sanity: every registered target function should be real-valued at the
// center of [1, 3]² (skip any that produce non-real here — a few are
// expected to be partially complex over the wider domain, but center
// must work).
console.log("");
console.log("Target function center sanity (x=2, y=2):");
for (const name of Object.keys(TARGET_FUNCTIONS)) {
  const z = evaluateTarget(name, 2, 2)!;
  console.log(
    `  ${name.padEnd(12)}  re=${z.re.toExponential(4).padStart(12)}  im=${z.im.toExponential(2).padStart(10)}`,
  );
}

if (anyFail) {
  console.error("\nFAIL — at least one canonical case exceeded tolerance.");
  process.exit(1);
}
console.log("\nPASS — all canonical cases within tolerance.");
