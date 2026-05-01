"use client";

import Link from "next/link";
import useSWR from "swr";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtRelative } from "@/lib/format";
import type { ActiveRunResponse } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export function ActiveRunBanner() {
  const { data, error } = useSWR<ActiveRunResponse>("/api/active-run", fetcher, {
    refreshInterval: 5000,
    revalidateOnFocus: false,
  });

  if (error) return null;
  const active = data?.active;
  if (!active) return null;

  const pct = active.total_iters > 0
    ? Math.min(100, (100 * active.current_iter) / active.total_iters)
    : 0;

  const totalConverged = Object.values(active.per_strategy_progress).reduce(
    (acc, s) => acc + s.converged,
    0,
  );
  const totalTuples = active.n_seeds * active.strategies.length;

  return (
    <Card className="border-primary/40 bg-primary/5">
      <CardHeader>
        <div className="flex items-center gap-3">
          <Badge variant="default">LIVE</Badge>
          <CardTitle className="text-base font-mono">
            {active.run_name}
          </CardTitle>
          <span className="text-sm text-muted-foreground">
            depth={active.depth} · target={active.target_fn} · {active.strategies.length}{" "}
            strategies × {active.n_seeds} seeds = {totalTuples} tuples
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="font-mono uppercase">
              {active.current_phase}
            </Badge>
            <Link
              href="/active"
              className="text-sm text-primary hover:underline"
            >
              full view →
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {data?.is_stale && (
          <Alert variant="destructive">
            <AlertTitle>Training appears stalled</AlertTitle>
            <AlertDescription>
              Last update was {fmtRelative(active.last_updated)}. The training
              script may have crashed or hung.
            </AlertDescription>
          </Alert>
        )}
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm tabular-nums w-32">
            iter {active.current_iter}/{active.total_iters}
          </span>
          <Progress value={pct} className="flex-1" />
          <span className="font-mono text-sm tabular-nums w-12 text-right">
            {pct.toFixed(0)}%
          </span>
        </div>
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span>
            converged{" "}
            <span className="font-mono text-foreground">
              {totalConverged}/{totalTuples}
            </span>
          </span>
          <span>updated {fmtRelative(active.last_updated)}</span>
          {active.estimated_completion && (
            <span>
              ETA {new Date(active.estimated_completion).toLocaleTimeString()}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
