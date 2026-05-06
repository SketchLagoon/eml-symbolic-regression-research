/**
 * Numerical evaluator for the snapped EML expression AST.
 *
 * Operates on the same `Expr` type that `expression-formula.ts`
 * builds from the per-seed snap dump. The EML primitive is
 * `eml_exact(L, R) = exp(L) - log(R)` on ℂ — see
 * tree_prototype_torch_v16_final.py:137. Atoms map to their numeric
 * values (`1` → 1+0i, `x` → x+0i, `y` → y+0i).
 *
 * Confidence flags are ignored at eval time: the AST builder already
 * applied argmax/threshold, so by the time we get here the formula
 * reflects what the trainer actually evaluates when it computes
 * `snap_rmse`. Two seeds in the same topology equivalence class
 * therefore produce identical surfaces — which is the whole point
 * (we render at the equivalence-class level, not the seed level).
 */

import type { Expr } from "@/lib/expression-formula";
import { C, cExp, cLog, cSub, type Complex } from "@/lib/complex";

export function evaluateExpression(expr: Expr, x: number, y: number): Complex {
  if (expr.kind === "atom") {
    if (expr.symbol === "1") return C(1);
    if (expr.symbol === "x") return C(x);
    return C(y);
  }
  const left = evaluateExpression(expr.left, x, y);
  const right = evaluateExpression(expr.right, x, y);
  return cSub(cExp(left), cLog(right));
}
