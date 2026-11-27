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
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR, normalizeDisplayAddress } from "@/lib/format";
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
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-12 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton
            key={index}
            className="h-28 rounded-xl border border-border bg-card"
          />
        ))}
      </div>
      <Skeleton className="h-64 rounded-xl border border-border bg-card" />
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
      iconClass: "bg-primary/10 text-primary",
      valueClass: "text-foreground",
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
          : "bg-muted text-muted-foreground",
      valueClass:
        metrics.outstandingPaise > 0 ? "text-amber-700" : "text-foreground",
    },
    {
      label: "Total Invoices",
      value: String(metrics.invoiceCount),
      helper: "All drafts & finalized invoices",
      icon: FileText,
      iconClass: "bg-blue-50 text-blue-600",
      valueClass: "text-foreground",
    },
  ] as const;

  return (
    <div className="space-y-6">
      {/* Back navigation */}
      <div>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back to Customers
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {customer.name}
            </h1>
            {isArchived ? <Badge variant="secondary">Archived</Badge> : null}
          </div>
          {customer.business_name ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Building2 className="size-4" aria-hidden="true" />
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
              <Card key={card.label} className="gap-3 border-border bg-card py-5">
                <CardContent className="flex items-start justify-between gap-3">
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

      {/* Customer Details Card */}
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base">Customer Profile</CardTitle>
          <CardDescription>
            Contact information, GST registration, and billing address used for
            new invoices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Phone className="size-3.5" aria-hidden="true" />
                Phone / WhatsApp
              </dt>
              <dd className="font-mono text-foreground">
                {customer.phone || "—"}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Mail className="size-3.5" aria-hidden="true" />
                Email
              </dt>
              <dd className="truncate text-foreground">
                {customer.email || "—"}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">GSTIN</dt>
              <dd className="font-mono text-foreground">
                {customer.gstin || "Unregistered"}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <MapPin className="size-3.5" aria-hidden="true" />
                State &amp; PIN Code
              </dt>
              <dd className="text-foreground">
                {[customer.state, customer.pincode]
                  .filter(Boolean)
                  .join(" — ") || "—"}
              </dd>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">
                Billing Address
              </dt>
              <dd className="whitespace-pre-line text-foreground">
                {normalizeDisplayAddress(customer.billing_address) || "—"}
              </dd>
            </div>

            {customer.notes ? (
              <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  Internal Notes
                </dt>
                <dd className="rounded-lg border border-border/70 bg-muted/35 px-3 py-2 whitespace-pre-line text-foreground/90">
                  {customer.notes}
                </dd>
              </div>
            ) : null}
          </dl>
        </CardContent>
      </Card>

      {/* Invoice History Table */}
      <Card className="border-border bg-card">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Invoice History</CardTitle>
            <CardDescription>
              Chronological ledger of all drafts and finalized invoices for this
              customer.
            </CardDescription>
          </div>
          {!isArchived && invoices.length > 0 ? (
            <Link
              href={`/invoices/new?customerId=${customer.id}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-10 cursor-pointer bg-card px-3 sm:h-9",
              )}
            >
              <FilePlus2 className="size-3.5" aria-hidden="true" />
              New Invoice
            </Link>
          ) : null}
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <EmptyState
              compact
              icon={<ReceiptIndianRupee className="size-5" aria-hidden="true" />}
              title="No invoices yet"
              description="Invoices created for this customer will appear here with payment status and remaining balances."
              action={
                !isArchived ? (
                  <Link
                    href={`/invoices/new?customerId=${customer.id}`}
                    className={cn(
                      buttonVariants({ variant: "default", size: "sm" }),
                      "cursor-pointer shadow-xs",
                    )}
                  >
                    <FilePlus2 className="size-3.5" aria-hidden="true" />
                    Create Invoice
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <DataTable containerClassName="shadow-none" className="min-w-[680px]">
              <DataTableHeader>
                <DataTableRow className="hover:bg-transparent">
                  <DataTableHead className="uppercase">Invoice</DataTableHead>
                  <DataTableHead className="uppercase">Invoice Date</DataTableHead>
                  <DataTableHead className="uppercase">Due Date</DataTableHead>
                  <DataTableHead className="uppercase">Status</DataTableHead>
                  <DataTableHead className="text-right uppercase">Total</DataTableHead>
                  <DataTableHead className="text-right uppercase">Paid</DataTableHead>
                  <DataTableHead className="text-right uppercase">Balance</DataTableHead>
                </DataTableRow>
              </DataTableHeader>
              <DataTableBody>
                {invoices.map((invoice) => (
                  <DataTableRow key={invoice.id}>
                    <DataTableCell className="font-mono font-medium text-foreground">
                      <Link
                        href={getInvoiceHref(invoice)}
                        className="text-primary hover:underline"
                      >
                        {invoice.invoice_number ?? "DRAFT"}
                      </Link>
                      {invoice.reference_number ? (
                        <p className="font-sans text-[11px] font-normal text-muted-foreground">
                          Ref: {invoice.reference_number}
                        </p>
                      ) : null}
                    </DataTableCell>
                    <DataTableCell className="text-muted-foreground">
                      {formatDisplayDate(invoice.invoice_date)}
                    </DataTableCell>
                    <DataTableCell className="text-muted-foreground">
                      {formatDisplayDate(invoice.due_date)}
                    </DataTableCell>
                    <DataTableCell>
                      <StatusBadge status={invoice.effective_status} />
                    </DataTableCell>
                    <DataTableCell className="text-right font-mono font-medium text-foreground tabular-nums">
                      {formatINR(invoice.total_paise)}
                    </DataTableCell>
                    <DataTableCell className="text-right font-mono text-emerald-700 tabular-nums">
                      {formatINR(invoice.amount_paid_paise)}
                    </DataTableCell>
                    <DataTableCell
                      className={cn(
                        "text-right font-mono font-semibold tabular-nums",
                        invoice.outstanding_paise > 0 &&
                          invoice.effective_status !== "cancelled" &&
                          invoice.effective_status !== "draft"
                          ? "text-amber-700"
                          : "text-foreground",
                      )}
                    >
                      {formatINR(invoice.outstanding_paise)}
                    </DataTableCell>
                  </DataTableRow>
                ))}
              </DataTableBody>
            </DataTable>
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
