"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  IndianRupee,
  RotateCcw,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import {
  ReversePaymentDialog,
  type ReversePaymentTarget,
} from "@/components/payments/reverse-payment-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { Select } from "@/components/ui/select";
import { formatINR } from "@/lib/format";
import {
  computePaymentSummary,
  filterPayments,
  type PayableInvoiceOption,
  type PaymentLedgerItem,
} from "@/lib/payments/ledger";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
} from "@/lib/schemas/payment";
import { cn } from "@/lib/utils";
import type { PaymentMethod, PaymentStatus } from "@/types/database";

type StatusTab = "all" | PaymentStatus;

export interface PaymentsLedgerClientProps {
  payments: PaymentLedgerItem[];
  payableInvoices: PayableInvoiceOption[];
}

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  return DISPLAY_DATE_FORMATTER.format(new Date(Date.UTC(year, month - 1, day)));
}

const METHOD_BADGE_CLASSES: Record<PaymentMethod, string> = {
  upi: "border-primary/25 bg-primary/10 text-primary",
  bank_transfer: "border-blue-200 bg-blue-50 text-blue-700",
  cash: "border-emerald-200 bg-emerald-50 text-emerald-700",
  cheque: "border-amber-200 bg-amber-50 text-amber-800",
  card: "border-purple-200 bg-purple-50 text-purple-700",
  other: "border-border bg-muted text-muted-foreground",
};

