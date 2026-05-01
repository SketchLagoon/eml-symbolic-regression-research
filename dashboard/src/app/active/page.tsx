"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Line,
  LineChart,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { fmtRelative } from "@/lib/format";
import { ActiveRunSkeleton } from "@/components/skeletons";
import type { ActiveRunResponse } from "@/lib/types";
import { Activity } from "lucide-react";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export default function ActivePage() {
  const router = useRouter();
  const { data } = useSWR<ActiveRunResponse>("/api/active-run", fetcher, {
    refreshInterval: 5000,
    revalidateOnFocus: false,
  });

  const active = data?.active;

  useEffect(() => {
    // If we landed on /active and there's no active run, send back to home.
    if (data && !data.active) {
      const t = setTimeout(() => router.push("/"), 1000);
      return () => clearTimeout(t);
    }
  }, [data, router]);

  if (!data) return <ActiveRunSkeleton />;
  if (!active) {
    return (
      <Alert>
        <AlertTitle>No active run</AlertTitle>
        <AlertDescription>
          The training script isn&apos;t writing <code>_active/current_run.json</code>.
          Redirecting to all runs…
        </AlertDescription>
      </Alert>
    );
  }

  const pct =
    active.total_iters > 0
      ? Math.min(100, (100 * active.current_iter) / active.total_iters)
      : 0;

  const totalConverged = Object.values(active.per_strategy_progress).reduce(
    (acc, s) => acc + s.converged,
    0,
  );
  const totalTuples = active.n_seeds * active.strategies.length;

  const lossChartConfig: ChartConfig = {
    median_soft_loss: { label: "median", color: "var(--chart-1)" },
    min_soft_loss: { label: "min", color: "var(--chart-2)" },
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 flex-wrap">
        <Activity className="h-7 w-7 text-foreground shrink-0" aria-hidden="true" />
        <Badge variant="default">LIVE</Badge>
        <h1 className="font-mono">{active.run_name}</h1>
        <Badge variant="outline" className="ml-auto font-mono uppercase">
          {active.current_phase}
        </Badge>
      </div>

      {data.is_stale && (
        <Alert variant="destructive">
          <AlertTitle>Active run hasn&apos;t updated in 30+ seconds</AlertTitle>
          <AlertDescription>
            Last update was {fmtRelative(active.last_updated)}. The training
            script may be stalled or have crashed. The artifact is still on disk
            and may resume; this banner clears as soon as fresh updates appear.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Progress</CardTitle>
          <CardDescription>
            depth={active.depth} · target={active.target_fn} ·{" "}
            {active.strategies.length} strategies × {active.n_seeds} seeds ={" "}
            {totalTuples} tuples
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm tabular-nums w-32">
              iter {active.current_iter}/{active.total_iters}
            </span>
            <Progress value={pct} className="flex-1" />
            <span className="font-mono text-sm tabular-nums w-12 text-right">
              {pct.toFixed(0)}%
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">Started</div>
              <div className="font-mono">{fmtRelative(active.started_at)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Updated</div>
              <div className="font-mono">{fmtRelative(active.last_updated)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">ETA</div>
              <div className="font-mono">
                {active.estimated_completion
                  ? new Date(active.estimated_completion).toLocaleTimeString()
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Converged</div>
              <div className="font-mono tabular-nums">
                {totalConverged}/{totalTuples}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Per-strategy progress</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Strategy</TableHead>
                <TableHead className="text-right">In search</TableHead>
                <TableHead className="text-right">In hardening</TableHead>
                <TableHead className="text-right">Converged</TableHead>
                <TableHead className="text-right">Finalized</TableHead>
                <TableHead className="text-right">NaN active</TableHead>
                <TableHead className="text-right">Restarts</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(active.per_strategy_progress)
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([s, p]) => (
                  <TableRow key={s}>
                    <TableCell className="font-mono">{s}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.in_search}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.in_hardening}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.converged}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.finalized}
                    </TableCell>
                    <TableCell
                      className={
                        "text-right font-mono tabular-nums " +
                        (p.nan_active > 0 ? "text-yellow-500" : "")
                      }
                    >
                      {p.nan_active}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.restart_count}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {active.recent_losses && active.recent_losses.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent loss trend</CardTitle>
            <CardDescription>
              Last {active.recent_losses.length} checkpoints
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={lossChartConfig} className="h-48 w-full">
              <LineChart data={active.recent_losses}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="iter" tickLine={false} fontSize={12} />
                <YAxis tickLine={false} fontSize={12} width={40} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Line
                  dataKey="median_soft_loss"
                  type="monotone"
                  stroke="var(--color-median_soft_loss)"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  dataKey="min_soft_loss"
                  type="monotone"
                  stroke="var(--color-min_soft_loss)"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
