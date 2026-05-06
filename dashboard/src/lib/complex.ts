/**
 * Minimal complex-number helpers for evaluating EML expressions and target
 * functions in the visualization layer. Pure functions over `{re, im}`
 * records — no class, no method dispatch, easy to inline if a hot path
 * ever wants it.
 *
 * Throughput note: an 81×81 surface eval at depth 3 is ~6500 lattice
 * points × ~10 ops/point × ~3 allocations/op = ~200k allocations per
 * surface. Well under 50ms in modern V8; not optimizing further until a
 * profile demands it.
 */

export interface Complex {
  re: number;
  im: number;
}

export const C = (re: number, im = 0): Complex => ({ re, im });

export const cAdd = (a: Complex, b: Complex): Complex => ({
  re: a.re + b.re,
  im: a.im + b.im,
});

export const cSub = (a: Complex, b: Complex): Complex => ({
  re: a.re - b.re,
  im: a.im - b.im,
});

export const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});

export const cDiv = (a: Complex, b: Complex): Complex => {
  const denom = b.re * b.re + b.im * b.im;
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
};

export const cExp = (a: Complex): Complex => {
  const r = Math.exp(a.re);
  return { re: r * Math.cos(a.im), im: r * Math.sin(a.im) };
};

/** Principal-branch complex log: log|z| + i*arg(z), arg ∈ (-π, π]. Matches
 *  numpy.log's default branch and torch's complex log, which is what the
 *  trainer's `eml_exact` evaluates. */
export const cLog = (a: Complex): Complex => {
  const mag = Math.sqrt(a.re * a.re + a.im * a.im);
  return { re: Math.log(mag), im: Math.atan2(a.im, a.re) };
};
