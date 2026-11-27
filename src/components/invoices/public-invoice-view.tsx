import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  FileX2,
  IndianRupee,
  Landmark,
  ReceiptIndianRupee,
} from "lucide-react";
import { InvoicePreview } from "@/components/invoices/invoice-preview";
import { PrintInvoiceButton } from "@/components/invoices/print-invoice-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import { getPublicInvoiceByToken } from "@/lib/queries/public-invoice";
import { cn } from "@/lib/utils";
import type { PublicInvoice } from "@/types/database";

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

/**
 * Friendly fallback screen rendered when a shared invoice link is missing, revoked, or invalid.
 */
export function UnavailableInvoiceState() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/35 px-4 py-12">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-2 text-foreground transition-opacity hover:opacity-80"
      >
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <ReceiptIndianRupee className="size-5" aria-hidden="true" />
        </span>
        <span className="text-lg font-bold tracking-tight">HisaabPro</span>
      </Link>

      <Card className="w-full max-w-md border-border bg-card shadow-sm">
        <CardContent className="flex flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileX2 className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-balance text-foreground">
            Invoice link invalid or unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-balance text-muted-foreground">
            This shared invoice link may have expired, been revoked by the
            sender, or the invoice has not been finalized yet.
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            Please contact the sender if you need an updated link.
          </p>

          <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
            <Link
              href="/"
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 flex-1 justify-center px-4",
              )}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Go to HisaabPro
            </Link>
            <Link
              href="/login"
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "min-h-10 flex-1 justify-center px-4",
              )}
            >
              Sign in to workspace
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Server-rendered public invoice body resolved by share token.
 */
export async function PublicInvoiceView({
  params,
  initialInvoice,
}: {
  params: Promise<{ token: string }>;
  initialInvoice?: PublicInvoice | null;
}) {
  const { token } = await params;
  const invoice =
    initialInvoice !== undefined
      ? initialInvoice
      : await getPublicInvoiceByToken(token);

  if (!invoice) {
    return <UnavailableInvoiceState />;
  }

  const isCancelled = invoice.effective_status === "cancelled";
  const isPaid = invoice.effective_status === "paid";
  const isOverdue = invoice.effective_status === "overdue";
  const paymentInfo = invoice.business_snapshot.payment_information ?? null;
  const hasPaymentMethods = Boolean(
    paymentInfo &&
      (paymentInfo.upi_id ||
        paymentInfo.bank_name ||
        paymentInfo.account_number ||
        paymentInfo.ifsc_code),
  );

  return (
    <div className="min-h-screen bg-muted/35 print:bg-white">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 print:max-w-none print:p-0">
        {/* Top Bar */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <div className="flex items-center gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <ReceiptIndianRupee className="size-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {invoice.business_snapshot.business_name}
                </h1>
                <StatusBadge status={invoice.effective_status} />
              </div>
              <p className="text-xs text-muted-foreground">
                Invoice{" "}
                <span className="font-mono font-medium text-foreground">
                  {invoice.invoice_number}
                </span>{" "}
                • Issued {formatDateLabel(invoice.invoice_date)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`/api/public-invoices/${encodeURIComponent(token)}/pdf`}
              download
              className={cn(
                buttonVariants({ variant: "default", size: "sm" }),
                "cursor-pointer",
              )}
            >
              <Download className="size-4" aria-hidden="true" />
              Download PDF
            </a>
            <PrintInvoiceButton />
          </div>
        </header>

        {/* Cancelled Banner */}
        {isCancelled ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3.5 text-destructive"
          >
            <Ban className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-semibold">This invoice has been cancelled</p>
              <p className="mt-0.5 text-xs text-destructive/85">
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
              paymentInformation={paymentInfo}
              signatureUrl={
                invoice.show_branding === false
                  ? (invoice.business_snapshot.signature_url ?? null)
                  : null
              }
              showBranding={invoice.show_branding !== false}
            />
          </div>

          <aside className="space-y-4 lg:col-span-4 print:hidden">
            <Card className="border-border bg-card shadow-xs">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <IndianRupee
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                    Payment Summary
                  </CardTitle>
                  <StatusBadge status={invoice.effective_status} />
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
                  <span>Balance Due</span>
                  <span className="font-mono tabular-nums">
                    {isCancelled ? "—" : formatINR(invoice.outstanding_paise)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Due Date</span>
                  <span className="font-medium text-foreground">
                    {formatDateLabel(invoice.due_date)}
                  </span>
                </div>

                {isPaid ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    <CheckCircle2
                      className="size-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>Paid in full. Thank you!</span>
                  </div>
                ) : null}

                {isOverdue ? (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                    <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      Payment is overdue. Please remit using the payment details
                      on this invoice.
                    </span>
                  </div>
                ) : null}

                {isCancelled ? (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">Void</Badge>
                    <span>Invoice cancelled — no payment required.</span>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {!isCancelled && !isPaid && hasPaymentMethods && paymentInfo ? (
              <Card className="border-border bg-card shadow-xs">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Landmark
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                    How to Pay
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  {paymentInfo.upi_id ? (
                    <div className="rounded-lg border border-border bg-muted/35 p-2.5">
                      <p className="text-[11px] font-medium uppercase">UPI ID</p>
                      <p className="mt-0.5 font-mono font-semibold text-foreground">
                        {paymentInfo.upi_id}
                      </p>
                    </div>
                  ) : null}
                  {paymentInfo.bank_name || paymentInfo.account_number ? (
                    <div className="space-y-1 rounded-lg border border-border bg-muted/35 p-2.5">
                      <p className="text-[11px] font-medium uppercase">
                        Bank Transfer
                      </p>
                      {paymentInfo.bank_name ? (
                        <p className="font-medium text-foreground">
                          {paymentInfo.bank_name}
                        </p>
                      ) : null}
                      {paymentInfo.account_number ? (
                        <p className="font-mono text-foreground">
                          A/C: {paymentInfo.account_number}
                        </p>
                      ) : null}
                      {paymentInfo.ifsc_code ? (
                        <p className="font-mono text-muted-foreground">
                          IFSC: {paymentInfo.ifsc_code}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
          </aside>
        </div>

        {/* Footer */}
        {invoice.show_branding !== false ? (
          <footer className="border-t border-border/80 pt-4 text-center text-xs text-muted-foreground print:hidden">
            Read-only invoice shared via HisaabPro
          </footer>
        ) : null}
      </div>
    </div>
  );
}
