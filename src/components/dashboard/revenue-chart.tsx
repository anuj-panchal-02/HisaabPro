"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/format";
import type { MonthlyRevenuePoint } from "@/lib/queries/dashboard";

const EMPTY_SUBSCRIBE = () => () => {};

function useIsClient(): boolean {
  return React.useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false,
  );
}

/**
 * Formats integer paise into a compact INR axis label using string digit slicing
 * so no floating-point currency arithmetic is performed.
 */
function formatAxisINR(rawPaise: number): string {
  const safePaise = Math.max(0, Math.round(rawPaise));
  if (safePaise === 0) {
    return "₹0";
  }

  const padded = String(safePaise).padStart(3, "0");
  const wholeRupeesStr = padded.slice(0, -2).replace(/^0+/, "") || "0";

  if (wholeRupeesStr.length >= 8) {
    const crores = wholeRupeesStr.slice(0, -7);
    const tenths = wholeRupeesStr.slice(-7, -6);
    return tenths === "0" ? `₹${crores}Cr` : `₹${crores}.${tenths}Cr`;
  }

  if (wholeRupeesStr.length >= 6) {
    const lakhs = wholeRupeesStr.slice(0, -5);
    const tenths = wholeRupeesStr.slice(-5, -4);
    return tenths === "0" ? `₹${lakhs}L` : `₹${lakhs}.${tenths}L`;
  }

  if (wholeRupeesStr.length >= 4) {
    const thousands = wholeRupeesStr.slice(0, -3);
    const tenths = wholeRupeesStr.slice(-3, -2);
    return tenths === "0" ? `₹${thousands}k` : `₹${thousands}.${tenths}k`;
  }

  return `₹${wholeRupeesStr}`;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    dataKey?: string | number;
    name?: string;
    value?: number | string;
    color?: string;
  }>;
}

function ChartTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs shadow-md">
      <p className="mb-1.5 font-semibold text-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => {
          const numericValue =
            typeof entry.value === "number"
              ? Math.round(entry.value)
              : Number(entry.value ?? 0);
          const safePaise = Number.isSafeInteger(numericValue) ? numericValue : 0;

          return (
            <div
              key={String(entry.dataKey ?? entry.name)}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ backgroundColor: entry.color ?? "var(--chart-1)" }}
                />
                {entry.name}
              </span>
              <span className="font-mono font-medium text-foreground tabular-nums">
                {formatINR(safePaise)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const CHART_SERIES = [
  {
    dataKey: "revenuePaise",
    label: "Revenue (Invoiced)",
    color: "var(--chart-1)",
  },
  {
    dataKey: "collectionPaise",
    label: "Collection (Paid)",
    color: "var(--chart-2)",
  },
] as const;

export function RevenueChartLegend() {
  return (
    <ul
      aria-label="Chart legend"
      className="flex flex-wrap items-center justify-end gap-4 pb-1 text-xs text-muted-foreground"
    >
      {CHART_SERIES.map((series) => (
        <li key={series.dataKey} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: series.color }}
          />
          <span>{series.label}</span>
        </li>
      ))}
    </ul>
  );
}

export interface RevenueChartProps {
  data: MonthlyRevenuePoint[];
}

/**
 * Displays a 6-month Revenue (Invoiced) vs. Collection (Valid Payments) bar chart in INR.
 */
export function RevenueChart({ data }: RevenueChartProps) {
  const isClient = useIsClient();

  return (
    <div className="space-y-2">
      <RevenueChartLegend />
      {!isClient ? (
        <Skeleton
          aria-label="Loading revenue chart"
          className="h-[272px] w-full rounded-lg"
        />
      ) : (
        <div
          role="img"
          aria-label="Monthly invoiced revenue versus collections bar chart in INR"
          className="h-[272px] w-full min-w-0"
        >
          <ResponsiveContainer width="100%" height={272}>
            <BarChart
              data={data}
              margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
              barGap={6}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="monthLabel"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#64748b", fontSize: 12 }}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#64748b", fontSize: 12 }}
                tickFormatter={formatAxisINR}
                width={64}
              />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                content={<ChartTooltip />}
              />
              <Bar
                dataKey="revenuePaise"
                name="Revenue (Invoiced)"
                fill="var(--chart-1)"
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
              />
              <Bar
                dataKey="collectionPaise"
                name="Collection (Paid)"
                fill="var(--chart-2)"
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Screen-reader data table fallback for chart accessibility */}
      <table className="sr-only">
        <caption>Monthly revenue and collection summary</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Revenue (Invoiced)</th>
            <th scope="col">Collection (Paid)</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.monthKey}>
              <td>{point.monthLabel}</td>
              <td>{formatINR(point.revenuePaise)}</td>
              <td>{formatINR(point.collectionPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
