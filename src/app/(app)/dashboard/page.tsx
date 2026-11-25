import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  IndianRupee,
  ReceiptIndianRupee,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import {
  getDashboardData,
  type DashboardInvoiceSummary,
} from "@/lib/queries/dashboard";
import { cn } from "@/lib/utils";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Dashboard | HisaabPro",
  description: "Overview of your INR invoicing, collections, and upcoming receivables.",
};

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) {
    return isoDate;
  }
  return DISPLAY_DATE_FORMATTER.format(new Date(Date.UTC(year, month - 1, day)));
}

function getInvoiceHref(invoice: DashboardInvoiceSummary): string {
  return invoice.effective_status === "draft"
    ? `/invoices/${invoice.id}/edit`
    : `/invoices/${invoice.id}`;
}

function DueInvoiceList({
  invoices,
  amountLabel,
  amountClassName,
}: {
  invoices: DashboardInvoiceSummary[];
  amountLabel: string;
  amountClassName?: string;
}) {
  return (
    <div className="divide-y divide-slate-100">
      {invoices.slice(0, 5).map((invoice) => (
        <Link
          key={invoice.id}
          href={getInvoiceHref(invoice)}
          className="flex items-center justify-between gap-3 py-3 transition-colors first:pt-0 last:pb-0 hover:bg-slate-50/70"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-sm font-medium text-slate-900">
                {invoice.invoice_number ?? "DRAFT"}
              </span>
              <StatusBadge status={invoice.effective_status} />
            </div>
            <p className="truncate text-xs text-slate-500">
              {invoice.customer_name} · Due {formatDisplayDate(invoice.due_date)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p
              className={cn(
                "font-mono text-sm font-semibold tabular-nums",
                amountClassName ?? "text-slate-900",
              )}
            >
              {formatINR(invoice.outstanding_paise)}
            </p>
            <p className="text-[11px] text-slate-500">{amountLabel}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-40 animate-pulse rounded-md bg-slate-200/80" />
          <div className="h-4 w-72 animate-pulse rounded-md bg-slate-200/60" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-xl border border-slate-200/80 bg-white"
          />
        ))}
      </div>

      <div className="h-[380px] animate-pulse rounded-xl border border-slate-200/80 bg-white" />
    </div>
  );
}

async function DashboardContent() {
  const business = await requireBusiness();
  const data = await getDashboardData(business.id);
  const { kpis } = data;

  const kpiCards = [
    {
      label: "Total Invoiced",
      value: formatINR(kpis.totalInvoicedPaise),
      helper: "Finalized non-cancelled revenue",
      icon: TrendingUp,
      iconClass: "bg-indigo-50 text-indigo-600",
      valueClass: "text-slate-950",
    },
    {
      label: "Total Collected",
      value: formatINR(kpis.totalCollectedPaise),
      helper: "Valid recorded payments",
      icon: Wallet,
      iconClass: "bg-emerald-50 text-emerald-600",
      valueClass: "text-emerald-700",
    },
    {
      label: "Outstanding Payments",
      value: formatINR(kpis.outstandingPaise),
      helper: "Unpaid balance across active invoices",
      icon: Clock,
      iconClass: "bg-amber-50 text-amber-600",
      valueClass: "text-slate-950",
    },
    {
      label: "Overdue Payments",
      value: formatINR(kpis.overduePaise),
      helper:
        kpis.overdueCount === 1
          ? "1 invoice past due date"
          : `${kpis.overdueCount} invoices past due date`,
      icon: AlertTriangle,
      iconClass:
        kpis.overduePaise > 0
          ? "bg-rose-50 text-rose-600"
          : "bg-slate-100 text-slate-500",
      valueClass: kpis.overduePaise > 0 ? "text-rose-700" : "text-slate-950",
    },
    {
      label: "Total Invoices",
      value: String(kpis.totalInvoices),
      helper: "All drafts & finalized invoices",
      icon: FileText,
      iconClass: "bg-blue-50 text-blue-600",
      valueClass: "text-slate-950",
    },
    {
      label: "Total Customers",
      value: String(kpis.totalCustomers),
      helper: "Active billing contacts",
      icon: Users,
      iconClass: "bg-violet-50 text-violet-600",
      valueClass: "text-slate-950",
    },
  ] as const;

  const quickActions = [
    {
      title: "Create Invoice",
      description: "Build a GST-ready INR bill in under a minute",
      href: "/invoices/new",
      icon: FilePlus2,
      accentClass: "bg-indigo-50 text-indigo-600",
    },
    {
      title: "Add Customer",
      description: "Save buyer details, GSTIN, and WhatsApp phone",
      href: "/customers",
      icon: UserPlus,
      accentClass: "bg-blue-50 text-blue-600",
    },
    {
      title: "View Invoices",
      description: "Filter drafts, sent bills, and overdue receivables",
      href: "/invoices",
      icon: FileText,
      accentClass: "bg-slate-100 text-slate-700",
    },
    {
      title: "Record Payment",
      description: "Log UPI, bank transfer, or cash collections",
      href: "/payments",
      icon: IndianRupee,
      accentClass: "bg-emerald-50 text-emerald-600",
    },
  ] as const;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500">
            Real-time billing summary for {business.business_name} as of{" "}
            {formatDisplayDate(data.todayIst)} (IST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/customers"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <UserPlus className="size-4" />
            Add Customer
          </Link>
          <Link
            href="/invoices/new"
            className={cn(
              buttonVariants({ size: "sm" }),
              "bg-indigo-600 text-white hover:bg-indigo-700",
            )}
          >
            <FilePlus2 className="size-4" />
            Create Invoice
          </Link>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <section aria-label="Key billing metrics">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.label} className="gap-3 py-5">
                <CardContent className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                      {card.label}
                    </p>
                    <p
                      className={cn(
                        "truncate font-mono text-2xl font-semibold tracking-tight tabular-nums",
                        card.valueClass,
                      )}
                    >
                      {card.value}
                    </p>
                    <p className="text-xs text-slate-500">{card.helper}</p>
                  </div>
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-lg",
                      card.iconClass,
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                href={action.href}
                className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs transition-all hover:border-indigo-200 hover:shadow-sm"
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-lg",
                    action.accentClass,
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
                    {action.title}
                    <ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {action.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {kpis.totalInvoices === 0 ? (
        <EmptyState
          icon={<ReceiptIndianRupee className="size-6" />}
          title="Create your first invoice"
          description="Your workspace is ready. Create a GST-ready INR invoice in under 60 seconds, download a crisp PDF, and share a payment link directly on WhatsApp."
          action={
            <Link
              href="/invoices/new"
              className={cn(
                buttonVariants({ size: "lg" }),
                "bg-indigo-600 px-5 text-white hover:bg-indigo-700",
              )}
            >
              <FilePlus2 className="size-4" />
              Create Your First Invoice
            </Link>
          }
          secondaryAction={
            <Link
              href="/customers"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "px-4")}
            >
              <UserPlus className="size-4" />
              Add a Customer
            </Link>
          }
          className="bg-white shadow-sm"
        />
      ) : (
        <>
          {/* Revenue vs Collection Chart */}
          <Card>
            <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Revenue vs. Collection</CardTitle>
                <CardDescription>
                  Monthly finalized invoiced revenue compared with valid payments over the last 6 months.
                </CardDescription>
              </div>
              <Link
                href="/reports"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                Full reports
                <ArrowRight className="size-3.5" />
              </Link>
            </CardHeader>
            <CardContent>
              <RevenueChart data={data.monthlySeries} />
            </CardContent>
          </Card>

          {/* Upcoming & Overdue Lists */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarClock className="size-4 text-amber-600" />
                    Upcoming Payments
                  </CardTitle>
                  <CardDescription>
                    Unpaid or partially paid invoices due within the next 7 days.
                  </CardDescription>
                </div>
                {data.upcomingPayments.length > 0 ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                    {data.upcomingPayments.length}
                  </span>
                ) : null}
              </CardHeader>
              <CardContent>
                {data.upcomingPayments.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<CheckCircle2 className="size-5 text-emerald-600" />}
                    title="No payments due in the next 7 days"
                    description="Upcoming finalized invoices due soon will appear here so you can follow up ahead of time."
                  />
                ) : (
                  <DueInvoiceList
                    invoices={data.upcomingPayments}
                    amountLabel="Outstanding"
                    amountClassName="text-slate-900"
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <AlertTriangle className="size-4 text-rose-600" />
                    Overdue Invoices
                  </CardTitle>
                  <CardDescription>
                    Finalized invoices past their due date with unpaid balance.
                  </CardDescription>
                </div>
                {data.overdueInvoices.length > 0 ? (
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                    {data.overdueInvoices.length}
                  </span>
                ) : null}
              </CardHeader>
              <CardContent>
                {data.overdueInvoices.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<CheckCircle2 className="size-5 text-emerald-600" />}
                    title="No overdue invoices"
                    description="Great news — none of your finalized invoices are past due right now."
                  />
                ) : (
                  <DueInvoiceList
                    invoices={data.overdueInvoices}
                    amountLabel="Overdue"
                    amountClassName="text-rose-700"
                  />
                )}
              </CardContent>
            </Card>
          </div>

          {/* Recent Invoices */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Recent Invoices</CardTitle>
                <CardDescription>
                  Your 5 most recent invoices across drafts and finalized bills.
                </CardDescription>
              </div>
              <Link
                href="/invoices"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                View all
                <ArrowRight className="size-3.5" />
              </Link>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase">
                      <th className="pb-3 pr-4">Invoice</th>
                      <th className="pb-3 pr-4">Customer</th>
                      <th className="pb-3 pr-4">Date</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentInvoices.map((invoice) => (
                      <tr
                        key={invoice.id}
                        className="transition-colors hover:bg-slate-50/80"
                      >
                        <td className="py-3 pr-4 font-mono font-medium text-slate-900">
                          <Link
                            href={getInvoiceHref(invoice)}
                            className="hover:text-indigo-600 hover:underline"
                          >
                            {invoice.invoice_number ?? "DRAFT"}
                          </Link>
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {invoice.customer_name}
                        </td>
                        <td className="py-3 pr-4 text-slate-500">
                          {formatDisplayDate(invoice.invoice_date)}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge status={invoice.effective_status} />
                        </td>
                        <td className="py-3 text-right font-mono font-semibold text-slate-950 tabular-nums">
                          {formatINR(invoice.total_paise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
