"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RunPickerModal } from "./RunPickerModal";
import { RunListSkeleton } from "./skeletons";
import { fmtFitRatio, fmtWall, fmtDepth } from "@/lib/format";
import type { RunSummary } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const BASELINE = "Baseline";
const ARCHIVE = "Archive";
const UNCATEGORIZED = "Uncategorized";

/** Group order: Baseline first, then user experiments (alphabetical),
 *  then Uncategorized, then Archive at the bottom. */
function compareGroups(a: string, b: string): number {
  const rank = (g: string) =>
    g === BASELINE ? 0 : g === ARCHIVE ? 3 : g === UNCATEGORIZED ? 2 : 1;
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  return a.localeCompare(b);
}

export function RunList() {
  const { data: runs, error, isLoading } = useSWR<RunSummary[]>("/api/runs", fetcher);
  const [pickerSourceId, setPickerSourceId] = useState<string | null>(null);

  const sourceRun = useMemo(
    () => runs?.find((r) => r.id === pickerSourceId) ?? null,
    [runs, pickerSourceId],
  );

  const grouped = useMemo(() => {
    const m = new Map<string, RunSummary[]>();
    for (const r of runs ?? []) {
      const g = m.get(r.experiment) ?? [];
      g.push(r);
      m.set(r.experiment, g);
    }
    return Array.from(m.entries()).sort(([a], [b]) => compareGroups(a, b));
  }, [runs]);

  if (isLoading) return <RunListSkeleton />;
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Failed to load runs.</AlertDescription>
      </Alert>
    );
  }
  if (!runs || runs.length === 0) {
    return (
      <Alert>
        <AlertDescription>
          No runs found in <code>bench_reports/</code>. Run the v17 trainer first.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {grouped.map(([groupName, groupRuns]) => (
          <ExperimentGroup
            key={groupName}
            name={groupName}
            runs={groupRuns}
            onCompare={(id) => setPickerSourceId(id)}
          />
        ))}
      </div>
      <RunPickerModal
        open={pickerSourceId !== null}
        sourceRun={sourceRun}
        runs={runs}
        onClose={() => setPickerSourceId(null)}
      />
    </>
  );
}

function ExperimentGroup({
  name,
  runs,
  onCompare,
}: {
  name: string;
  runs: RunSummary[];
  onCompare: (id: string) => void;
}) {
  const isArchive = name === ARCHIVE;
  const [open, setOpen] = useState(!isArchive);
  // Description: prefer the manifest-provided description if present on any run
  // in the group; fall back to fixed text for the well-known buckets.
  const description =
    runs.find((r) => r.experiment_description)?.experiment_description ??
    (name === BASELINE
      ? "Validated d2-d6 reference baselines from CAMPAIGN_BASELINE.md."
      : name === ARCHIVE
      ? "Pre-fix v17 results, kept for the bug-and-fix story. Not for ablation comparisons."
      : name === UNCATEGORIZED
      ? "Runs whose experiment couldn't be inferred. Add to bench_reports/experiments.json to label them."
      : `${runs.length} run${runs.length === 1 ? "" : "s"}.`);

  // Headline metric for the group title row: total fit / total tuples
  const headlineFit = runs.reduce((acc, r) => acc + r.fit_success_total, 0);
  const headlineTotal = runs.reduce((acc, r) => acc + r.total_tuples, 0);

  return (
    <Card>
      <CardHeader>
        <button
          type="button"
          className="flex items-center gap-2 text-left w-full"
          onClick={() => setOpen((v) => !v)}
        >
          <CardTitle className="text-base font-mono">{name}</CardTitle>
          {name === BASELINE && <Badge variant="default">baseline</Badge>}
          {name === ARCHIVE && (
            <Badge variant="destructive" className="text-xs">
              DO NOT USE FOR ABLATION COMPARISONS
            </Badge>
          )}
          {name === UNCATEGORIZED && (
            <Badge variant="outline">unlabeled</Badge>
          )}
          <span className="ml-auto flex items-center gap-3 text-sm text-muted-foreground font-mono tabular-nums">
            {headlineFit}/{headlineTotal}
            <span className="text-xs">
              {open ? "▾ hide" : "▸ show"} · {runs.length} run
              {runs.length === 1 ? "" : "s"}
            </span>
          </span>
        </button>
        {open && <CardDescription className="pt-1">{description}</CardDescription>}
      </CardHeader>
      {open && (
        <CardContent>
          <RunTable runs={runs} onCompare={onCompare} />
        </CardContent>
      )}
    </Card>
  );
}

function RunTable({
  runs,
  onCompare,
}: {
  runs: RunSummary[];
  onCompare: (id: string) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Run</TableHead>
          <TableHead className="w-20">Depth</TableHead>
          <TableHead>Target</TableHead>
          <TableHead className="text-right">Tuples</TableHead>
          <TableHead className="text-right">Fit</TableHead>
          <TableHead className="text-right">Wall</TableHead>
          <TableHead className="w-48 text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {runs.map((r) => (
          <TableRow key={r.id}>
            <TableCell>
              <Link
                href={`/runs/${encodeURIComponent(r.id)}`}
                className="font-mono text-sm hover:underline"
              >
                {r.display_name}
              </Link>
              <div className="font-mono text-xs text-muted-foreground">{r.id}</div>
            </TableCell>
            <TableCell className="font-mono">{fmtDepth(r.depth)}</TableCell>
            <TableCell className="font-mono text-xs text-muted-foreground">
              {r.target_fn}
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">
              {r.total_tuples}
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">
              {fmtFitRatio(r.fit_success_total, r.total_tuples)}
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">
              {fmtWall(r.wall_seconds)}
            </TableCell>
            <TableCell className="text-right space-x-2">
              <Link href={`/runs/${encodeURIComponent(r.id)}`}>
                <Button size="sm" variant="outline">
                  View
                </Button>
              </Link>
              <Button size="sm" variant="secondary" onClick={() => onCompare(r.id)}>
                Compare…
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
