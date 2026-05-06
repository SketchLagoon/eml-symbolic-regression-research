/**
 * TS port of the trainer's target function registry. Mirrors
 * tree_prototype_torch_v16_final.py:81-101 (TARGET_FUNCTIONS) — same
 * formulas, same order. All seven targets are closed-form composites
 * of {exp, log, /, -, *} so they round-trip through the complex helpers
 * with no branch-cut surprises beyond what numpy already produces in the
 * trainer's `_filter_real_domain`.
 *
 * For visualization we always evaluate over ℂ and project to the real
 * part downstream (with NaN for cells where |imag| > IMAG_TOL — see
 * surface-grid.ts).
 */

import {
  C,
  cDiv,
  cExp,
  cLog,
  cMul,
  cSub,
  type Complex,
} from "@/lib/complex";

const E = C(Math.E);
const E_TO_E = C(Math.exp(Math.E));

/** e - log(exp(y) - log(x)) — EML[1, EML[y, x]]. */
function eml_depth2(x: number, y: number): Complex {
  return cSub(E, cLog(cSub(cExp(C(y)), cLog(C(x)))));
}

/** e^e/y - log(exp(y) - log(x)). */
function eml_depth2a(x: number, y: number): Complex {
  return cSub(cDiv(E_TO_E, C(y)), cLog(cSub(cExp(C(y)), cLog(C(x)))));
}

/** e^e / (e^y - log(x)) — EML[EML[1, EML[y, x]], 1]. */
function eml_depth3(x: number, y: number): Complex {
  return cDiv(E_TO_E, cSub(cExp(C(y)), cLog(C(x))));
}

/** log(e^x - log(y)) — EML[1, EML[EML[1, EML[x, y]], 1]]. */
function eml_depth4(x: number, y: number): Complex {
  return cLog(cSub(cExp(C(x)), cLog(C(y))));
}

/** log(e - log(e^x - log(y))). */
function eml_depth5(x: number, y: number): Complex {
  return cLog(cSub(E, cLog(cSub(cExp(C(x)), cLog(C(y))))));
}

/** e - y * exp(e - exp(x)). */
function eml_depth6(x: number, y: number): Complex {
  return cSub(E, cMul(C(y), cExp(cSub(E, cExp(C(x))))));
}

/** x * y. */
function multiply(x: number, y: number): Complex {
  return C(x * y);
}

export const TARGET_FUNCTIONS: Record<
  string,
  (x: number, y: number) => Complex
> = {
  eml_depth2,
  eml_depth2a,
  eml_depth3,
  eml_depth4,
  eml_depth5,
  eml_depth6,
  multiply,
};

export function evaluateTarget(
  name: string,
  x: number,
  y: number,
): Complex | null {
  const fn = TARGET_FUNCTIONS[name];
  if (!fn) return null;
  return fn(x, y);
}

export function isKnownTarget(name: string): boolean {
  return name in TARGET_FUNCTIONS;
}
