import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, IndianRupee, MessageCircle } from "lucide-react";
import { InvoiceDetailActions } from "@/components/invoices/invoice-detail-actions";
import { InvoicePreview } from "@/components/invoices/invoice-preview";
import { WhatsAppActions } from "@/components/invoices/whatsapp-actions";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { ReversePaymentDialog } from "@/components/payments/reverse-payment-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { getPublicEnv } from "@/lib/env";
import { formatINR } from "@/lib/format";
import { getInvoiceDetail } from "@/lib/queries/invoices";
import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment";
import { REMINDER_TYPE_LABELS } from "@/lib/whatsapp/templates";
import { requireBusiness } from "@/lib/workspace";

function formatDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatDateTimeIstLabel(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const business = await requireBusiness();
  const { id } = await params;

  const detail = await getInvoiceDetail(business.id, id);
  if (!detail) {
    notFound();
  }

  const {
    invoice,
    effective_status,
    items,
    customer,
    payments,
    reminder_logs,
    settings,
  } = detail;
  const isFinalized = invoice.status !== "draft";
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();

  const displayBusiness =
    isFinalized && invoice.business_snapshot
      ? invoice.business_snapshot
      : business;
  const displayCustomer =
    isFinalized && invoice.customer_snapshot
      ? invoice.customer_snapshot
      : customer;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/invoices"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            aria-label="Back to invoices"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {invoice.invoice_number ?? "Draft Invoice"}
              </h1>
              <StatusBadge status={effective_status} />
            </div>
            <p className="text-xs text-slate-500 sm:text-sm">
              {displayCustomer
                ? displayCustomer.business_name || displayCustomer.name
                : "No customer selected"}{" "}
              • Issued {formatDateLabel(invoice.invoice_date)}
            </p>
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <InvoiceDetailActions
        invoiceId={invoice.id}
        invoiceNumber={invoice.invoice_number}
        status={effective_status}
        amountPaidPaise={invoice.amount_paid_paise}
        hasCustomer={Boolean(invoice.customer_id)}
        shareToken={invoice.share_token}
        recordPaymentSlot={
          isFinalized && invoice.status !== "cancelled" ? (
            <RecordPaymentDialog
              invoiceId={invoice.id}
              invoiceNumber={invoice.invoice_number}
              outstandingPaise={invoice.outstanding_paise}
            />
          ) : undefined
        }
        whatsappShareSlot={
          isFinalized && invoice.status !== "cancelled" ? (
            <WhatsAppActions
              invoiceId={invoice.id}
              invoiceNumber={invoice.invoice_number ?? "Invoice"}
              status={effective_status}
              businessName={displayBusiness.business_name}
              customerName={
                displayCustomer?.business_name ||
                displayCustomer?.name ||
                "Customer"
              }
              customerPhone={customer?.phone ?? displayCustomer?.phone ?? null}
              totalPaise={invoice.total_paise}
              outstandingPaise={invoice.outstanding_paise}
              dueDateLabel={formatDateLabel(invoice.due_date)}
              shareToken={invoice.share_token}
              appUrl={NEXT_PUBLIC_APP_URL}
            />
          ) : undefined
        }
      />

      {/* Main Layout: Document + Payment Summary */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
        <div className="xl:col-span-8">
          <InvoicePreview
            business={displayBusiness}
            customer={displayCustomer}
            invoiceNumber={invoice.invoice_number}
            referenceNumber={invoice.reference_number}
            invoiceDate={invoice.invoice_date}
            dueDate={invoice.due_date}
            status={effective_status}
            taxType={invoice.tax_type}
            items={items}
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
              isFinalized && invoice.business_snapshot?.payment_information
                ? invoice.business_snapshot.payment_information
                : settings?.payment_information
            }
          />
        </div>

        <div className="space-y-4 xl:col-span-4 print:hidden">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <IndianRupee className="size-4 text-indigo-600" />
                Payment Summary
              </CardTitle>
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
                <span>Outstanding</span>
                <span className="tabular-nums">
                  {invoice.status === "draft" || invoice.status === "cancelled"
                    ? "—"
                    : formatINR(invoice.outstanding_paise)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recorded Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No payments recorded against this invoice yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {payments.map((pmt) => (
                    <li
                      key={pmt.id}
                      className="flex items-start justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">
                          {PAYMENT_METHOD_LABELS[pmt.payment_method]}
                          {pmt.status === "reversed" ? (
                            <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              Reversed
                            </span>
                          ) : null}
                        </p>
                        <p className="text-slate-500">
                          {formatDateLabel(pmt.payment_date)}
                          {pmt.transaction_reference
                            ? ` • ${pmt.transaction_reference}`
                            : ""}
                        </p>
                        {pmt.status === "reversed" && pmt.reversal_reason ? (
                          <p
                            title={pmt.reversal_reason}
                            className="mt-0.5 truncate text-[11px] text-rose-600"
                          >
                            Reason: {pmt.reversal_reason}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={
                            pmt.status === "reversed"
                              ? "font-medium text-slate-400 line-through tabular-nums"
                              : "font-semibold text-emerald-700 tabular-nums"
                          }
                        >
                          {formatINR(pmt.amount_paise)}
                        </span>
                        {pmt.status === "valid" ? (
                          <ReversePaymentDialog
                            showTrigger
                            payment={{
                              id: pmt.id,
                              amount_paise: pmt.amount_paise,
                              payment_method: pmt.payment_method,
                              payment_date: pmt.payment_date,
                              invoice_number: invoice.invoice_number,
                              transaction_reference: pmt.transaction_reference,
                            }}
                          />
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageCircle className="size-4 text-emerald-600" />
                Reminder History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {reminder_logs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No WhatsApp shares or payment reminders initiated yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {reminder_logs.map((log) => (
                    <li key={log.id} className="space-y-1.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {REMINDER_TYPE_LABELS[log.reminder_type]}
                        </span>
                        <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Initiated in WhatsApp
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {formatDateTimeIstLabel(log.initiated_at)} IST
                      </p>
                      <p
                        title={log.message_preview}
                        className="line-clamp-3 whitespace-pre-wrap rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-600"
                      >
                        {log.message_preview}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
