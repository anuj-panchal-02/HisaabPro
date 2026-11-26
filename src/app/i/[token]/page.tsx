import { Suspense } from "react";
import type { Metadata } from "next";
import {
  Ban,
  CheckCircle2,
  Clock,
  FileX2,
  IndianRupee,
  ReceiptIndianRupee,
} from "lucide-react";
import { InvoicePreview } from "@/components/invoices/invoice-preview";
import { PrintInvoiceButton } from "@/components/invoices/print-invoice-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import { getPublicInvoiceByToken } from "@/lib/queries/public-invoice";

export const metadata: Metadata = {
  title: "Shared Invoice | HisaabPro",
  description: "Read-only shared GST invoice view.",
  robots: {
    index: false,
    follow: false,
  },
};

function formatDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate || "—";
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function PublicInvoiceSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-9 w-36 animate-pulse rounded-lg bg-slate-200" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-[560px] animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-8" />
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-4" />
        </div>
      </div>
    </div>
  );
}

function UnavailableInvoiceState() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-6 flex items-center gap-2 text-slate-800">
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-indigo-950 text-white">
          <ReceiptIndianRupee className="size-5" />
        </span>
        <span className="text-lg font-bold tracking-tight">HisaabPro</span>
      </div>

      <Card className="w-full max-w-md border-slate-200/90 shadow-sm">
        <CardContent className="flex flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <FileX2 className="size-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">
            Invoice link invalid or unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            This shared invoice link may have expired, been revoked by the
            sender, or the invoice has not been finalized yet.
          </p>
          <p className="mt-4 text-xs text-slate-400">
            Please contact the sender if you need an updated link.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

async function PublicInvoiceContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invoice = await getPublicInvoiceByToken(token);

  if (!invoice) {
    return <UnavailableInvoiceState />;
  }

  const isCancelled = invoice.effective_status === "cancelled";
  const isPaid = invoice.effective_status === "paid";
  const isOverdue = invoice.effective_status === "overdue";

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 print:max-w-none print:p-0">
        {/* Top Bar */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <div className="flex items-center gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-950 text-white">
              <ReceiptIndianRupee className="size-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  {invoice.business_snapshot.business_name}
                </h1>
                <StatusBadge status={invoice.effective_status} />
              </div>
              <p className="text-xs text-slate-500">
                Invoice{" "}
                <span className="font-mono font-medium text-slate-700">
                  {invoice.invoice_number}
                </span>{" "}
                • Issued {formatDateLabel(invoice.invoice_date)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PrintInvoiceButton />
          </div>
        </header>

        {/* Cancelled Banner */}
        {isCancelled ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-rose-900"
          >
            <Ban className="mt-0.5 size-5 shrink-0 text-rose-600" />
            <div className="text-sm">
              <p className="font-semibold">This invoice has been cancelled</p>
              <p className="mt-0.5 text-xs text-rose-700">
                This document is void and kept for reference only. No payment is
                due against this invoice.
              </p>
            </div>
          </div>
        ) : null}

        {/* Main Content: Invoice Document + Payment Summary */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8">
            <InvoicePreview
              business={invoice.business_snapshot}
              customer={invoice.customer_snapshot}
              invoiceNumber={invoice.invoice_number}
              invoiceDate={invoice.invoice_date}
              dueDate={invoice.due_date}
              status={invoice.effective_status}
              taxType={invoice.tax_type}
              items={invoice.items}
              subtotalPaise={invoice.subtotal_paise}
              taxPaise={invoice.tax_paise}
              cgstPaise={invoice.cgst_paise}
              sgstPaise={invoice.sgst_paise}
              igstPaise={invoice.igst_paise}
              discountPaise={invoice.discount_paise}
              additionalChargesPaise={invoice.additional_charges_paise}
              totalPaise={invoice.total_paise}
              amountPaidPaise={invoice.amount_paid_paise}
              outstandingPaise={invoice.outstanding_paise}
              notes={invoice.notes}
              terms={invoice.terms}
              paymentInformation={
                invoice.business_snapshot.payment_information ?? null
              }
            />
          </div>

          <aside className="space-y-4 lg:col-span-4 print:hidden">
            <Card className="border-slate-200/90 shadow-xs">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <IndianRupee className="size-4 text-indigo-600" />
                    Payment Summary
                  </CardTitle>
                  <StatusBadge status={invoice.effective_status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Invoice Total</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatINR(invoice.total_paise)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Amount Paid</span>
                  <span className="font-semibold tabular-nums">
                    {formatINR(invoice.amount_paid_paise)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                  <span>Balance Due</span>
                  <span className="tabular-nums">
                    {isCancelled ? "—" : formatINR(invoice.outstanding_paise)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Due Date</span>
                  <span className="font-medium text-slate-700">
                    {formatDateLabel(invoice.due_date)}
                  </span>
                </div>

                {isPaid ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                    <span>Paid in full. Thank you!</span>
                  </div>
                ) : null}

                {isOverdue ? (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    <Clock className="mt-0.5 size-4 shrink-0 text-rose-600" />
                    <span>
                      Payment is overdue. Please remit using the payment details
                      on this invoice.
                    </span>
                  </div>
                ) : null}

                {isCancelled ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs text-zinc-600">
                    Invoice cancelled — no payment required.
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </aside>
        </div>

        {/* Footer */}
        {invoice.show_branding !== false ? (
          <footer className="border-t border-slate-200/80 pt-4 text-center text-xs text-slate-400 print:hidden">
            Read-only invoice shared via HisaabPro
          </footer>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Public unauthenticated read-only shared invoice route (`/i/[token]`).
 */
export default function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<PublicInvoiceSkeleton />}>
      <PublicInvoiceContent params={params} />
    </Suspense>
  );
}
