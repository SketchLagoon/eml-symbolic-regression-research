"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { ComparisonStrategyDelta } from "@/lib/types";

interface Props {
  rows: ComparisonStrategyDelta[];
  labelA: string;
  labelB: string;
}

/**
 * Per-strategy paired bar: A's fit count next to B's fit count for each strategy.
 * Visual analog of the delta table. Same chart-1 / chart-2 colors used in the
 * histogram overlays for consistency.
 */
export function StrategyPairedBar({ rows, labelA, labelB }: Props) {
  const data = rows.map((r) => ({
    strategy: r.strategy,
    [labelA]: r.a_fit,
    [labelB]: r.b_fit,
    a_total: r.a_total,
    b_total: r.b_total,
    delta: r.delta_pp,
  }));

  const chartConfig: ChartConfig = {
    [labelA]: { label: labelA, color: "var(--compare-a)" },
    [labelB]: { label: labelB, color: "var(--compare-b)" },
  };

  // Y-axis max: pad a bit above max bar value so labels don't get clipped.
  const maxVal = Math.max(
    ...data.flatMap((d) => [
      Number(d[labelA] as number),
      Number(d[labelB] as number),
    ]),
    1,
  );
  const yMax = Math.ceil(maxVal * 1.15);

  return (
    <ChartContainer config={chartConfig} className="h-56 w-full">
      <BarChart data={data} accessibilityLayer margin={{ top: 16, left: 8, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="strategy" tickLine={false} fontSize={13} />
        <YAxis tickLine={false} fontSize={12} width={32} domain={[0, yMax]} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar
          dataKey={labelA}
          fill={`var(--color-${labelA})`}
          radius={[4, 4, 0, 0]}
          animationDuration={700}
          activeBar={{ fillOpacity: 0.85, stroke: `var(--color-${labelA})`, strokeWidth: 2 }}
        >
          <LabelList dataKey={labelA} position="top" fontSize={12} className="fill-foreground" />
        </Bar>
        <Bar
          dataKey={labelB}
          fill={`var(--color-${labelB})`}
          radius={[4, 4, 0, 0]}
          animationDuration={700}
          activeBar={{ fillOpacity: 0.85, stroke: `var(--color-${labelB})`, strokeWidth: 2 }}
        >
          <LabelList dataKey={labelB} position="top" fontSize={12} className="fill-foreground" />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
