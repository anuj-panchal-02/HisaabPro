import { FileText } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  formatINR,
  formatINRWords,
  normalizeDisplayAddress,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Business,
  BusinessSnapshot,
  Customer,
  CustomerSnapshot,
  EffectiveInvoiceStatus,
  PaymentInformation,
  TaxType,
} from "@/types/database";

export interface InvoicePreviewItem {
  name: string;
  description?: string | null;
  quantity: number;
  unit_price_paise: number;
  discount_paise: number;
  taxable_paise: number;
  tax_rate_bps: number;
  tax_paise: number;
  line_total_paise: number;
}

export interface InvoicePreviewProps {
  business: BusinessSnapshot | Business;
  customer: CustomerSnapshot | Customer | null;
  invoiceNumber: string | null;
  referenceNumber?: string | null;
  invoiceDate: string;
  dueDate: string;
  status: EffectiveInvoiceStatus;
  taxType: TaxType;
  items: InvoicePreviewItem[];
  subtotalPaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  discountPaise: number;
  additionalChargesPaise: number;
  totalPaise: number;
  amountPaidPaise?: number;
  outstandingPaise?: number;
  notes?: string | null;
  terms?: string | null;
  paymentInformation?: PaymentInformation | null;
  signatureUrl?: string | null;
  showBranding?: boolean;
}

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

