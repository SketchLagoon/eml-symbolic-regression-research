/**
 * Light statistical helpers for run comparisons.
 * Phase 1 — two-proportion z-test approximation, no full statistical rigor.
 */

/** Standard normal CDF — Abramowitz & Stegun 26.2.17 approximation. */
function normalCdf(z: number): number {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-(z * z) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

/**
 * Two-proportion z-test. Returns two-tailed p-value of the hypothesis that
 * the two underlying success probabilities are equal.
 *
 * Returns 1.0 (i.e. "no evidence of difference") in degenerate cases where
 * either sample is empty or both proportions are 0/1.
 */
export function twoProportionTest(
  fitA: number,
  totalA: number,
  fitB: number,
  totalB: number,
): number {
  if (totalA === 0 || totalB === 0) return 1.0;
  const pA = fitA / totalA;
  const pB = fitB / totalB;
  if (pA === pB) return 1.0;
  const pPool = (fitA + fitB) / (totalA + totalB);
  const seSq = pPool * (1 - pPool) * (1 / totalA + 1 / totalB);
  if (seSq <= 0) return 1.0;
  const z = (pA - pB) / Math.sqrt(seSq);
  // two-tailed
  const p = 2 * (1 - normalCdf(Math.abs(z)));
  return Math.max(0, Math.min(1, p));
}
