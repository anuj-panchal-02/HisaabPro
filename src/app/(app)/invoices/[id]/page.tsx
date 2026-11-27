import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, IndianRupee, MessageCircle } from "lucide-react";
import { InvoiceDetailActions } from "@/components/invoices/invoice-detail-actions";
import { InvoicePreview } from "@/components/invoices/invoice-preview";
import { WhatsAppActions } from "@/components/invoices/whatsapp-actions";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { ReversePaymentDialog } from "@/components/payments/reverse-payment-dialog";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { canUseSignature, shouldShowBranding } from "@/lib/billing/entitlements";
import { getPublicEnv } from "@/lib/env";
import { formatINR } from "@/lib/format";
import { getBusinessPlanTier } from "@/lib/queries/billing";
import { getInvoiceDetail } from "@/lib/queries/invoices";
import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment";
import { cn } from "@/lib/utils";
import { REMINDER_TYPE_LABELS } from "@/lib/whatsapp/templates";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Invoice Details | HisaabPro",
  description:
    "View invoice preview, share on WhatsApp, download PDF, and record payments.",
};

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

  const [detail, planTier] = await Promise.all([
    getInvoiceDetail(business.id, id),
    getBusinessPlanTier(business.id),
  ]);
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
            className={cn(
              buttonVariants({ variant: "outline", size: "icon" }),
              "size-9 cursor-pointer bg-card text-muted-foreground hover:text-foreground",
            )}
            aria-label="Back to invoices"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {invoice.invoice_number ?? "Draft Invoice"}
              </h1>
              <StatusBadge status={effective_status} />
            </div>
            <p className="text-xs text-muted-foreground sm:text-sm">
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
          isFinalized &&
          effective_status !== "cancelled" &&
          effective_status !== "paid" ? (
            <RecordPaymentDialog
              invoiceId={invoice.id}
              invoiceNumber={invoice.invoice_number}
              outstandingPaise={invoice.outstanding_paise}
              triggerClassName="h-10 cursor-pointer sm:h-9"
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
            signatureUrl={
              canUseSignature(planTier)
                ? (isFinalized && invoice.business_snapshot?.signature_url
                    ? invoice.business_snapshot.signature_url
                    : settings?.invoice_preferences?.signature_url ?? null)
                : null
            }
            showBranding={shouldShowBranding(planTier)}
          />
        </div>

        <div className="space-y-4 xl:col-span-4 print:hidden">
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <IndianRupee
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  Payment Summary
                </CardTitle>
                {effective_status === "paid" ? (
                  <Badge variant="success">Paid in Full</Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Invoice Total</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatINR(invoice.total_paise)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Amount Paid</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(invoice.amount_paid_paise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-2.5 text-base font-bold text-foreground">
                <span>Outstanding</span>
                <span className="font-mono tabular-nums">
                  {invoice.status === "draft" || invoice.status === "cancelled"
                    ? "—"
                    : formatINR(invoice.outstanding_paise)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recorded Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No payments recorded against this invoice yet.
                </p>
              ) : (
                <ul className="divide-y divide-border/70 text-xs">
                  {payments.map((pmt) => (
                    <li
                      key={pmt.id}
                      className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                          <span>{PAYMENT_METHOD_LABELS[pmt.payment_method]}</span>
                          {pmt.status === "reversed" ? (
                            <Badge variant="destructive" className="text-[10px]">
                              Reversed
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-muted-foreground">
                          {formatDateLabel(pmt.payment_date)}
                          {pmt.transaction_reference
                            ? ` • ${pmt.transaction_reference}`
                            : ""}
                        </p>
                        {pmt.status === "reversed" && pmt.reversal_reason ? (
                          <p
                            title={pmt.reversal_reason}
                            className="mt-0.5 truncate text-[11px] text-destructive"
                          >
                            Reason: {pmt.reversal_reason}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={
                            pmt.status === "reversed"
                              ? "font-mono font-medium text-muted-foreground line-through tabular-nums"
                              : "font-mono font-semibold text-emerald-700 tabular-nums"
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

          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageCircle
                  className="size-4 text-emerald-600"
                  aria-hidden="true"
                />
                Reminder History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {reminder_logs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No WhatsApp shares or payment reminders initiated yet.
                </p>
              ) : (
                <ul className="divide-y divide-border/70 text-xs">
                  {reminder_logs.map((log) => (
                    <li
                      key={log.id}
                      className="space-y-1.5 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {REMINDER_TYPE_LABELS[log.reminder_type]}
                        </span>
                        <Badge variant="success" className="text-[10px]">
                          Initiated in WhatsApp
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDateTimeIstLabel(log.initiated_at)} IST
                      </p>
                      <p
                        title={log.message_preview}
                        className="line-clamp-3 whitespace-pre-wrap rounded-md border border-border/60 bg-muted/35 px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground"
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
