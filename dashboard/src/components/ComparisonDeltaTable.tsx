"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtDeltaPp } from "@/lib/format";
import type { ComparisonStrategyDelta } from "@/lib/types";

interface Props {
  rows: ComparisonStrategyDelta[];
  labelA: string;
  labelB: string;
}

function deltaColor(delta: number, significant: boolean): string {
  if (!significant) return "text-muted-foreground";
  if (delta > 0) return "text-green-500";
  if (delta < 0) return "text-red-500";
  return "text-muted-foreground";
}

export function ComparisonDeltaTable({ rows, labelA, labelB }: Props) {
  const totalA = rows.reduce(
    (acc, r) => ({ fit: acc.fit + r.a_fit, total: acc.total + r.a_total }),
    { fit: 0, total: 0 },
  );
  const totalB = rows.reduce(
    (acc, r) => ({ fit: acc.fit + r.b_fit, total: acc.total + r.b_total }),
    { fit: 0, total: 0 },
  );
  const deltaTotal =
    totalA.total > 0 && totalB.total > 0
      ? (totalB.fit / totalB.total - totalA.fit / totalA.total) * 100
      : 0;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Strategy</TableHead>
          <TableHead className="text-right">{labelA}</TableHead>
          <TableHead className="text-right">{labelB}</TableHead>
          <TableHead className="text-right">Δ (pp)</TableHead>
          <TableHead className="text-right">p</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.strategy}>
            <TableCell className="font-mono">{r.strategy}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">
              {r.a_fit}/{r.a_total}
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">
              {r.b_fit}/{r.b_total}
            </TableCell>
            <TableCell
              className={
                "text-right font-mono tabular-nums " +
                deltaColor(r.delta_pp, r.significant_p05)
              }
            >
              {fmtDeltaPp(r.delta_pp)}
            </TableCell>
            <TableCell
              className={
                "text-right font-mono tabular-nums " +
                (r.significant_p05 ? "text-foreground" : "text-muted-foreground")
              }
            >
              {r.binomial_p < 0.001 ? "<0.001" : r.binomial_p.toFixed(3)}
              {r.significant_p05 && <span className="ml-1">*</span>}
            </TableCell>
          </TableRow>
        ))}
        <TableRow className="border-t-2 font-semibold">
          <TableCell>total</TableCell>
          <TableCell className="text-right font-mono tabular-nums">
            {totalA.fit}/{totalA.total}
          </TableCell>
          <TableCell className="text-right font-mono tabular-nums">
            {totalB.fit}/{totalB.total}
          </TableCell>
          <TableCell
            className={
              "text-right font-mono tabular-nums " +
              (deltaTotal === 0 ? "text-muted-foreground" : deltaTotal > 0 ? "text-green-500" : "text-red-500")
            }
          >
            {fmtDeltaPp(deltaTotal)}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableBody>
    </Table>
  );
}
