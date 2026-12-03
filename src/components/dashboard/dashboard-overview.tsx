import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  IndianRupee,
  Plus,
  ReceiptIndianRupee,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { Badge } from "@/components/ui/badge";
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
import { FREE_LIMITS } from "@/lib/billing/plans";
import { formatINR } from "@/lib/format";
import {
  getBusinessBillingContext,
  type BusinessBillingContext,
} from "@/lib/queries/billing";
import {
  getDashboardData,
  type DashboardInvoiceSummary,
} from "@/lib/queries/dashboard";
import { cn } from "@/lib/utils";
import { requireBusiness } from "@/lib/workspace";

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

function getMeterFillClass(used: number, limit: number): string {
  if (used >= limit) return "bg-destructive";
  if (used >= Math.ceil(limit * 0.8)) return "bg-amber-500";
  return "bg-primary";
}

function UsageProgressMeter({
  label,
  used,
  limit,
  unitLabel,
}: {
  label: string;
  used: number;
  limit: number;
  unitLabel: string;
}) {
  const percent = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="shrink-0 whitespace-nowrap font-mono font-medium text-muted-foreground tabular-nums">
          {used} / {limit} {unitLabel}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            getMeterFillClass(used, limit),
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function FreePlanUsageBanner({ billing }: { billing: BusinessBillingContext }) {
  if (billing.effectiveTier !== "free") {
    return null;
  }

  const nearOrAtLimit =
    billing.finalizedInvoicesThisMonth >=
      Math.ceil(FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH * 0.8) ||
    billing.activeCustomersCount >=
      Math.ceil(FREE_LIMITS.MAX_ACTIVE_CUSTOMERS * 0.8);

  return (
    <Card
      className={cn(
        "gap-4 border-border bg-card py-4 shadow-xs",
        nearOrAtLimit && "border-amber-200 bg-amber-50/40",
      )}
    >
      <CardContent className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="space-y-1 xl:max-w-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Free Plan</Badge>
            <span className="text-sm font-semibold text-foreground">
              Monthly workspace allowances
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Upgrade to Pro (₹499/mo) for unlimited GST invoices, unlimited
            customers, CSV exports, and white-label PDFs.
          </p>
        </div>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:flex-1">
          <UsageProgressMeter
            label="Finalized invoices (IST month)"
            used={billing.finalizedInvoicesThisMonth}
            limit={FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH}
            unitLabel="used"
          />
          <UsageProgressMeter
            label="Active customers"
            used={billing.activeCustomersCount}
            limit={FREE_LIMITS.MAX_ACTIVE_CUSTOMERS}
            unitLabel="active"
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/pricing"
            className={cn(
              buttonVariants({ variant: "default", size: "sm" }),
              "cursor-pointer shadow-xs",
            )}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            Upgrade to Pro
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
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
    <div className="divide-y divide-border/70">
      {invoices.slice(0, 5).map((invoice) => (
        <Link
          key={invoice.id}
          href={getInvoiceHref(invoice)}
          className="flex items-center justify-between gap-3 rounded-md py-3 transition-colors first:pt-0 last:pb-0 hover:bg-muted/45"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-sm font-medium text-foreground">
                {invoice.invoice_number ?? "DRAFT"}
              </span>
              <StatusBadge status={invoice.effective_status} />
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {invoice.customer_name} · Due {formatDisplayDate(invoice.due_date)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p
              className={cn(
                "font-mono text-sm font-semibold tabular-nums",
                amountClassName ?? "text-foreground",
              )}
            >
              {formatINR(invoice.outstanding_paise)}
            </p>
            <p className="text-[11px] text-muted-foreground">{amountLabel}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}

/**
 * Server-rendered billing overview for `/dashboard` covering KPIs, plan usage, chart, and invoice queues.
 */
export async function DashboardOverview() {
  const business = await requireBusiness();
  const [data, billing] = await Promise.all([
    getDashboardData(business.id),
    getBusinessBillingContext(business.id),
  ]);
  const { kpis } = data;

  const kpiCards = [
    {
      label: "Total Invoiced",
      value: formatINR(kpis.totalInvoicedPaise),
      helper: "Finalized non-cancelled revenue",
      icon: TrendingUp,
      iconClass: "bg-primary/10 text-primary",
      valueClass: "text-foreground",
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
      valueClass: "text-foreground",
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
          : "bg-muted text-muted-foreground",
      valueClass: kpis.overduePaise > 0 ? "text-rose-700" : "text-foreground",
    },
    {
      label: "Total Invoices",
      value: String(kpis.totalInvoices),
      helper: "All drafts & finalized invoices",
      icon: FileText,
      iconClass: "bg-blue-50 text-blue-600",
      valueClass: "text-foreground",
    },
    {
      label: "Total Customers",
      value: String(kpis.totalCustomers),
      helper: "Active billing contacts",
      icon: Users,
      iconClass: "bg-violet-50 text-violet-600",
      valueClass: "text-foreground",
    },
  ] as const;

  const quickActions = [
    {
      title: "Create Invoice",
      description: "Build a GST-ready INR bill fast",
      href: "/invoices/new",
      icon: Plus,
      accentClass: "bg-primary/10 text-primary",
    },
    {
      title: "Add Customer",
      description: "Save buyer GSTIN and WhatsApp number",
      href: "/customers",
      icon: UserPlus,
      accentClass: "bg-blue-50 text-blue-600",
    },
    {
      title: "View Invoices",
      description: "Track drafts, sent, and overdue bills",
      href: "/invoices",
      icon: FileText,
      accentClass: "bg-muted text-foreground/80",
    },
    {
      title: "Record Payment",
      description: "Log UPI, bank, or cash collections",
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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Real-time billing summary for {business.business_name} as of{" "}
            {formatDisplayDate(data.todayIst)} (IST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/customers"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "cursor-pointer bg-card",
            )}
          >
            <UserPlus className="size-4" aria-hidden="true" />
            Add Customer
          </Link>
          <Link
            href="/invoices/new"
            className={cn(
              buttonVariants({ variant: "default", size: "sm" }),
              "cursor-pointer shadow-xs",
            )}
          >
            <Plus className="size-4" aria-hidden="true" />
            Create Invoice
          </Link>
        </div>
      </div>

      {/* Past-due Pro billing alert */}
      {billing.isWarningPastDue ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <p>
              <span className="font-semibold">Payment Past Due.</span> Your Pro
              subscription renewal needs attention. Please update your payment
              method to avoid interruption.
            </p>
          </div>
          <Link
            href="/settings?tab=billing"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100",
            )}
          >
            <CreditCard className="size-3.5" aria-hidden="true" />
            Manage Billing
          </Link>
        </div>
      ) : null}

      {/* Free Plan Usage Meter */}
      <FreePlanUsageBanner billing={billing} />

      {/* 6 KPI Cards */}
      <section aria-label="Key billing metrics">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.label} className="gap-3 border-border bg-card py-5">
                <CardContent className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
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
                    <p className="text-xs text-muted-foreground">{card.helper}</p>
                  </div>
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-lg",
                      card.iconClass,
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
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
                className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition-all hover:border-primary/40 hover:shadow-sm"
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-lg",
                    action.accentClass,
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                    {action.title}
                    <ArrowRight
                      className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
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
          icon={<ReceiptIndianRupee className="size-6" aria-hidden="true" />}
          title="Create your first invoice"
          description="Your workspace is ready. Create a GST-ready INR invoice in under 60 seconds, download a crisp PDF, and share a payment link directly on WhatsApp."
          action={
            <Link
              href="/invoices/new"
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "px-5 shadow-xs",
              )}
            >
              <Plus className="size-4" aria-hidden="true" />
              Create Your First Invoice
            </Link>
          }
          secondaryAction={
            <Link
              href="/customers"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "bg-card px-4",
              )}
            >
              <UserPlus className="size-4" aria-hidden="true" />
              Add a Customer
            </Link>
          }
          className="border-border bg-card shadow-sm"
        />
      ) : (
        <>
          {/* Revenue vs Collection Chart */}
          <Card className="border-border bg-card">
            <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Revenue vs. Collection
                </CardTitle>
                <CardDescription>
                  Monthly finalized invoiced revenue compared with valid
                  payments over the last 6 months.
                </CardDescription>
              </div>
              <Link
                href="/reports"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
              >
                Full reports
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>
            <CardContent>
              <RevenueChart data={data.monthlySeries} />
            </CardContent>
          </Card>

          {/* Upcoming & Overdue Lists */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="border-border bg-card">
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarClock
                      className="size-4 text-amber-600"
                      aria-hidden="true"
                    />
                    Upcoming Payments
                  </CardTitle>
                  <CardDescription>
                    Unpaid or partially paid invoices due within the next 7
                    days.
                  </CardDescription>
                </div>
                {data.upcomingPayments.length > 0 ? (
                  <Badge variant="warning">
                    {data.upcomingPayments.length}
                  </Badge>
                ) : null}
              </CardHeader>
              <CardContent>
                {data.upcomingPayments.length === 0 ? (
                  <EmptyState
                    compact
                    icon={
                      <CheckCircle2
                        className="size-5 text-emerald-600"
                        aria-hidden="true"
                      />
                    }
                    title="No payments due in the next 7 days"
                    description="Upcoming finalized invoices due soon will appear here so you can follow up ahead of time."
                  />
                ) : (
                  <DueInvoiceList
                    invoices={data.upcomingPayments}
                    amountLabel="Outstanding"
                    amountClassName="text-foreground"
                  />
                )}
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <AlertTriangle
                      className="size-4 text-rose-600"
                      aria-hidden="true"
                    />
                    Overdue Invoices
                  </CardTitle>
                  <CardDescription>
                    Finalized invoices past their due date with unpaid balance.
                  </CardDescription>
                </div>
                {data.overdueInvoices.length > 0 ? (
                  <Badge variant="destructive">
                    {data.overdueInvoices.length}
                  </Badge>
                ) : null}
              </CardHeader>
              <CardContent>
                {data.overdueInvoices.length === 0 ? (
                  <EmptyState
                    compact
                    icon={
                      <CheckCircle2
                        className="size-5 text-emerald-600"
                        aria-hidden="true"
                      />
                    }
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
          <Card className="border-border bg-card">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Recent Invoices</CardTitle>
                <CardDescription>
                  Your 5 most recent invoices across drafts and finalized bills.
                </CardDescription>
              </div>
              <Link
                href="/invoices"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
              >
                View all
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-muted-foreground uppercase">
                      <th scope="col" className="pb-3 pr-4">
                        Invoice
                      </th>
                      <th scope="col" className="pb-3 pr-4">
                        Customer
                      </th>
                      <th scope="col" className="pb-3 pr-4">
                        Date
                      </th>
                      <th scope="col" className="pb-3 pr-4">
                        Status
                      </th>
                      <th scope="col" className="pb-3 text-right">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.recentInvoices.map((invoice) => (
                      <tr
                        key={invoice.id}
                        className="transition-colors hover:bg-muted/45"
                      >
                        <td className="py-3 pr-4 font-mono font-medium text-foreground">
                          <Link
                            href={getInvoiceHref(invoice)}
                            className="hover:text-primary hover:underline"
                          >
                            {invoice.invoice_number ?? "DRAFT"}
                          </Link>
                        </td>
                        <td className="py-3 pr-4 text-foreground/90">
                          {invoice.customer_name}
                        </td>
                        <td className="py-3 pr-4 text-muted-foreground">
                          {formatDisplayDate(invoice.invoice_date)}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge status={invoice.effective_status} />
                        </td>
                        <td className="py-3 text-right font-mono font-semibold text-foreground tabular-nums">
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
