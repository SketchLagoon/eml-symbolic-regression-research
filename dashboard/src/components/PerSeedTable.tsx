"use client";

import { useMemo, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { fmtSci, fmtInt } from "@/lib/format";
import type { PerSeedRun } from "@/lib/types";

type SortKey =
  | "seed"
  | "strategy"
  | "snap_rmse"
  | "hardening_iter"
  | "converged_at_iter"
  | "nan_restarts"
  | "fit_success";

interface Props {
  runs: PerSeedRun[];
  /** Optional click handler — when set, rows become buttons that open a
   *  drilldown for the selected (seed, strategy) tuple. */
  onSelect?: (run: PerSeedRun) => void;
}

export function PerSeedTable({ runs, onSelect }: Props) {
  const strategies = useMemo(
    () => Array.from(new Set(runs.map((r) => r.strategy))).sort(),
    [runs],
  );
  const [strategyFilter, setStrategyFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<SortKey>("seed");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const sorted = useMemo(() => {
    const filtered =
      strategyFilter === "all"
        ? runs
        : runs.filter((r) => r.strategy === strategyFilter);

    function getVal(r: PerSeedRun, k: SortKey): number | string | boolean | null {
      switch (k) {
        case "seed": return r.seed;
        case "strategy": return r.strategy;
        case "snap_rmse": return r.snap_rmse;
        case "hardening_iter": return r.hardening_iter;
        case "converged_at_iter": return r.converged_at_iter;
        case "nan_restarts": return r.nan_restarts ?? 0;
        case "fit_success": return r.fit_success;
      }
    }

    return [...filtered].sort((a, b) => {
      const va = getVal(a, sortKey);
      const vb = getVal(b, sortKey);
      let cmp: number;
      if (typeof va === "number" && typeof vb === "number") cmp = va - vb;
      else if (typeof va === "boolean" && typeof vb === "boolean") {
        cmp = (va ? 1 : 0) - (vb ? 1 : 0);
      } else if (va == null && vb == null) cmp = 0;
      else if (va == null) cmp = 1;
      else if (vb == null) cmp = -1;
      else cmp = String(va).localeCompare(String(vb));
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [runs, strategyFilter, sortKey, sortDir]);

  function header(key: SortKey, label: string, align: "left" | "right" = "left") {
    const active = sortKey === key;
    return (
      <TableHead className={align === "right" ? "text-right" : ""}>
        <button
          type="button"
          onClick={() => {
            if (active) {
              setSortDir(sortDir === "asc" ? "desc" : "asc");
            } else {
              setSortKey(key);
              setSortDir("asc");
            }
          }}
          className={
            "hover:text-foreground " +
            (active ? "text-foreground" : "text-muted-foreground")
          }
        >
          {label}
          {active && <span className="ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>}
        </button>
      </TableHead>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground">Strategy:</span>
        <Select value={strategyFilter} onValueChange={(v) => setStrategyFilter(v ?? "all")}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">all</SelectItem>
            {strategies.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">
          {sorted.length} {sorted.length === 1 ? "row" : "rows"}
        </span>
      </div>
      <div className="border rounded-md max-h-[500px] overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {header("seed", "seed")}
              {header("strategy", "strategy")}
              {header("snap_rmse", "snap_rmse", "right")}
              {header("hardening_iter", "hardening_iter", "right")}
              {header("converged_at_iter", "converged_at_iter", "right")}
              {header("nan_restarts", "nan_restarts", "right")}
              {header("fit_success", "fit", "right")}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((r) => (
              <TableRow
                key={`${r.seed}-${r.strategy}`}
                className={onSelect ? "cursor-pointer hover:bg-muted/40" : ""}
                onClick={onSelect ? () => onSelect(r) : undefined}
              >
                <TableCell className="font-mono tabular-nums">{r.seed}</TableCell>
                <TableCell className="font-mono">{r.strategy}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {fmtSci(r.snap_rmse)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {fmtInt(r.hardening_iter)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {fmtInt(r.converged_at_iter)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {fmtInt(r.nan_restarts ?? 0)}
                </TableCell>
                <TableCell className="text-right">
                  {r.fit_success ? (
                    <Badge variant="default">fit</Badge>
                  ) : (
                    <Badge variant="outline">—</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
