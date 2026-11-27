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
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/ui/data-table";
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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Reports
          </h1>
          <p className="text-sm text-muted-foreground">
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
              "self-start bg-card sm:self-auto",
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
              "self-start border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 sm:self-auto",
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
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <CalendarRange className="size-4 text-primary" />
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
                    aria-pressed={isSelected}
                    onClick={() => handlePresetClick(option.value)}
                    className={cn(
                      "cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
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
              className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-end"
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
              <Button type="submit" size="sm">
                Apply Range
              </Button>
              {customError ? (
                <p className="text-xs font-medium text-destructive">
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
        className="flex flex-nowrap gap-1.5 overflow-x-auto border-b border-border pb-2 [scrollbar-width:none] sm:gap-2 [&::-webkit-scrollbar]:hidden"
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
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm",
                isActive
                  ? "bg-primary/10 text-primary ring-1 ring-primary/25"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <Icon className="size-3.5 sm:size-4" />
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
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Total Invoiced
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-foreground tabular-nums">
                    {formatINR(data.revenue.totalInvoicedPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Finalized non-cancelled invoices
                  </p>
                </div>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <TrendingUp className="size-5" />
                </span>
              </CardContent>
            </Card>

            <Card className="py-5">
              <CardContent className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Total Collected
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                    {formatINR(data.revenue.totalCollectedPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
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
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Outstanding
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-foreground tabular-nums">
                    {formatINR(data.revenue.outstandingPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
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
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Total Tax (GST)
                  </p>
                  <p className="truncate font-mono text-2xl font-semibold text-foreground tabular-nums">
                    {formatINR(data.revenue.totalTaxPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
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

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border bg-muted/25 py-5">
              <CardTitle className="text-base">Monthly Breakdown</CardTitle>
              <CardDescription>
                Monthly invoiced and collected totals.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable>
                <DataTableHeader>
                  <DataTableRow className="hover:bg-transparent">
                    <DataTableHead>Month</DataTableHead>
                    <DataTableHead className="text-right">Invoiced</DataTableHead>
                    <DataTableHead className="text-right">Collected</DataTableHead>
                  </DataTableRow>
                </DataTableHeader>
                <DataTableBody>
                  {data.revenue.monthlyTrends.map((point) => (
                    <DataTableRow key={point.monthKey}>
                      <DataTableCell className="font-medium text-foreground">
                        {point.monthLabel}
                      </DataTableCell>
                      <DataTableCell className="text-right font-mono font-semibold text-foreground tabular-nums">
                        {formatINR(point.revenuePaise)}
                      </DataTableCell>
                      <DataTableCell className="text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatINR(point.collectionPaise)}
                      </DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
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
                tone: "text-foreground",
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
                    ? "text-destructive"
                    : "text-foreground",
              },
              {
                label: "Drafts",
                value: data.invoiceReport.draftInvoices,
                tone: "text-foreground",
              },
              {
                label: "Cancelled",
                value: data.invoiceReport.cancelledInvoices,
                tone: "text-muted-foreground",
              },
            ].map((stat) => (
              <Card key={stat.label} className="py-4">
                <CardContent className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground uppercase">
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

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border bg-muted/25 py-5">
              <CardTitle className="text-base">Invoices in Range</CardTitle>
              <CardDescription>
                All invoices dated between {formatDisplayDate(data.range.from)}{" "}
                and {formatDisplayDate(data.range.to)}.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {data.invoiceReport.rows.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    compact
                    icon={<FileText className="size-5" />}
                    title="No invoices in this date range"
                    description="Try expanding your date range or selecting a different preset to view invoice records."
                  />
                </div>
              ) : (
                <>
                  {/* Mobile list */}
                  <div className="divide-y divide-border md:hidden">
                    {data.invoiceReport.rows.map((row) => (
                      <div key={row.id} className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link
                              href={
                                row.effective_status === "draft"
                                  ? `/invoices/${row.id}/edit`
                                  : `/invoices/${row.id}`
                              }
                              className="font-mono text-sm font-semibold text-primary hover:underline"
                            >
                              {row.invoice_number ?? "DRAFT"}
                            </Link>
                            <p className="truncate text-sm font-medium text-foreground">
                              {row.customer_name}
                            </p>
                          </div>
                          <StatusBadge status={row.effective_status} />
                        </div>

                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>
                            {formatDisplayDate(row.invoice_date)} · Due{" "}
                            {formatDisplayDate(row.due_date)}
                          </span>
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {formatINR(row.total_paise)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-emerald-700 tabular-nums">
                            Paid {formatINR(row.amount_paid_paise)}
                          </span>
                          <span
                            className={cn(
                              "font-mono font-medium tabular-nums",
                              row.outstanding_paise > 0 &&
                                row.effective_status === "overdue"
                                ? "text-destructive"
                                : "text-muted-foreground",
                            )}
                          >
                            Due {formatINR(row.outstanding_paise)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop DataTable */}
                  <div className="hidden md:block">
                    <DataTable>
                      <DataTableHeader>
                        <DataTableRow className="hover:bg-transparent">
                          <DataTableHead>Invoice</DataTableHead>
                          <DataTableHead>Customer</DataTableHead>
                          <DataTableHead>Date</DataTableHead>
                          <DataTableHead>Due</DataTableHead>
                          <DataTableHead>Status</DataTableHead>
                          <DataTableHead className="text-right">Total</DataTableHead>
                          <DataTableHead className="text-right">Paid</DataTableHead>
                          <DataTableHead className="text-right">
                            Outstanding
                          </DataTableHead>
                        </DataTableRow>
                      </DataTableHeader>
                      <DataTableBody>
                        {data.invoiceReport.rows.map((row) => (
                          <DataTableRow key={row.id}>
                            <DataTableCell className="font-mono font-medium text-foreground">
                              <Link
                                href={
                                  row.effective_status === "draft"
                                    ? `/invoices/${row.id}/edit`
                                    : `/invoices/${row.id}`
                                }
                                className="text-primary hover:underline"
                              >
                                {row.invoice_number ?? "DRAFT"}
                              </Link>
                            </DataTableCell>
                            <DataTableCell className="text-foreground">
                              {row.customer_name}
                            </DataTableCell>
                            <DataTableCell className="text-muted-foreground whitespace-nowrap">
                              {formatDisplayDate(row.invoice_date)}
                            </DataTableCell>
                            <DataTableCell className="text-muted-foreground whitespace-nowrap">
                              {formatDisplayDate(row.due_date)}
                            </DataTableCell>
                            <DataTableCell>
                              <StatusBadge status={row.effective_status} />
                            </DataTableCell>
                            <DataTableCell className="text-right font-mono font-semibold text-foreground tabular-nums">
                              {formatINR(row.total_paise)}
                            </DataTableCell>
                            <DataTableCell className="text-right font-mono text-emerald-700 tabular-nums">
                              {formatINR(row.amount_paid_paise)}
                            </DataTableCell>
                            <DataTableCell
                              className={cn(
                                "text-right font-mono font-medium tabular-nums",
                                row.outstanding_paise > 0 &&
                                  row.effective_status === "overdue"
                                  ? "text-destructive"
                                  : "text-foreground",
                              )}
                            >
                              {formatINR(row.outstanding_paise)}
                            </DataTableCell>
                          </DataTableRow>
                        ))}
                      </DataTableBody>
                    </DataTable>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Customers Tab */}
      {activeTab === "customers" ? (
        <div role="tabpanel" aria-label="Customer report" className="space-y-6">
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border bg-muted/25 py-5">
              <CardTitle className="text-base">
                Customer Billing Summary
              </CardTitle>
              <CardDescription>
                Totals across each customer&apos;s finalized non-cancelled
                invoices in range (Collected reflects payments applied to those
                invoices), alongside recent valid payments recorded in range.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {data.customerReport.rows.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    compact
                    icon={<AlertTriangle className="size-5 text-muted-foreground" />}
                    title="No customer billing activity in this range"
                    description="Finalized non-cancelled invoices within the selected date range will appear here grouped by customer."
                  />
                </div>
              ) : (
                <>
                  {/* Mobile list */}
                  <div className="divide-y divide-border md:hidden">
                    {data.customerReport.rows.map((row) => (
                      <div key={row.customerId} className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {row.customerId !== "unassigned" ? (
                              <Link
                                href={`/customers/${row.customerId}`}
                                className="font-medium text-foreground hover:text-primary hover:underline"
                              >
                                {row.customerName}
                              </Link>
                            ) : (
                              <span className="font-medium text-foreground">
                                {row.customerName}
                              </span>
                            )}
                            {row.gstin || row.email ? (
                              <p className="truncate text-xs text-muted-foreground">
                                {[row.gstin, row.email]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                          </div>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                            {row.invoiceCount}{" "}
                            {row.invoiceCount === 1 ? "invoice" : "invoices"}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/35 p-2.5 text-xs">
                          <div>
                            <p className="text-muted-foreground">Invoiced</p>
                            <p className="font-mono font-semibold text-foreground tabular-nums">
                              {formatINR(row.invoicedPaise)}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Collected</p>
                            <p className="font-mono font-medium text-emerald-700 tabular-nums">
                              {formatINR(row.collectedPaise)}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Outstanding</p>
                            <p
                              className={cn(
                                "font-mono font-medium tabular-nums",
                                row.outstandingPaise > 0
                                  ? "text-amber-700"
                                  : "text-muted-foreground",
                              )}
                            >
                              {formatINR(row.outstandingPaise)}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop DataTable */}
                  <div className="hidden md:block">
                    <DataTable>
                      <DataTableHeader>
                        <DataTableRow className="hover:bg-transparent">
                          <DataTableHead>Customer</DataTableHead>
                          <DataTableHead className="text-right">
                            Invoices
                          </DataTableHead>
                          <DataTableHead className="text-right">
                            Invoiced
                          </DataTableHead>
                          <DataTableHead className="text-right">
                            Collected
                          </DataTableHead>
                          <DataTableHead className="text-right">
                            Outstanding
                          </DataTableHead>
                          <DataTableHead>Recent Payments (in range)</DataTableHead>
                        </DataTableRow>
                      </DataTableHeader>
                      <DataTableBody>
                        {data.customerReport.rows.map((row) => (
                          <DataTableRow key={row.customerId} className="align-top">
                            <DataTableCell>
                              {row.customerId !== "unassigned" ? (
                                <Link
                                  href={`/customers/${row.customerId}`}
                                  className="font-medium text-foreground hover:text-primary hover:underline"
                                >
                                  {row.customerName}
                                </Link>
                              ) : (
                                <span className="font-medium text-foreground">
                                  {row.customerName}
                                </span>
                              )}
                              {row.gstin || row.email ? (
                                <p className="text-xs text-muted-foreground">
                                  {[row.gstin, row.email]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              ) : null}
                            </DataTableCell>
                            <DataTableCell className="text-right font-mono text-muted-foreground tabular-nums">
                              {row.invoiceCount}
                            </DataTableCell>
                            <DataTableCell className="text-right font-mono font-semibold text-foreground tabular-nums">
                              {formatINR(row.invoicedPaise)}
                            </DataTableCell>
                            <DataTableCell className="text-right font-mono text-emerald-700 tabular-nums">
                              {formatINR(row.collectedPaise)}
                            </DataTableCell>
                            <DataTableCell
                              className={cn(
                                "text-right font-mono font-medium tabular-nums",
                                row.outstandingPaise > 0
                                  ? "text-amber-700"
                                  : "text-muted-foreground",
                              )}
                            >
                              {formatINR(row.outstandingPaise)}
                            </DataTableCell>
                            <DataTableCell>
                              {row.recentPayments.length === 0 ? (
                                <span className="text-xs text-muted-foreground">
                                  No payments in range
                                </span>
                              ) : (
                                <ul className="space-y-1 text-xs text-muted-foreground">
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
                            </DataTableCell>
                          </DataTableRow>
                        ))}
                      </DataTableBody>
                    </DataTable>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