export function PaymentsLedgerClient({
  payments,
  payableInvoices,
}: PaymentsLedgerClientProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = React.useState<StatusTab>("all");
  const [methodFilter, setMethodFilter] = React.useState<"all" | PaymentMethod>(
    "all",
  );
  const [searchQuery, setSearchQuery] = React.useState("");
  const [reverseTarget, setReverseTarget] =
    React.useState<ReversePaymentTarget | null>(null);

  const summary = React.useMemo(
    () => computePaymentSummary(payments),
    [payments],
  );

  const filteredPayments = React.useMemo(
    () =>
      filterPayments(payments, {
        status: statusFilter,
        method: methodFilter,
        search: searchQuery,
      }),
    [payments, statusFilter, methodFilter, searchQuery],
  );

  const hasPayableInvoices = payableInvoices.length > 0;
  const hasActiveFilters =
    statusFilter !== "all" ||
    methodFilter !== "all" ||
    searchQuery.trim() !== "";

  function clearFilters() {
    setStatusFilter("all");
    setMethodFilter("all");
    setSearchQuery("");
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Payments
          </h1>
          <p className="text-sm text-muted-foreground">
            Track collected invoice payments, transaction references, and reversal
            audit records.
          </p>
        </div>

        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <RecordPaymentDialog
            payableInvoices={payableInvoices}
            triggerLabel="Record Payment"
            triggerVariant={hasPayableInvoices ? "default" : "outline"}
            triggerTitle={
              hasPayableInvoices ? undefined : "All finalized invoices are paid"
            }
            triggerClassName={cn(
              "h-10 sm:h-9",
              !hasPayableInvoices && "opacity-50",
            )}
            onSuccess={() => router.refresh()}
          />
          {!hasPayableInvoices ? (
            <p className="text-xs text-muted-foreground">
              All finalized invoices are paid
            </p>
          ) : null}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="py-0">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Total Collected
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                {formatINR(summary.totalCollectedPaise)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Excludes reversed entries
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Valid Transactions
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                {summary.validCount}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Active payment receipts
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <CheckCircle2 className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Reversed Transactions
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                {summary.reversedCount}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {summary.reversedCount > 0
                  ? `${formatINR(summary.totalReversedPaise)} reversed`
                  : "No reversals logged"}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <RotateCcw className="size-5" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Empty state if no payments recorded yet */}
      {payments.length === 0 ? (
        <EmptyState
          icon={<IndianRupee className="size-6" />}
          title="No payments recorded yet"
          description={
            payableInvoices.length > 0
              ? "Record full or partial collections against your finalized invoices to keep receivables accurate."
              : "Finalize an invoice first, then record UPI, bank transfer, cash, or cheque payments here."
          }
          action={
            payableInvoices.length > 0 ? (
              <RecordPaymentDialog
                payableInvoices={payableInvoices}
                triggerLabel="Record First Payment"
                triggerVariant="default"
                onSuccess={() => router.refresh()}
              />
            ) : (
              <Link href="/invoices" className={buttonVariants()}>
                Go to Invoices
              </Link>
            )
          }
          className="bg-card shadow-xs"
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-border bg-muted/35 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:px-6">
            <div
              role="tablist"
              aria-label="Payment status filter"
              className="inline-flex w-fit rounded-lg border border-border bg-card p-1"
            >
              {(
                [
                  { id: "all", label: "All", count: payments.length },
                  { id: "valid", label: "Valid", count: summary.validCount },
                  {
                    id: "reversed",
                    label: "Reversed",
                    count: summary.reversedCount,
                  },
                ] as const
              ).map((tab) => {
                const selected = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setStatusFilter(tab.id)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      selected
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[11px] tabular-nums",
                        selected
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select
                aria-label="Filter by payment method"
                value={methodFilter}
                onChange={(event) =>
                  setMethodFilter(event.target.value as "all" | PaymentMethod)
                }
                wrapperClassName="w-full sm:w-44"
                className="h-10 bg-card text-xs font-medium sm:h-9"
              >
                <option value="all">All Methods</option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </Select>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search invoice #, customer, ref..."
                  aria-label="Search payments"
                  className="h-10 bg-card pr-8 pl-9 sm:h-9"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {filteredPayments.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-foreground">
                No matching payments found
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try adjusting your status tab, payment method filter, or search
                query.
              </p>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                  className="mt-4"
                >
                  Clear Filters
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              {/* Mobile card layout */}
              <div className="divide-y divide-border md:hidden">
                {filteredPayments.map((payment) => {
                  const isReversed = payment.status === "reversed";
                  const customerDisplay =
                    payment.customer_business_name ||
                    payment.customer_name ||
                    "Customer";

                  return (
                    <div
                      key={payment.id}
                      className={cn(
                        "space-y-3 p-4",
                        isReversed && "bg-muted/30",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            href={`/invoices/${payment.invoice_id}`}
                            className="font-mono text-sm font-semibold text-primary hover:underline"
                          >
                            {payment.invoice_number ?? "View Invoice"}
                          </Link>
                          <div className="mt-0.5 truncate text-sm font-medium text-foreground">
                            {payment.customer_id ? (
                              <Link
                                href={`/customers/${payment.customer_id}`}
                                className="hover:text-primary"
                              >
                                {customerDisplay}
                              </Link>
                            ) : (
                              customerDisplay
                            )}
                          </div>
                          {payment.customer_business_name &&
                          payment.customer_name ? (
                            <p className="truncate text-xs text-muted-foreground">
                              {payment.customer_name}
                            </p>
                          ) : null}
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className={cn(
                              "font-mono text-sm font-semibold tabular-nums",
                              isReversed
                                ? "text-muted-foreground line-through"
                                : "text-emerald-700",
                            )}
                          >
                            {formatINR(payment.amount_paise)}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatDateLabel(payment.payment_date)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={METHOD_BADGE_CLASSES[payment.payment_method]}
                          >
                            {PAYMENT_METHOD_LABELS[payment.payment_method]}
                          </Badge>
                          <Badge variant={isReversed ? "destructive" : "success"}>
                            {isReversed ? "Reversed" : "Valid"}
                          </Badge>
                        </div>

                        {!isReversed ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              setReverseTarget({
                                id: payment.id,
                                amount_paise: payment.amount_paise,
                                payment_method: payment.payment_method,
                                payment_date: payment.payment_date,
                                invoice_number: payment.invoice_number,
                                transaction_reference:
                                  payment.transaction_reference,
                              })
                            }
                            className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <RotateCcw className="size-3" />
                            Reverse
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Voided
                          </span>
                        )}
                      </div>

                      {payment.transaction_reference ||
                      payment.notes ||
                      (isReversed && payment.reversal_reason) ? (
                        <div className="space-y-0.5 text-xs text-muted-foreground">
                          {payment.transaction_reference ? (
                            <p className="truncate">
                              Ref:{" "}
                              <span className="font-mono text-foreground">
                                {payment.transaction_reference}
                              </span>
                            </p>
                          ) : null}
                          {payment.notes ? (
                            <p className="truncate">{payment.notes}</p>
                          ) : null}
                          {isReversed && payment.reversal_reason ? (
                            <p className="truncate text-destructive">
                              Reason: {payment.reversal_reason}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Desktop table layout */}
              <div className="hidden md:block">
                <DataTable>
                  <DataTableHeader>
                    <DataTableRow className="hover:bg-transparent">
                      <DataTableHead>Date</DataTableHead>
                      <DataTableHead>Invoice #</DataTableHead>
                      <DataTableHead>Customer</DataTableHead>
                      <DataTableHead>Method</DataTableHead>
                      <DataTableHead>Reference</DataTableHead>
                      <DataTableHead className="text-right">Amount</DataTableHead>
                      <DataTableHead>Status</DataTableHead>
                      <DataTableHead className="text-right">Action</DataTableHead>
                    </DataTableRow>
                  </DataTableHeader>
                  <DataTableBody>
                    {filteredPayments.map((payment) => {
                      const isReversed = payment.status === "reversed";
                      const customerDisplay =
                        payment.customer_business_name ||
                        payment.customer_name ||
                        "Customer";

                      return (
                        <DataTableRow
                          key={payment.id}
                          className={cn(isReversed && "bg-muted/30")}
                        >
                          <DataTableCell className="text-muted-foreground whitespace-nowrap">
                            {formatDateLabel(payment.payment_date)}
                          </DataTableCell>

                          <DataTableCell className="whitespace-nowrap">
                            <Link
                              href={`/invoices/${payment.invoice_id}`}
                              className="font-mono text-sm font-semibold text-primary hover:underline"
                            >
                              {payment.invoice_number ?? "View Invoice"}
                            </Link>
                          </DataTableCell>

                          <DataTableCell>
                            {payment.customer_id ? (
                              <Link
                                href={`/customers/${payment.customer_id}`}
                                className="font-medium text-foreground hover:text-primary"
                              >
                                {customerDisplay}
                              </Link>
                            ) : (
                              <span className="font-medium text-foreground">
                                {customerDisplay}
                              </span>
                            )}
                            {payment.customer_business_name &&
                            payment.customer_name ? (
                              <p className="text-xs text-muted-foreground">
                                {payment.customer_name}
                              </p>
                            ) : null}
                          </DataTableCell>

                          <DataTableCell className="whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className={METHOD_BADGE_CLASSES[payment.payment_method]}
                            >
                              {PAYMENT_METHOD_LABELS[payment.payment_method]}
                            </Badge>
                          </DataTableCell>

                          <DataTableCell className="max-w-48">
                            <p className="truncate text-foreground">
                              {payment.transaction_reference ?? "—"}
                            </p>
                            {payment.notes ? (
                              <p
                                title={payment.notes}
                                className="truncate text-xs text-muted-foreground"
                              >
                                {payment.notes}
                              </p>
                            ) : null}
                          </DataTableCell>

                          <DataTableCell
                            className={cn(
                              "text-right font-mono whitespace-nowrap tabular-nums",
                              isReversed
                                ? "font-medium text-muted-foreground line-through"
                                : "font-semibold text-emerald-700",
                            )}
                          >
                            {formatINR(payment.amount_paise)}
                          </DataTableCell>

                          <DataTableCell className="max-w-52">
                            {isReversed ? (
                              <div title={payment.reversal_reason ?? undefined}>
                                <Badge variant="destructive">
                                  <span
                                    aria-hidden="true"
                                    className="size-1.5 rounded-full bg-current"
                                  />
                                  Reversed
                                </Badge>
                                {payment.reversal_reason ? (
                                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                                    {payment.reversal_reason}
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <Badge variant="success">
                                <span
                                  aria-hidden="true"
                                  className="size-1.5 rounded-full bg-current"
                                />
                                Valid
                              </Badge>
                            )}
                          </DataTableCell>

                          <DataTableCell className="text-right whitespace-nowrap">
                            {!isReversed ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() =>
                                  setReverseTarget({
                                    id: payment.id,
                                    amount_paise: payment.amount_paise,
                                    payment_method: payment.payment_method,
                                    payment_date: payment.payment_date,
                                    invoice_number: payment.invoice_number,
                                    transaction_reference:
                                      payment.transaction_reference,
                                  })
                                }
                                className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              >
                                <RotateCcw className="size-3" />
                                Reverse
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Voided
                              </span>
                            )}
                          </DataTableCell>
                        </DataTableRow>
                      );
                    })}
                  </DataTableBody>
                </DataTable>
              </div>
            </>
          )}
        </Card>
      )}

      <ReversePaymentDialog
        payment={reverseTarget}
        onClose={() => setReverseTarget(null)}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