function formatTaxPercent(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

function hasPaymentDetails(info: PaymentInformation | null | undefined): boolean {
  if (!info) return false;
  return Boolean(
    info.upi_id ||
      info.bank_name ||
      info.account_number ||
      info.ifsc_code ||
      info.account_holder,
  );
}

/**
 * Live A4-style invoice preview used in the split-screen builder and invoice detail view.
 */
export function InvoicePreview({
  business,
  customer,
  invoiceNumber,
  referenceNumber,
  invoiceDate,
  dueDate,
  status,
  taxType,
  items,
  subtotalPaise,
  cgstPaise,
  sgstPaise,
  igstPaise,
  discountPaise,
  additionalChargesPaise,
  totalPaise,
  amountPaidPaise = 0,
  outstandingPaise,
  notes,
  terms,
  paymentInformation,
  signatureUrl,
  showBranding = false,
}: InvoicePreviewProps) {
  const effectivePaymentInfo =
    paymentInformation ??
    ("payment_information" in business ? business.payment_information : null);
  const balanceDue =
    status === "cancelled"
      ? 0
      : outstandingPaise !== undefined
        ? Math.max(0, outstandingPaise)
        : Math.max(0, totalPaise - amountPaidPaise);
  const businessAddress = normalizeDisplayAddress(business.address);
  const customerAddress = normalizeDisplayAddress(
    customer && "billing_address" in customer ? customer.billing_address : null,
  );

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card shadow-sm print:rounded-none print:border-none print:shadow-none">
      {showBranding ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden select-none"
        >
          <span className="-rotate-30 text-5xl font-bold tracking-[0.18em] text-foreground/[0.045] uppercase sm:text-6xl">
            HisaabPro
          </span>
        </div>
      ) : null}
      {/* Document Header */}
      <div className="border-b border-border px-6 py-5 sm:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            {business.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={business.logo_url}
                alt={business.business_name}
                className="h-10 w-10 shrink-0 rounded-lg border border-border bg-card object-contain p-1"
              />
            ) : null}
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {invoiceNumber ?? "DRAFT (Unnumbered)"}
                </span>
                <StatusBadge status={status} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                <span className="whitespace-nowrap">
                  Issued {formatDateLabel(invoiceDate)}
                </span>
                <span aria-hidden="true">•</span>
                <span className="whitespace-nowrap">
                  Due {formatDateLabel(dueDate)}
                </span>
                {referenceNumber ? (
                  <>
                    <span aria-hidden="true">•</span>
                    <span className="whitespace-nowrap">
                      Ref {referenceNumber}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <div className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <FileText className="h-3.5 w-3.5 text-primary" />
            <span>{taxType === "none" ? "Invoice" : "Tax Invoice"}</span>
          </div>
        </div>
      </div>

      {/* From & Bill To Card */}
      <div className="px-6 pt-5 sm:px-8">
        <div className="grid gap-5 rounded-xl border border-border bg-muted/25 p-4 sm:grid-cols-2 sm:p-5">
          <div className="space-y-0.5 text-xs text-muted-foreground">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              From
            </p>
            <p className="pt-1 text-sm font-semibold text-foreground">
              {business.business_name}
            </p>
            {business.gstin ? (
              <p className="font-medium text-foreground/90">
                GSTIN: {business.gstin}
              </p>
            ) : null}
            {businessAddress ? (
              <p className="whitespace-pre-line">{businessAddress}</p>
            ) : null}
            {(business.state || business.pincode) && (
              <p>
                {[business.state, business.pincode].filter(Boolean).join(" — ")}
              </p>
            )}
            {(business.phone || business.email) && (
              <p>
                {[business.phone, business.email].filter(Boolean).join(" • ")}
              </p>
            )}
          </div>

          <div className="space-y-0.5 text-xs text-muted-foreground">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Bill To
            </p>
            {customer ? (
              <>
                <p className="pt-1 text-sm font-semibold text-foreground">
                  {customer.business_name || customer.name}
                </p>
                {customer.business_name && customer.name ? (
                  <p className="text-foreground/90">Attn: {customer.name}</p>
                ) : null}
                {customer.gstin ? (
                  <p className="font-medium text-foreground/90">
                    GSTIN: {customer.gstin}
                  </p>
                ) : null}
                {customerAddress ? (
                  <p className="whitespace-pre-line">{customerAddress}</p>
                ) : null}
                {(customer.state || customer.pincode) && (
                  <p>
                    {[customer.state, customer.pincode].filter(Boolean).join(" — ")}
                  </p>
                )}
                {(customer.phone || customer.email) && (
                  <p>
                    {[customer.phone, customer.email].filter(Boolean).join(" • ")}
                  </p>
                )}
              </>
            ) : (
              <p className="pt-1 text-xs italic text-muted-foreground">
                Select a customer to populate billing details
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Line Items */}
      <div className="px-6 py-4 sm:px-8">
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <th className="py-2.5 pr-2 pl-4">#</th>
                <th className="py-2.5 pr-3">Item</th>
                <th className="px-2 py-2.5 text-right">Qty</th>
                <th className="px-2 py-2.5 text-right">Rate</th>
                {taxType !== "none" ? (
                  <>
                    <th className="px-2 py-2.5 text-right">Taxable</th>
                    <th className="px-2 py-2.5 text-right">GST</th>
                  </>
                ) : null}
                <th className="py-2.5 pr-4 pl-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={taxType !== "none" ? 7 : 5}
                    className="px-4 py-6 text-center text-muted-foreground"
                  >
                    No line items added yet
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => (
                  <tr key={`${idx}-${item.name}`} className="align-top">
                    <td className="py-2.5 pr-2 pl-4 text-muted-foreground tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-foreground">
                        {item.name || "Untitled item"}
                      </p>
                      {item.description ? (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.description}
                        </p>
                      ) : null}
                      {item.discount_paise > 0 ? (
                        <p className="mt-0.5 text-[11px] text-emerald-700">
                          Discount: -{formatINR(item.discount_paise)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-2 py-2.5 text-right text-foreground/85 tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="px-2 py-2.5 text-right text-foreground/85 tabular-nums">
                      {formatINR(item.unit_price_paise)}
                    </td>
                    {taxType !== "none" ? (
                      <>
                        <td className="px-2 py-2.5 text-right text-foreground/85 tabular-nums">
                          {formatINR(item.taxable_paise)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-muted-foreground tabular-nums">
                          <div>{formatTaxPercent(item.tax_rate_bps)}</div>
                          <div className="text-[10px]">
                            {formatINR(item.tax_paise)}
                          </div>
                        </td>
                      </>
                    ) : null}
                    <td className="py-2.5 pr-4 pl-2 text-right font-medium text-foreground tabular-nums">
                      {formatINR(item.line_total_paise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals */}
      <div className="border-t border-border bg-muted/30 px-6 py-4 sm:px-8">
        <div className="ml-auto max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-muted-foreground">
            <span>Taxable Subtotal</span>
            <span className="font-medium text-foreground tabular-nums">
              {formatINR(subtotalPaise)}
            </span>
          </div>

          {taxType === "cgst_sgst" ? (
            <>
              <div className="flex justify-between text-muted-foreground">
                <span>CGST</span>
                <span className="tabular-nums">{formatINR(cgstPaise)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>SGST</span>
                <span className="tabular-nums">{formatINR(sgstPaise)}</span>
              </div>
            </>
          ) : null}

          {taxType === "igst" ? (
            <div className="flex justify-between text-muted-foreground">
              <span>IGST</span>
              <span className="tabular-nums">{formatINR(igstPaise)}</span>
            </div>
          ) : null}

          {taxType === "none" ? (
            <div className="flex justify-between text-muted-foreground">
              <span>Tax</span>
              <span>No Tax (0%)</span>
            </div>
          ) : null}

          {discountPaise > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Overall Discount (Post-tax)</span>
              <span className="tabular-nums">-{formatINR(discountPaise)}</span>
            </div>
          ) : null}

          {additionalChargesPaise > 0 ? (
            <div className="flex justify-between text-muted-foreground">
              <span>Additional Charges</span>
              <span className="tabular-nums">
                +{formatINR(additionalChargesPaise)}
              </span>
            </div>
          ) : null}

          <div className="flex justify-between border-t border-border pt-2 text-xs font-semibold text-foreground">
            <span>Total</span>
            <span className="tabular-nums">{formatINR(totalPaise)}</span>
          </div>

          {amountPaidPaise > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Amount Paid</span>
              <span className="tabular-nums">
                -{formatINR(amountPaidPaise)}
              </span>
            </div>
          ) : null}

          <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-foreground">
            <span>Balance Due</span>
            <span
              className={cn(
                "font-mono tabular-nums",
                balanceDue > 0
                  ? "text-primary"
                  : status === "paid"
                    ? "text-emerald-700"
                    : "text-muted-foreground",
              )}
            >
              {formatINR(balanceDue)}
            </span>
          </div>

          <p className="border-t border-border/60 pt-2 text-[11px] leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">In words:</span>{" "}
            {formatINRWords(totalPaise)}
          </p>
        </div>
      </div>

      {/* Footer: Payment Info, Notes, Terms & Authorised Signatory */}
      {(hasPaymentDetails(effectivePaymentInfo) ||
        notes ||
        terms ||
        signatureUrl ||
        showBranding) && (
        <div className="space-y-4 border-t border-border px-6 py-4 text-xs text-muted-foreground sm:px-8">
          {hasPaymentDetails(effectivePaymentInfo) && effectivePaymentInfo ? (
            <div>
              <p className="font-semibold text-foreground">Payment Details</p>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                {effectivePaymentInfo.upi_id ? (
                  <p>
                    <span>UPI ID:</span>{" "}
                    <span className="font-medium text-foreground">
                      {effectivePaymentInfo.upi_id}
                    </span>
                  </p>
                ) : null}
                {effectivePaymentInfo.bank_name ? (
                  <p>
                    <span>Bank:</span> {effectivePaymentInfo.bank_name}
                  </p>
                ) : null}
                {effectivePaymentInfo.account_number ? (
                  <p>
                    <span>A/C No:</span>{" "}
                    <span className="font-mono text-foreground">
                      {effectivePaymentInfo.account_number}
                    </span>
                  </p>
                ) : null}
                {effectivePaymentInfo.ifsc_code ? (
                  <p>
                    <span>IFSC:</span>{" "}
                    <span className="font-mono text-foreground">
                      {effectivePaymentInfo.ifsc_code}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {notes ? (
            <div>
              <p className="font-semibold text-foreground">Notes</p>
              <p className="mt-0.5 whitespace-pre-line text-muted-foreground">
                {notes}
              </p>
            </div>
          ) : null}

          {terms ? (
            <div>
              <p className="font-semibold text-foreground">
                Terms &amp; Conditions
              </p>
              <p className="mt-0.5 whitespace-pre-line text-muted-foreground">
                {terms}
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border/60 pt-3">
            <div className="text-[11px] text-muted-foreground">
              {showBranding ? "Generated with HisaabPro" : null}
            </div>
            <div className="ml-auto text-right">
              <p className="font-semibold text-foreground">
                For {business.business_name}
              </p>
              {signatureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={signatureUrl}
                  alt={`${business.business_name} signature`}
                  className="mt-2 ml-auto max-h-12 w-auto max-w-[160px] object-contain"
                />
              ) : (
                <div className="h-8" />
              )}
              <p className="mt-1 text-[11px] text-muted-foreground">
                Authorised Signatory
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
