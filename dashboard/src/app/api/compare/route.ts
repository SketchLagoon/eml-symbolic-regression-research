import { NextRequest, NextResponse } from "next/server";
import { loadRunDetail, listRunSummaries } from "@/lib/filesystem";
import { twoProportionTest } from "@/lib/statistics";
import type {
  ComparisonResult,
  ComparisonStrategyDelta,
  FlippedTuple,
  PerSeedRun,
  RunSummary,
} from "@/lib/types";

export const dynamic = "force-dynamic";

function summaryFromDetail(d: Awaited<ReturnType<typeof loadRunDetail>>, fallback?: RunSummary): RunSummary {
  if (!d) return fallback as RunSummary;
  const total = d.n_total ?? d.runs.length;
  const fit = d.n_fit_success ?? d.runs.filter((r) => r.fit_success).length;
  return {
    id: d.id,
    display_name: d.display_name,
    depth: d.depth,
    target_fn: d.target_fn,
    total_tuples: total,
    fit_success_total: fit,
    fit_success_pct: total > 0 ? (100 * fit) / total : 0,
    wall_seconds: d.wall_seconds,
    is_archive: d.is_archive,
    is_baseline: d.is_baseline,
    // The detail endpoint doesn't carry the manifest-derived experiment, so
    // the fallback here is a best-effort label. Run-list lookups (which DO
    // carry the manifest) are preferred when available; this is just for the
    // edge case where /api/compare is hit without a prior /api/runs fetch.
    experiment: d.is_baseline ? "Baseline" : d.is_archive ? "Archive" : "Uncategorized",
    mtime: 0,
  };
}

function indexByTuple(runs: PerSeedRun[]): Map<string, PerSeedRun> {
  const m = new Map<string, PerSeedRun>();
  for (const r of runs) m.set(`${r.seed}|${r.strategy}`, r);
  return m;
}

export async function GET(req: NextRequest) {
  const a = req.nextUrl.searchParams.get("a");
  const b = req.nextUrl.searchParams.get("b");
  if (!a || !b) {
    return NextResponse.json(
      { error: "Both `a` and `b` query params required" },
      { status: 400 },
    );
  }
  const [detailA, detailB] = await Promise.all([loadRunDetail(a), loadRunDetail(b)]);
  if (!detailA || !detailB) {
    return NextResponse.json(
      {
        error: `Run not found: ${!detailA ? a : ""}${!detailA && !detailB ? ", " : ""}${!detailB ? b : ""}`,
      },
      { status: 404 },
    );
  }

  // Fall back to listing for mtime (used by the run-list page only) — not strictly needed here.
  const summaries = await listRunSummaries();
  const sumA = summaries.find((s) => s.id === detailA.id) ?? summaryFromDetail(detailA);
  const sumB = summaries.find((s) => s.id === detailB.id) ?? summaryFromDetail(detailB);

  const config_match = detailA.depth === detailB.depth && detailA.target_fn === detailB.target_fn;

  // Per-strategy delta with binomial test
  const allStrategies = new Set<string>();
  for (const r of detailA.runs) allStrategies.add(r.strategy);
  for (const r of detailB.runs) allStrategies.add(r.strategy);

  const per_strategy_delta: ComparisonStrategyDelta[] = [];
  for (const s of [...allStrategies].sort()) {
    const aRuns = detailA.runs.filter((r) => r.strategy === s);
    const bRuns = detailB.runs.filter((r) => r.strategy === s);
    const aFit = aRuns.filter((r) => r.fit_success).length;
    const bFit = bRuns.filter((r) => r.fit_success).length;
    const aTot = aRuns.length;
    const bTot = bRuns.length;
    const pA = aTot > 0 ? aFit / aTot : 0;
    const pB = bTot > 0 ? bFit / bTot : 0;
    const delta_pp = (pB - pA) * 100;
    const p = twoProportionTest(aFit, aTot, bFit, bTot);
    per_strategy_delta.push({
      strategy: s,
      a_fit: aFit,
      a_total: aTot,
      b_fit: bFit,
      b_total: bTot,
      delta_pp,
      binomial_p: p,
      significant_p05: p < 0.05,
    });
  }

  // Flipped tuples
  const idxA = indexByTuple(detailA.runs);
  const idxB = indexByTuple(detailB.runs);
  const a_only: FlippedTuple[] = [];
  const b_only: FlippedTuple[] = [];
  let common_fits = 0;
  const allKeys = new Set<string>([...idxA.keys(), ...idxB.keys()]);
  for (const k of allKeys) {
    const ra = idxA.get(k);
    const rb = idxB.get(k);
    if (!ra || !rb) continue;
    const aFit = ra.fit_success;
    const bFit = rb.fit_success;
    if (aFit && !bFit) {
      a_only.push({
        seed: ra.seed,
        strategy: ra.strategy,
        a_snap_rmse: ra.snap_rmse,
        b_snap_rmse: rb.snap_rmse,
      });
    } else if (!aFit && bFit) {
      b_only.push({
        seed: rb.seed,
        strategy: rb.strategy,
        a_snap_rmse: ra.snap_rmse,
        b_snap_rmse: rb.snap_rmse,
      });
    } else if (aFit && bFit) {
      common_fits += 1;
    }
  }
  a_only.sort((x, y) => x.strategy.localeCompare(y.strategy) || x.seed - y.seed);
  b_only.sort((x, y) => x.strategy.localeCompare(y.strategy) || x.seed - y.seed);

  // Distributions for converged seeds
  const aConverged = detailA.runs.filter((r) => r.fit_success);
  const bConverged = detailB.runs.filter((r) => r.fit_success);
  const distribution_shifts = {
    snap_rmse_a: aConverged.map((r) => r.snap_rmse).filter((x) => Number.isFinite(x)),
    snap_rmse_b: bConverged.map((r) => r.snap_rmse).filter((x) => Number.isFinite(x)),
    hardening_iter_a: detailA.runs
      .map((r) => r.hardening_iter)
      .filter((x): x is number => x != null),
    hardening_iter_b: detailB.runs
      .map((r) => r.hardening_iter)
      .filter((x): x is number => x != null),
    nan_restarts_a: detailA.runs.map((r) => r.nan_restarts ?? 0),
    nan_restarts_b: detailB.runs.map((r) => r.nan_restarts ?? 0),
  };

  const wall_seconds_delta =
    detailA.wall_seconds != null && detailB.wall_seconds != null
      ? detailB.wall_seconds - detailA.wall_seconds
      : null;

  const result: ComparisonResult = {
    run_a: sumA,
    run_b: sumB,
    config_match,
    per_strategy_delta,
    flipped_tuples: { a_only, b_only, common_fits },
    distribution_shifts,
    wall_seconds_delta,
  };
  return NextResponse.json(result);
}
