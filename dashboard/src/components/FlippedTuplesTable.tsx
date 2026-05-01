"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtSci } from "@/lib/format";
import type { FlippedTuple } from "@/lib/types";

export function FlippedTuplesTable({
  rows,
  emptyText,
}: {
  rows: FlippedTuple[];
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <div className="border rounded-md max-h-96 overflow-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>seed</TableHead>
            <TableHead>strategy</TableHead>
            <TableHead className="text-right">A snap_rmse</TableHead>
            <TableHead className="text-right">B snap_rmse</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={`${r.seed}-${r.strategy}`}>
              <TableCell className="font-mono tabular-nums">{r.seed}</TableCell>
              <TableCell className="font-mono">{r.strategy}</TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {fmtSci(r.a_snap_rmse)}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {fmtSci(r.b_snap_rmse)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
