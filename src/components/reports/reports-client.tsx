"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  CalendarRange,
  Clock,
  Download,
  FileText,
  Lock,
  ReceiptIndianRupee,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import type {
  DateRangePreset,
  ReportsData,
  ReportType,
} from "@/lib/queries/reports";
import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment";
import { cn } from "@/lib/utils";

const PRESET_OPTIONS: ReadonlyArray<{ value: DateRangePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "this_week", label: "This Week" },
  { value: "this_month", label: "This Month" },
  { value: "last_month", label: "Last Month" },
  { value: "this_year", label: "This Year" },
  { value: "custom", label: "Custom" },
];

const REPORT_TABS: ReadonlyArray<{
  value: ReportType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: "revenue", label: "Revenue", icon: BarChart3 },
  { value: "invoices", label: "Invoices", icon: FileText },
  { value: "customers", label: "Customers", icon: Users },
];

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDisplayDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  return DISPLAY_DATE_FORMATTER.format(new Date(Date.UTC(year, month - 1, day)));
}

function buildReportsPageUrl(params: {
  preset: DateRangePreset;
  tab: ReportType;
  from?: string;
  to?: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("preset", params.preset);
  sp.set("tab", params.tab);
  if (params.preset === "custom" && params.from && params.to) {
    sp.set("from", params.from);
    sp.set("to", params.to);
  }
  return `/reports?${sp.toString()}`;
}

function buildExportUrl(params: {
  type: ReportType;
  preset: DateRangePreset;
  from: string;
  to: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("type", params.type);
  sp.set("preset", params.preset);
  if (params.preset === "custom") {
    sp.set("from", params.from);
    sp.set("to", params.to);
  }
  return `/api/reports/export?${sp.toString()}`;
}

export interface ReportsClientProps {
  businessName: string;
  preset: DateRangePreset;
  initialTab: ReportType;
  data: ReportsData;
  canExport?: boolean;
}

export function ReportsClient({
  businessName,
  preset,
  initialTab,
  data,
  canExport = false,
}: ReportsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<ReportType>(initialTab);
  const [showCustomInputs, setShowCustomInputs] = React.useState(
    preset === "custom",
  );
  const [customFrom, setCustomFrom] = React.useState(data.range.from);
  const [customTo, setCustomTo] = React.useState(data.range.to);
  const [customError, setCustomError] = React.useState<string | null>(null);

  const handlePresetClick = (nextPreset: DateRangePreset) => {
    setCustomError(null);
    if (nextPreset === "custom") {
      setShowCustomInputs(true);
      setCustomFrom(data.range.from);
      setCustomTo(data.range.to);
      return;
    }

    setShowCustomInputs(false);
    router.push(
      buildReportsPageUrl({
        preset: nextPreset,
        tab: activeTab,
      }),
    );
  };

  const handleApplyCustomRange = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customFrom || !customTo) {
      setCustomError("Please select both start and end dates.");
      return;
    }
    if (customFrom > customTo) {
      setCustomError("Start date cannot be after end date.");
      return;
    }
    setCustomError(null);
    router.push(
      buildReportsPageUrl({
        preset: "custom",
        tab: activeTab,
        from: customFrom,
        to: customTo,
      }),
    );
  };

  const handleTabChange = (nextTab: ReportType) => {
    setActiveTab(nextTab);
    const nextUrl = buildReportsPageUrl({
      preset,
      tab: nextTab,
      from: data.range.from,
      to: data.range.to,
    });
    window.history.replaceState(null, "", nextUrl);
  };

  const exportHref = buildExportUrl({
    type: activeTab,
    preset,
    from: data.range.from,
    to: data.range.to,
  });

  const activeTabLabel =
    REPORT_TABS.find((tab) => tab.value === activeTab)?.label ?? "Report";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            Reports
          </h1>
          <p className="text-sm text-slate-500">
            Revenue, invoice, and customer insights for {businessName} (
            {formatDisplayDate(data.range.from)} –{" "}
            {formatDisplayDate(data.range.to)} IST).
          </p>
        </div>

        {canExport ? (
          <a
            href={exportHref}
            download
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "self-start bg-white sm:self-auto",
            )}
          >
            <Download className="size-4" />
            Export {activeTabLabel} CSV
          </a>
        ) : (
          <Link
            href="/pricing"
            title="Upgrade to Pro to export CSV reports"
            onClick={() =>
              toast.info("CSV report exports are available on the Pro plan.")
            }
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "self-start border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 sm:self-auto",
            )}
          >
            <Lock className="size-3.5" />
            Pro · Export CSV
          </Link>
        )}
      </div>

      {/* Date Range Preset Bar */}
      <Card className="py-4">
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <CalendarRange className="size-4 text-indigo-600" />
              <span>Date Range (IST)</span>
            </div>

            <div
              role="group"
              aria-label="Date range presets"
              className="flex flex-wrap gap-1.5"
            >
              {PRESET_OPTIONS.map((option) => {
                const isSelected =
                  option.value === "custom"
                    ? showCustomInputs || preset === "custom"
                    : !showCustomInputs && preset === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handlePresetClick(option.value)}
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                      isSelected
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {showCustomInputs ? (
            <form
              onSubmit={handleApplyCustomRange}
              className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-end"
            >
              <div className="space-y-1">
                <Label htmlFor="report-from-date" className="text-xs">
                  From
                </Label>
                <Input
                  id="report-from-date"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-9 w-full sm:w-44"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="report-to-date" className="text-xs">
                  To
                </Label>
                <Input
                  id="report-to-date"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-9 w-full sm:w-44"
                  required
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Apply Range
              </Button>
              {customError ? (
                <p className="text-xs font-medium text-rose-600">
                  {customError}
                </p>
              ) : null}
            </form>
          ) : null}
        </CardContent>
      </Card>

      {/* Report Tabs */}
      <div
        role="tablist"
        aria-label="Report categories"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
      >
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabChange(tab.value)}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="size-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Revenue Tab */}
      {activeTab === "revenue" ? (
        <div role="tabpanel" aria-label="Revenue report" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="py-5">
              <CardContent className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                    Total Invoiced
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-slate-950 tabular-nums">
                    {formatINR(data.revenue.totalInvoicedPaise)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Finalized non-cancelled invoices
                  </p>
                </div>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <TrendingUp className="size-5" />
                </span>
              </CardContent>
            </Card>

            <Card className="py-5">
              <CardContent className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                    Total Collected
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                    {formatINR(data.revenue.totalCollectedPaise)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Valid payments in range
                  </p>
                </div>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Wallet className="size-5" />
                </span>
              </CardContent>
            </Card>

            <Card className="py-5">
              <CardContent className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                    Outstanding
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-slate-950 tabular-nums">
                    {formatINR(data.revenue.outstandingPaise)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Unpaid on range invoices
                  </p>
                </div>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <Clock className="size-5" />
                </span>
              </CardContent>
            </Card>

            <Card className="py-5">
              <CardContent className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                    Total Tax (GST)
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-slate-950 tabular-nums">
                    {formatINR(data.revenue.totalTaxPaise)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Tax billed in range
                  </p>
                </div>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <ReceiptIndianRupee className="size-5" />
                </span>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Monthly Revenue vs. Collection Trend
              </CardTitle>
              <CardDescription>
                Month-by-month finalized invoiced totals compared with valid
                collections within the selected range.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RevenueChart data={data.revenue.monthlyTrends} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Monthly Breakdown</CardTitle>
              <CardDescription>
                Exact integer-paise totals aggregated by calendar month.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase">
                      <th className="pr-4 pb-3">Month</th>
                      <th className="pr-4 pb-3 text-right">Invoiced</th>
                      <th className="pb-3 text-right">Collected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.revenue.monthlyTrends.map((point) => (
                      <tr
                        key={point.monthKey}
                        className="transition-colors hover:bg-slate-50/70"
                      >
                        <td className="py-3 pr-4 font-medium text-slate-900">
                          {point.monthLabel}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-950 tabular-nums">
                          {formatINR(point.revenuePaise)}
                        </td>
                        <td className="py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatINR(point.collectionPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Invoices Tab */}
      {activeTab === "invoices" ? (
        <div role="tabpanel" aria-label="Invoice report" className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: "Total",
                value: data.invoiceReport.totalInvoices,
                tone: "text-slate-950",
              },
              {
                label: "Paid",
                value: data.invoiceReport.paidInvoices,
                tone: "text-emerald-700",
              },
              {
                label: "Unpaid",
                value: data.invoiceReport.unpaidInvoices,
                tone: "text-amber-700",
              },
              {
                label: "Overdue",
                value: data.invoiceReport.overdueInvoices,
                tone:
                  data.invoiceReport.overdueInvoices > 0
                    ? "text-rose-700"
                    : "text-slate-950",
              },
              {
                label: "Drafts",
                value: data.invoiceReport.draftInvoices,
                tone: "text-slate-700",
              },
              {
                label: "Cancelled",
                value: data.invoiceReport.cancelledInvoices,
                tone: "text-zinc-500",
              },
            ].map((stat) => (
              <Card key={stat.label} className="py-4">
                <CardContent className="space-y-1">
                  <p className="text-xs font-medium text-slate-500 uppercase">
                    {stat.label}
                  </p>
                  <p
                    className={cn(
                      "font-mono text-2xl font-semibold tabular-nums",
                      stat.tone,
                    )}
                  >
                    {stat.value}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Invoices in Range</CardTitle>
              <CardDescription>
                All invoices dated between {formatDisplayDate(data.range.from)}{" "}
                and {formatDisplayDate(data.range.to)}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.invoiceReport.rows.length === 0 ? (
                <EmptyState
                  compact
                  icon={<FileText className="size-5" />}
                  title="No invoices in this date range"
                  description="Try expanding your date range or selecting a different preset to view invoice records."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase">
                        <th className="pr-4 pb-3">Invoice</th>
                        <th className="pr-4 pb-3">Customer</th>
                        <th className="pr-4 pb-3">Date</th>
                        <th className="pr-4 pb-3">Due</th>
                        <th className="pr-4 pb-3">Status</th>
                        <th className="pr-4 pb-3 text-right">Total</th>
                        <th className="pr-4 pb-3 text-right">Paid</th>
                        <th className="pb-3 text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.invoiceReport.rows.map((row) => (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-slate-50/70"
                        >
                          <td className="py-3 pr-4 font-mono font-medium text-slate-900">
                            <Link
                              href={
                                row.effective_status === "draft"
                                  ? `/invoices/${row.id}/edit`
                                  : `/invoices/${row.id}`
                              }
                              className="hover:text-indigo-600 hover:underline"
                            >
                              {row.invoice_number ?? "DRAFT"}
                            </Link>
                          </td>
                          <td className="py-3 pr-4 text-slate-700">
                            {row.customer_name}
                          </td>
                          <td className="py-3 pr-4 text-slate-500">
                            {formatDisplayDate(row.invoice_date)}
                          </td>
                          <td className="py-3 pr-4 text-slate-500">
                            {formatDisplayDate(row.due_date)}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge status={row.effective_status} />
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-950 tabular-nums">
                            {formatINR(row.total_paise)}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono text-emerald-700 tabular-nums">
                            {formatINR(row.amount_paid_paise)}
                          </td>
                          <td
                            className={cn(
                              "py-3 text-right font-mono font-medium tabular-nums",
                              row.outstanding_paise > 0 &&
                                row.effective_status === "overdue"
                                ? "text-rose-700"
                                : "text-slate-900",
                            )}
                          >
                            {formatINR(row.outstanding_paise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Customers Tab */}
      {activeTab === "customers" ? (
        <div role="tabpanel" aria-label="Customer report" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Customer Billing Summary
              </CardTitle>
              <CardDescription>
                Totals across each customer&apos;s finalized non-cancelled
                invoices in range (Collected reflects payments applied to those
                invoices), alongside recent valid payments recorded in range.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.customerReport.rows.length === 0 ? (
                <EmptyState
                  compact
                  icon={<AlertTriangle className="size-5 text-slate-400" />}
                  title="No customer billing activity in this range"
                  description="Finalized non-cancelled invoices within the selected date range will appear here grouped by customer."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase">
                        <th className="pr-4 pb-3">Customer</th>
                        <th className="pr-4 pb-3 text-right">Invoices</th>
                        <th className="pr-4 pb-3 text-right">Invoiced</th>
                        <th className="pr-4 pb-3 text-right">Collected</th>
                        <th className="pr-4 pb-3 text-right">Outstanding</th>
                        <th className="pb-3">Recent Payments (in range)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.customerReport.rows.map((row) => (
                        <tr
                          key={row.customerId}
                          className="align-top transition-colors hover:bg-slate-50/70"
                        >
                          <td className="py-3 pr-4">
                            {row.customerId !== "unassigned" ? (
                              <Link
                                href={`/customers/${row.customerId}`}
                                className="font-medium text-slate-900 hover:text-indigo-600 hover:underline"
                              >
                                {row.customerName}
                              </Link>
                            ) : (
                              <span className="font-medium text-slate-900">
                                {row.customerName}
                              </span>
                            )}
                            {row.gstin || row.email ? (
                              <p className="text-xs text-slate-500">
                                {[row.gstin, row.email]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono text-slate-700 tabular-nums">
                            {row.invoiceCount}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-950 tabular-nums">
                            {formatINR(row.invoicedPaise)}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono text-emerald-700 tabular-nums">
                            {formatINR(row.collectedPaise)}
                          </td>
                          <td
                            className={cn(
                              "py-3 pr-4 text-right font-mono font-medium tabular-nums",
                              row.outstandingPaise > 0
                                ? "text-amber-700"
                                : "text-slate-600",
                            )}
                          >
                            {formatINR(row.outstandingPaise)}
                          </td>
                          <td className="py-3">
                            {row.recentPayments.length === 0 ? (
                              <span className="text-xs text-slate-400">
                                No payments in range
                              </span>
                            ) : (
                              <ul className="space-y-1 text-xs text-slate-600">
                                {row.recentPayments.map((payment) => (
                                  <li
                                    key={payment.id}
                                    className="flex items-center justify-between gap-3"
                                  >
                                    <span>
                                      {formatDisplayDate(payment.payment_date)}{" "}
                                      ·{" "}
                                      {
                                        PAYMENT_METHOD_LABELS[
                                          payment.payment_method
                                        ]
                                      }
                                      {payment.invoice_number
                                        ? ` (${payment.invoice_number})`
                                        : ""}
                                    </span>
                                    <span className="font-mono font-medium text-emerald-700 tabular-nums">
                                      {formatINR(payment.amount_paise)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
