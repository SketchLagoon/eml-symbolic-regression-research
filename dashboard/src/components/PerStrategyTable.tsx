"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Props {
  perStrategy: Record<string, { fit: number; total: number }>;
}

/**
 * Per-strategy fit rates as a table with an inline mini-bar in the Rate cell.
 * Replaces the previous standalone "Per-strategy fit rate" stacked-bar card —
 * conveys the same comparison in a third of the vertical space.
 */
export function PerStrategyTable({ perStrategy }: Props) {
  const rows = Object.entries(perStrategy).sort((a, b) =>
    a[0].localeCompare(b[0]),
  );
  const totalFit = rows.reduce((acc, [, v]) => acc + v.fit, 0);
  const totalTotal = rows.reduce((acc, [, v]) => acc + v.total, 0);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Strategy</TableHead>
          <TableHead className="text-right">Fit</TableHead>
          <TableHead className="text-right w-[44%]">Rate</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([name, v]) => {
          const pct = v.total > 0 ? (100 * v.fit) / v.total : 0;
          return (
            <TableRow key={name}>
              <TableCell className="font-mono">{name}</TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {v.fit}/{v.total}
              </TableCell>
              <TableCell className="text-right">
                <RateBar pct={pct} />
              </TableCell>
            </TableRow>
          );
        })}
        <TableRow className="border-t-2 font-semibold">
          <TableCell>total</TableCell>
          <TableCell className="text-right font-mono tabular-nums">
            {totalFit}/{totalTotal}
          </TableCell>
          <TableCell className="text-right">
            <RateBar
              pct={totalTotal > 0 ? (100 * totalFit) / totalTotal : 0}
              emphasized
            />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

function RateBar({ pct, emphasized = false }: { pct: number; emphasized?: boolean }) {
  return (
    <div className="flex items-center gap-3 justify-end">
      <div
        className="relative h-2 flex-1 max-w-[180px] rounded-sm bg-muted overflow-hidden"
        aria-label={`fit rate ${pct.toFixed(1)}%`}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-sm transition-[width] duration-500"
          style={{
            width: `${Math.max(0, Math.min(100, pct))}%`,
            background: "var(--chart-1)",
            opacity: emphasized ? 1 : 0.85,
          }}
        />
      </div>
      <span
        className={
          "font-mono tabular-nums text-sm w-14 text-right" +
          (emphasized ? "" : "")
        }
      >
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}
