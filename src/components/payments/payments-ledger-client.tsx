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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { formatINR } from "@/lib/format";
import {
  computePaymentSummary,
  filterPayments,
  type PayableInvoiceOption,
  type PaymentLedgerItem,
} from "@/lib/queries/payments";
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
  upi: "border-indigo-200 bg-indigo-50 text-indigo-700",
  bank_transfer: "border-blue-200 bg-blue-50 text-blue-700",
  cash: "border-emerald-200 bg-emerald-50 text-emerald-700",
  cheque: "border-amber-200 bg-amber-50 text-amber-800",
  card: "border-purple-200 bg-purple-50 text-purple-700",
  other: "border-slate-200 bg-slate-100 text-slate-700",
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Payments
          </h1>
          <p className="text-sm text-slate-500">
            Track collected invoice payments, transaction references, and reversal
            audit records.
          </p>
        </div>

        <RecordPaymentDialog
          payableInvoices={payableInvoices}
          triggerLabel="Record Payment"
          triggerVariant="default"
          onSuccess={() => router.refresh()}
        />
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border-slate-200/80 py-0">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Total Collected
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                {formatINR(summary.totalCollectedPaise)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Excludes reversed entries
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200/80 py-0">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Valid Transactions
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                {summary.validCount}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Active payment receipts
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <CheckCircle2 className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200/80 py-0">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Reversed Transactions
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                {summary.reversedCount}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {summary.reversedCount > 0
                  ? `${formatINR(summary.totalReversedPaise)} reversed`
                  : "No reversals logged"}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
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
              <Link
                href="/invoices"
                className="inline-flex h-9 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
              >
                Go to Invoices
              </Link>
            )
          }
          className="bg-white shadow-xs"
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/50 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:px-6">
            <div
              role="tablist"
              aria-label="Payment status filter"
              className="inline-flex w-fit rounded-lg border border-slate-200/80 bg-white p-1"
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
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      selected
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[11px] tabular-nums",
                        selected
                          ? "bg-indigo-100 text-indigo-700"
                          : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                aria-label="Filter by payment method"
                value={methodFilter}
                onChange={(event) =>
                  setMethodFilter(event.target.value as "all" | PaymentMethod)
                }
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-xs outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15"
              >
                <option value="all">All Methods</option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search invoice #, customer, ref..."
                  className="bg-white pr-8 pl-9"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {filteredPayments.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                No matching payments found
              </p>
              <p className="mt-1 text-xs text-slate-500">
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
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((payment) => {
                    const isReversed = payment.status === "reversed";
                    const customerDisplay =
                      payment.customer_business_name ||
                      payment.customer_name ||
                      "Customer";

                    return (
                      <tr
                        key={payment.id}
                        className={cn(
                          "transition-colors hover:bg-slate-50/80",
                          isReversed && "bg-slate-50/40",
                        )}
                      >
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {formatDateLabel(payment.payment_date)}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <Link
                            href={`/invoices/${payment.invoice_id}`}
                            className="font-mono text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                          >
                            {payment.invoice_number ?? "View Invoice"}
                          </Link>
                        </td>

                        <td className="px-4 py-3">
                          {payment.customer_id ? (
                            <Link
                              href={`/customers/${payment.customer_id}`}
                              className="font-medium text-slate-900 hover:text-indigo-600"
                            >
                              {customerDisplay}
                            </Link>
                          ) : (
                            <span className="font-medium text-slate-900">
                              {customerDisplay}
                            </span>
                          )}
                          {payment.customer_business_name &&
                          payment.customer_name ? (
                            <p className="text-xs text-slate-500">
                              {payment.customer_name}
                            </p>
                          ) : null}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                              METHOD_BADGE_CLASSES[payment.payment_method],
                            )}
                          >
                            {PAYMENT_METHOD_LABELS[payment.payment_method]}
                          </span>
                        </td>

                        <td className="max-w-48 px-4 py-3">
                          <p className="truncate text-slate-700">
                            {payment.transaction_reference ?? "—"}
                          </p>
                          {payment.notes ? (
                            <p
                              title={payment.notes}
                              className="truncate text-xs text-slate-400"
                            >
                              {payment.notes}
                            </p>
                          ) : null}
                        </td>

                        <td
                          className={cn(
                            "px-4 py-3 text-right whitespace-nowrap tabular-nums",
                            isReversed
                              ? "font-medium text-slate-400 line-through"
                              : "font-semibold text-emerald-700",
                          )}
                        >
                          {formatINR(payment.amount_paise)}
                        </td>

                        <td className="max-w-52 px-4 py-3">
                          {isReversed ? (
                            <div title={payment.reversal_reason ?? undefined}>
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                                <span
                                  aria-hidden="true"
                                  className="size-1.5 rounded-full bg-rose-500"
                                />
                                Reversed
                              </span>
                              {payment.reversal_reason ? (
                                <p className="mt-1 truncate text-[11px] text-slate-500">
                                  {payment.reversal_reason}
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                              <span
                                aria-hidden="true"
                                className="size-1.5 rounded-full bg-emerald-500"
                              />
                              Valid
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {!isReversed ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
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
                              className="h-7 border-rose-200 px-2.5 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <RotateCcw className="mr-1 size-3" />
                              Reverse
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Voided
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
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
