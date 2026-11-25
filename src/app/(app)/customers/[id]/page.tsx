import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Clock,
  FilePlus2,
  FileText,
  Mail,
  MapPin,
  Phone,
  ReceiptIndianRupee,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { z } from "zod";
import { CustomerDetailActions } from "@/components/customers/customer-detail-actions";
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
  getCustomerDetail,
  type CustomerLedgerInvoice,
} from "@/lib/queries/customers";
import { cn } from "@/lib/utils";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Customer Ledger | HisaabPro",
  description: "Customer details, receivables summary, and invoice history.",
};

const uuidSchema = z.string().uuid();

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

function getInvoiceHref(invoice: CustomerLedgerInvoice): string {
  return invoice.effective_status === "draft"
    ? `/invoices/${invoice.id}/edit`
    : `/invoices/${invoice.id}`;
}

function CustomerDetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-32 animate-pulse rounded bg-slate-200/70" />
      <div className="h-12 w-72 animate-pulse rounded-md bg-slate-200/80" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-xl border border-slate-200/80 bg-white"
          />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-slate-200/80 bg-white" />
    </div>
  );
}

async function CustomerDetailContent({ id }: { id: string }) {
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const business = await requireBusiness();
  const detail = await getCustomerDetail(business.id, id);

  if (!detail) {
    notFound();
  }

  const { customer, metrics, invoices } = detail;
  const isArchived = Boolean(customer.archived_at);

  const summaryCards = [
    {
      label: "Total Invoiced",
      value: formatINR(metrics.totalInvoicedPaise),
      helper: "Finalized non-cancelled bills",
      icon: TrendingUp,
      iconClass: "bg-indigo-50 text-indigo-600",
      valueClass: "text-slate-950",
    },
    {
      label: "Total Paid",
      value: formatINR(metrics.totalPaidPaise),
      helper: "Recorded valid payments",
      icon: Wallet,
      iconClass: "bg-emerald-50 text-emerald-600",
      valueClass: "text-emerald-700",
    },
    {
      label: "Outstanding Balance",
      value: formatINR(metrics.outstandingPaise),
      helper: "Remaining balance due",
      icon: Clock,
      iconClass:
        metrics.outstandingPaise > 0
          ? "bg-amber-50 text-amber-600"
          : "bg-slate-100 text-slate-500",
      valueClass:
        metrics.outstandingPaise > 0 ? "text-amber-700" : "text-slate-950",
    },
    {
      label: "Total Invoices",
      value: String(metrics.invoiceCount),
      helper: "All drafts & finalized invoices",
      icon: FileText,
      iconClass: "bg-blue-50 text-blue-600",
      valueClass: "text-slate-950",
    },
  ] as const;

  return (
    <div className="space-y-6">
      {/* Back navigation */}
      <div>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="size-3.5" />
          Back to Customers
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
              {customer.name}
            </h1>
            {isArchived ? (
              <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600">
                Archived
              </span>
            ) : null}
          </div>
          {customer.business_name ? (
            <p className="flex items-center gap-1.5 text-sm text-slate-600">
              <Building2 className="size-4 text-slate-400" />
              {customer.business_name}
            </p>
          ) : null}
        </div>

        <CustomerDetailActions customer={customer} />
      </div>

      {/* Summary Metric Cards */}
      <section aria-label="Customer ledger metrics">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.label} className="gap-3 py-5">
                <CardContent className="flex items-start justify-between gap-3">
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

      {/* Customer Details Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Customer Profile</CardTitle>
          <CardDescription>
            Contact information, GST registration, and billing address used for new invoices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Phone className="size-3.5" />
                Phone / WhatsApp
              </dt>
              <dd className="font-mono text-slate-900">{customer.phone || "—"}</dd>
            </div>

            <div className="space-y-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Mail className="size-3.5" />
                Email
              </dt>
              <dd className="truncate text-slate-900">{customer.email || "—"}</dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs font-medium text-slate-500">GSTIN</dt>
              <dd className="font-mono text-slate-900">
                {customer.gstin || "Unregistered"}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <MapPin className="size-3.5" />
                State & PIN Code
              </dt>
              <dd className="text-slate-900">
                {[customer.state, customer.pincode].filter(Boolean).join(" — ") || "—"}
              </dd>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <dt className="text-xs font-medium text-slate-500">Billing Address</dt>
              <dd className="whitespace-pre-line text-slate-900">
                {customer.billing_address || "—"}
              </dd>
            </div>

            {customer.notes ? (
              <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                <dt className="text-xs font-medium text-slate-500">Internal Notes</dt>
                <dd className="rounded-lg bg-slate-50 px-3 py-2 whitespace-pre-line text-slate-700">
                  {customer.notes}
                </dd>
              </div>
            ) : null}
          </dl>
        </CardContent>
      </Card>

      {/* Invoice History Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Invoice History</CardTitle>
            <CardDescription>
              Chronological ledger of all drafts and finalized invoices for this customer.
            </CardDescription>
          </div>
          {!isArchived && invoices.length > 0 ? (
            <Link
              href={`/invoices/new?customerId=${customer.id}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
              )}
            >
              <FilePlus2 className="size-3.5" />
              New Invoice
            </Link>
          ) : null}
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <EmptyState
              compact
              icon={<ReceiptIndianRupee className="size-5" />}
              title="No invoices yet"
              description="Invoices created for this customer will appear here with payment status and remaining balances."
              action={
                !isArchived ? (
                  <Link
                    href={`/invoices/new?customerId=${customer.id}`}
                    className={cn(
                      buttonVariants({ size: "sm" }),
                      "bg-indigo-600 text-white hover:bg-indigo-700",
                    )}
                  >
                    <FilePlus2 className="size-3.5" />
                    Create Invoice
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase">
                    <th className="pb-3 pr-4">Invoice</th>
                    <th className="pb-3 pr-4">Invoice Date</th>
                    <th className="pb-3 pr-4">Due Date</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4 text-right">Total</th>
                    <th className="pb-3 pr-4 text-right">Paid</th>
                    <th className="pb-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((invoice) => (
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
                        {invoice.reference_number ? (
                          <p className="font-sans text-[11px] font-normal text-slate-500">
                            Ref: {invoice.reference_number}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {formatDisplayDate(invoice.invoice_date)}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {formatDisplayDate(invoice.due_date)}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={invoice.effective_status} />
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                        {formatINR(invoice.total_paise)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-emerald-700 tabular-nums">
                        {formatINR(invoice.amount_paid_paise)}
                      </td>
                      <td
                        className={cn(
                          "py-3 text-right font-mono font-semibold tabular-nums",
                          invoice.outstanding_paise > 0 &&
                            invoice.effective_status !== "cancelled" &&
                            invoice.effective_status !== "draft"
                            ? "text-amber-700"
                            : "text-slate-900",
                        )}
                      >
                        {formatINR(invoice.outstanding_paise)}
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
  );
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<CustomerDetailSkeleton />}>
      <CustomerDetailContent id={id} />
    </Suspense>
  );
}
