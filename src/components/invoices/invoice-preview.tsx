import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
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
}: InvoicePreviewProps) {
  const effectivePaymentInfo =
    paymentInformation ??
    ("payment_information" in business ? business.payment_information : null);
  const balanceDue =
    outstandingPaise !== undefined
      ? outstandingPaise
      : Math.max(0, totalPaise - amountPaidPaise);
  const customerAddress =
    customer && "billing_address" in customer ? customer.billing_address : null;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm print:rounded-none print:border-none print:shadow-none">
      {/* Document Header */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-5 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              {business.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={business.logo_url}
                  alt={business.business_name}
                  className="h-11 w-11 rounded-lg border border-slate-200 bg-white object-contain p-1"
                />
              ) : null}
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900">
                  {business.business_name}
                </h2>
                {business.gstin ? (
                  <p className="text-xs font-medium text-slate-600">
                    GSTIN: {business.gstin}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="pt-1 text-xs leading-relaxed text-slate-500">
              {business.address ? <p>{business.address}</p> : null}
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
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                {taxType === "none" ? "Invoice" : "Tax Invoice"}
              </span>
              <StatusBadge status={status} />
            </div>
            <p className="font-mono text-base font-bold text-slate-900">
              {invoiceNumber ?? "DRAFT (Unnumbered)"}
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-slate-600 sm:text-right">
              <span className="text-slate-400">Invoice Date</span>
              <span className="font-medium text-slate-800">
                {formatDateLabel(invoiceDate)}
              </span>
              <span className="text-slate-400">Due Date</span>
              <span className="font-medium text-slate-800">
                {formatDateLabel(dueDate)}
              </span>
              {referenceNumber ? (
                <>
                  <span className="text-slate-400">Reference #</span>
                  <span className="font-medium text-slate-800">
                    {referenceNumber}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Bill To */}
      <div className="border-b border-slate-100 px-6 py-4 sm:px-8">
        <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Bill To
        </p>
        {customer ? (
          <div className="mt-1 space-y-0.5 text-xs text-slate-600">
            <p className="text-sm font-semibold text-slate-900">
              {customer.business_name || customer.name}
            </p>
            {customer.business_name && customer.name ? (
              <p className="text-slate-700">Attn: {customer.name}</p>
            ) : null}
            {customerAddress ? <p>{customerAddress}</p> : null}
            {(customer.state || customer.pincode) && (
              <p>
                {[customer.state, customer.pincode].filter(Boolean).join(" — ")}
              </p>
            )}
            {customer.gstin ? (
              <p className="font-medium text-slate-700">
                GSTIN: {customer.gstin}
              </p>
            ) : null}
            {(customer.phone || customer.email) && (
              <p>
                {[customer.phone, customer.email].filter(Boolean).join(" • ")}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-1 text-xs italic text-slate-400">
            Select a customer to populate billing details
          </p>
        )}
      </div>

      {/* Line Items */}
      <div className="overflow-x-auto px-6 py-4 sm:px-8">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-3">Item</th>
              <th className="py-2 px-2 text-right">Qty</th>
              <th className="py-2 px-2 text-right">Rate</th>
              {taxType !== "none" ? (
                <th className="py-2 px-2 text-right">GST</th>
              ) : null}
              <th className="py-2 pl-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={taxType !== "none" ? 6 : 5}
                  className="py-6 text-center text-slate-400"
                >
                  No line items added yet
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr key={`${idx}-${item.name}`} className="align-top">
                  <td className="py-2.5 pr-2 text-slate-400 tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="py-2.5 pr-3">
                    <p className="font-medium text-slate-900">
                      {item.name || "Untitled item"}
                    </p>
                    {item.description ? (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {item.description}
                      </p>
                    ) : null}
                    {item.discount_paise > 0 ? (
                      <p className="mt-0.5 text-[11px] text-emerald-700">
                        Discount: -{formatINR(item.discount_paise)}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-700 tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-700 tabular-nums">
                    {formatINR(item.unit_price_paise)}
                  </td>
                  {taxType !== "none" ? (
                    <td className="py-2.5 px-2 text-right text-slate-600 tabular-nums">
                      <div>{formatTaxPercent(item.tax_rate_bps)}</div>
                      <div className="text-[10px] text-slate-400">
                        {formatINR(item.tax_paise)}
                      </div>
                    </td>
                  ) : null}
                  <td className="py-2.5 pl-2 text-right font-medium text-slate-900 tabular-nums">
                    {formatINR(item.line_total_paise)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="border-t border-slate-200 bg-slate-50/50 px-6 py-4 sm:px-8">
        <div className="ml-auto max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Taxable Subtotal</span>
            <span className="font-medium text-slate-900 tabular-nums">
              {formatINR(subtotalPaise)}
            </span>
          </div>

          {taxType === "cgst_sgst" ? (
            <>
              <div className="flex justify-between text-slate-600">
                <span>CGST</span>
                <span className="tabular-nums">{formatINR(cgstPaise)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST</span>
                <span className="tabular-nums">{formatINR(sgstPaise)}</span>
              </div>
            </>
          ) : null}

          {taxType === "igst" ? (
            <div className="flex justify-between text-slate-600">
              <span>IGST</span>
              <span className="tabular-nums">{formatINR(igstPaise)}</span>
            </div>
          ) : null}

          {discountPaise > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Overall Discount</span>
              <span className="tabular-nums">-{formatINR(discountPaise)}</span>
            </div>
          ) : null}

          {additionalChargesPaise > 0 ? (
            <div className="flex justify-between text-slate-600">
              <span>Additional Charges</span>
              <span className="tabular-nums">
                +{formatINR(additionalChargesPaise)}
              </span>
            </div>
          ) : null}

          <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
            <span>Total</span>
            <span className="tabular-nums">{formatINR(totalPaise)}</span>
          </div>

          {amountPaidPaise > 0 ? (
            <>
              <div className="flex justify-between text-emerald-700">
                <span>Amount Paid</span>
                <span className="tabular-nums">
                  -{formatINR(amountPaidPaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-xs font-semibold text-slate-900">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatINR(balanceDue)}</span>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Footer: Payment Info, Notes & Terms */}
      {(hasPaymentDetails(effectivePaymentInfo) || notes || terms) && (
        <div className="space-y-3 border-t border-slate-200 px-6 py-4 text-xs text-slate-600 sm:px-8">
          {hasPaymentDetails(effectivePaymentInfo) && effectivePaymentInfo ? (
            <div>
              <p className="font-semibold text-slate-800">Payment Details</p>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                {effectivePaymentInfo.upi_id ? (
                  <p>
                    <span className="text-slate-400">UPI ID:</span>{" "}
                    <span className="font-medium text-slate-800">
                      {effectivePaymentInfo.upi_id}
                    </span>
                  </p>
                ) : null}
                {effectivePaymentInfo.bank_name ? (
                  <p>
                    <span className="text-slate-400">Bank:</span>{" "}
                    {effectivePaymentInfo.bank_name}
                  </p>
                ) : null}
                {effectivePaymentInfo.account_number ? (
                  <p>
                    <span className="text-slate-400">A/C No:</span>{" "}
                    <span className="font-mono">
                      {effectivePaymentInfo.account_number}
                    </span>
                  </p>
                ) : null}
                {effectivePaymentInfo.ifsc_code ? (
                  <p>
                    <span className="text-slate-400">IFSC:</span>{" "}
                    <span className="font-mono">
                      {effectivePaymentInfo.ifsc_code}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {notes ? (
            <div>
              <p className="font-semibold text-slate-800">Notes</p>
              <p className="mt-0.5 whitespace-pre-line text-slate-500">
                {notes}
              </p>
            </div>
          ) : null}

          {terms ? (
            <div>
              <p className="font-semibold text-slate-800">Terms & Conditions</p>
              <p className="mt-0.5 whitespace-pre-line text-slate-500">
                {terms}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
