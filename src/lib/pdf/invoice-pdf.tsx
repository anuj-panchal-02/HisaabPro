import fs from "node:fs";
import path from "node:path";
import type { ComponentProps, ReactElement } from "react";
import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";
import { formatINR } from "@/lib/format";
import type {
  Business,
  BusinessSnapshot,
  Customer,
  CustomerSnapshot,
  EffectiveInvoiceStatus,
  InvoiceItemRow,
  InvoiceRow,
  PaymentInformation,
} from "@/types/database";

const GEIST_FONT_PATH = path.join(
  process.cwd(),
  "src",
  "lib",
  "pdf",
  "fonts",
  "Geist-Regular.ttf",
);

const MAX_LOGO_FETCH_BYTES = 2 * 1024 * 1024;
const LOGO_DATA_URI_REGEX = /^data:image\/(png|jpe?g);base64,[A-Za-z0-9+/=]+$/i;

let fontRegistrationAttempted = false;
let registeredBodyFont = "Helvetica";

function resolveBodyFontFamily(): string {
  if (!fontRegistrationAttempted) {
    fontRegistrationAttempted = true;
    if (fs.existsSync(GEIST_FONT_PATH)) {
      Font.register({
        family: "HisaabSans",
        fonts: [
          { src: GEIST_FONT_PATH, fontWeight: "normal" },
          { src: GEIST_FONT_PATH, fontWeight: "bold" },
        ],
      });
      registeredBodyFont = "HisaabSans";
    }
  }
  return registeredBodyFont;
}

function detectSupportedLogoMime(
  buffer: Buffer,
): "image/png" | "image/jpeg" | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }

  return null;
}

/**
 * Resolves a business logo URL into a React-PDF-safe PNG/JPEG data URI.
 * Unsupported formats (e.g. WebP/SVG) or unreachable URLs return `null` so PDF rendering never fails.
 */
export async function resolveSafeLogoDataUri(
  logoUrl: string | null | undefined,
): Promise<string | null> {
  if (!logoUrl) {
    return null;
  }

  const trimmed = logoUrl.trim();
  if (LOGO_DATA_URI_REGEX.test(trimmed)) {
    return trimmed;
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const response = await fetch(trimmed, {
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      return null;
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_LOGO_FETCH_BYTES) {
        return null;
      }
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_LOGO_FETCH_BYTES) {
      return null;
    }

    const buffer = Buffer.from(arrayBuffer);
    const mime = detectSupportedLogoMime(buffer);
    if (!mime) {
      return null;
    }

    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

function isInlinePdfImageUri(value: string | null | undefined): value is string {
  return Boolean(value && LOGO_DATA_URI_REGEX.test(value.trim()));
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

function formatStatusLabel(status: EffectiveInvoiceStatus): string {
  switch (status) {
    case "draft":
      return "DRAFT";
    case "sent":
      return "SENT";
    case "partially_paid":
      return "PARTIALLY PAID";
    case "paid":
      return "PAID";
    case "overdue":
      return "OVERDUE";
    case "cancelled":
      return "CANCELLED";
  }
}

function getStatusColors(status: EffectiveInvoiceStatus): {
  bg: string;
  text: string;
  border: string;
} {
  switch (status) {
    case "paid":
      return { bg: "#ECFDF5", text: "#047857", border: "#A7F3D0" };
    case "partially_paid":
      return { bg: "#FFFBEB", text: "#B45309", border: "#FDE68A" };
    case "overdue":
    case "cancelled":
      return { bg: "#FFF1F2", text: "#BE123C", border: "#FECDD3" };
    case "sent":
      return { bg: "#EEF2FF", text: "#4338CA", border: "#C7D2FE" };
    case "draft":
    default:
      return { bg: "#F1F5F9", text: "#334155", border: "#CBD5E1" };
  }
}

function hasPaymentDetails(info: PaymentInformation | null | undefined): boolean {
  if (!info) return false;
  return Boolean(
    info.upi_id ||
      info.upi_name ||
      info.bank_name ||
      info.account_holder ||
      info.account_number ||
      info.ifsc_code ||
      info.branch,
  );
}

const BODY_FONT = resolveBodyFontFamily();

const styles = StyleSheet.create({
  page: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    color: "#1E293B",
    backgroundColor: "#FFFFFF",
    paddingTop: 34,
    paddingBottom: 52,
    paddingHorizontal: 36,
    lineHeight: 1.4,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  businessCol: {
    width: "56%",
    paddingRight: 16,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  logo: {
    width: 42,
    height: 42,
    objectFit: "contain",
    marginRight: 10,
    borderRadius: 4,
  },
  businessName: {
    fontFamily: "Helvetica-Bold",
    fontSize: 15,
    color: "#0F172A",
    lineHeight: 1.25,
  },
  businessGstin: {
    fontSize: 8.5,
    color: "#475569",
    marginTop: 2,
  },
  mutedLine: {
    fontSize: 8.5,
    color: "#64748B",
    lineHeight: 1.35,
  },
  metaCol: {
    width: "44%",
    alignItems: "flex-end",
  },
  titleBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  docTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    letterSpacing: 1,
    color: "#475569",
    marginRight: 8,
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 4,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
    letterSpacing: 0.5,
  },
  invoiceNumber: {
    fontFamily: "Helvetica-Bold",
    fontSize: 14,
    color: "#0F172A",
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 2,
  },
  metaLabel: {
    fontSize: 8.5,
    color: "#64748B",
    marginRight: 8,
  },
  metaValue: {
    fontSize: 8.5,
    color: "#0F172A",
    minWidth: 74,
    textAlign: "right",
  },
  billToCard: {
    marginTop: 14,
    padding: 12,
    backgroundColor: "#F8FAFC",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  sectionLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    letterSpacing: 0.8,
    color: "#64748B",
    marginBottom: 4,
  },
  customerName: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
    color: "#0F172A",
    marginBottom: 2,
  },
  customerSubName: {
    fontSize: 9,
    color: "#334155",
    marginBottom: 2,
  },
  tableContainer: {
    marginTop: 16,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F1F5F9",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#CBD5E1",
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  tableHeaderText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    letterSpacing: 0.4,
    color: "#475569",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  itemName: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.2,
    color: "#0F172A",
    lineHeight: 1.3,
  },
  itemDesc: {
    fontSize: 8,
    color: "#64748B",
    marginTop: 2,
    lineHeight: 1.3,
  },
  itemDiscount: {
    fontSize: 7.8,
    color: "#047857",
    marginTop: 2,
  },
  cellText: {
    fontSize: 9,
    color: "#334155",
  },
  cellTextBold: {
    fontSize: 9,
    color: "#0F172A",
  },
  taxSubText: {
    fontSize: 7.5,
    color: "#64748B",
    marginTop: 1,
  },
  rightAlign: {
    textAlign: "right",
  },
  totalsSection: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  totalsBox: {
    width: 245,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 6,
    padding: 10,
  },
  totalLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  totalLabel: {
    fontSize: 9,
    color: "#475569",
  },
  totalValue: {
    fontSize: 9,
    color: "#0F172A",
  },
  discountText: {
    fontSize: 9,
    color: "#047857",
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#CBD5E1",
    paddingTop: 6,
    marginTop: 4,
    marginBottom: 5,
  },
  grandTotalLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10.5,
    color: "#0F172A",
  },
  grandTotalValue: {
    fontSize: 11,
    color: "#0F172A",
  },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingTop: 5,
    marginTop: 2,
  },
  balanceLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: "#0F172A",
  },
  balanceValue: {
    fontSize: 10,
    color: "#0F172A",
  },
  footerDetails: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingTop: 12,
  },
  detailBlock: {
    marginBottom: 10,
  },
  detailHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.5,
    color: "#1E293B",
    marginBottom: 3,
  },
  detailText: {
    fontSize: 8.5,
    color: "#475569",
    lineHeight: 1.4,
  },
  paymentGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  paymentItem: {
    width: "50%",
    paddingRight: 10,
    marginBottom: 2,
    fontSize: 8.5,
    color: "#334155",
  },
  pageFooter: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: "#64748B",
  },
});

export interface InvoicePdfDocumentProps {
  invoice: InvoiceRow;
  items: InvoiceItemRow[];
  business: BusinessSnapshot | Business;
  customer: CustomerSnapshot | Customer | null;
  paymentInformation?: PaymentInformation | null;
  effectiveStatus?: EffectiveInvoiceStatus;
  logoSource?: string | null;
  showBranding?: boolean;
}

/**
 * Deterministic A4 React-PDF invoice document supporting multi-page item tables,
 * frozen snapshots, Indian numbering INR formatting, and GST breakdowns.
 */
export function InvoicePdfDocument({
  invoice,
  items,
  business,
  customer,
  paymentInformation,
  effectiveStatus,
  logoSource,
  showBranding = false,
}: InvoicePdfDocumentProps): ReactElement<ComponentProps<typeof Document>> {
  const status =
    effectiveStatus ?? deriveEffectiveStatus(invoice, getTodayIstDate());
  const statusColors = getStatusColors(status);
  const showGstColumns = invoice.tax_type !== "none";
  const displayInvoiceNumber = invoice.invoice_number ?? "DRAFT";

  const effectivePaymentInfo =
    paymentInformation ??
    ("payment_information" in business ? business.payment_information : null);

  const resolvedLogo =
    logoSource !== undefined
      ? isInlinePdfImageUri(logoSource)
        ? logoSource
        : null
      : isInlinePdfImageUri(business.logo_url)
        ? business.logo_url
        : null;

  const balanceDuePaise =
    invoice.status === "cancelled"
      ? 0
      : Math.max(
          0,
          invoice.outstanding_paise ??
            invoice.total_paise - invoice.amount_paid_paise,
        );

  const colWidths = showGstColumns
    ? { index: "6%", item: "40%", qty: "10%", rate: "15%", gst: "13%", amount: "16%" }
    : { index: "6%", item: "48%", qty: "11%", rate: "17%", gst: "0%", amount: "18%" };

  const businessLocation = [business.state, business.pincode]
    .filter(Boolean)
    .join(" — ");
  const businessContact = [business.phone, business.email]
    .filter(Boolean)
    .join(" • ");

  const customerLocation = customer
    ? [customer.state, customer.pincode].filter(Boolean).join(" — ")
    : "";
  const customerContact = customer
    ? [customer.phone, customer.email].filter(Boolean).join(" • ")
    : "";

  return (
    <Document
      title={`Invoice ${displayInvoiceNumber}`}
      author={business.business_name}
      subject={`Invoice ${displayInvoiceNumber}`}
    >
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.businessCol}>
            <View style={styles.brandRow}>
              {resolvedLogo ? (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={resolvedLogo} style={styles.logo} />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.businessName}>
                  {business.business_name}
                </Text>
                {business.gstin ? (
                  <Text style={styles.businessGstin}>
                    GSTIN: {business.gstin}
                  </Text>
                ) : null}
              </View>
            </View>
            {business.address ? (
              <Text style={styles.mutedLine}>{business.address}</Text>
            ) : null}
            {businessLocation ? (
              <Text style={styles.mutedLine}>{businessLocation}</Text>
            ) : null}
            {businessContact ? (
              <Text style={styles.mutedLine}>{businessContact}</Text>
            ) : null}
          </View>

          <View style={styles.metaCol}>
            <View style={styles.titleBadgeRow}>
              <Text style={styles.docTitle}>
                {showGstColumns ? "TAX INVOICE" : "INVOICE"}
              </Text>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: statusColors.bg,
                    borderColor: statusColors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: statusColors.text },
                  ]}
                >
                  {formatStatusLabel(status)}
                </Text>
              </View>
            </View>

            <Text style={styles.invoiceNumber}>{displayInvoiceNumber}</Text>

            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Invoice Date</Text>
              <Text style={styles.metaValue}>
                {formatDateLabel(invoice.invoice_date)}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Due Date</Text>
              <Text style={styles.metaValue}>
                {formatDateLabel(invoice.due_date)}
              </Text>
            </View>
            {invoice.reference_number ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Reference #</Text>
                <Text style={styles.metaValue}>{invoice.reference_number}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Bill To */}
        <View style={styles.billToCard} wrap={false}>
          <Text style={styles.sectionLabel}>BILL TO</Text>
          {customer ? (
            <View>
              <Text style={styles.customerName}>
                {customer.business_name || customer.name}
              </Text>
              {customer.business_name && customer.name ? (
                <Text style={styles.customerSubName}>
                  Attn: {customer.name}
                </Text>
              ) : null}
              {customer.billing_address ? (
                <Text style={styles.mutedLine}>{customer.billing_address}</Text>
              ) : null}
              {customerLocation ? (
                <Text style={styles.mutedLine}>{customerLocation}</Text>
              ) : null}
              {customer.gstin ? (
                <Text style={styles.mutedLine}>GSTIN: {customer.gstin}</Text>
              ) : null}
              {customerContact ? (
                <Text style={styles.mutedLine}>{customerContact}</Text>
              ) : null}
            </View>
          ) : (
            <Text style={styles.mutedLine}>No customer selected</Text>
          )}
        </View>

        {/* Line Items Table */}
        <View style={styles.tableContainer}>
          <View style={styles.tableHeader} fixed>
            <View style={{ width: colWidths.index, paddingRight: 4 }}>
              <Text style={styles.tableHeaderText}>#</Text>
            </View>
            <View style={{ width: colWidths.item, paddingRight: 8 }}>
              <Text style={styles.tableHeaderText}>ITEM</Text>
            </View>
            <View style={{ width: colWidths.qty, paddingHorizontal: 4 }}>
              <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                QTY
              </Text>
            </View>
            <View style={{ width: colWidths.rate, paddingHorizontal: 4 }}>
              <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                RATE
              </Text>
            </View>
            {showGstColumns ? (
              <View style={{ width: colWidths.gst, paddingHorizontal: 4 }}>
                <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                  GST
                </Text>
              </View>
            ) : null}
            <View style={{ width: colWidths.amount, paddingLeft: 4 }}>
              <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                AMOUNT
              </Text>
            </View>
          </View>

          {items.length === 0 ? (
            <View style={styles.tableRow}>
              <Text style={styles.mutedLine}>No line items added.</Text>
            </View>
          ) : (
            items.map((item, idx) => (
              <View
                key={item.id || `${idx}-${item.name}`}
                style={styles.tableRow}
                wrap={false}
              >
                <View style={{ width: colWidths.index, paddingRight: 4 }}>
                  <Text style={styles.mutedLine}>{idx + 1}</Text>
                </View>
                <View style={{ width: colWidths.item, paddingRight: 8 }}>
                  <Text style={styles.itemName}>
                    {item.name || "Untitled item"}
                  </Text>
                  {item.description ? (
                    <Text style={styles.itemDesc}>{item.description}</Text>
                  ) : null}
                  {item.discount_paise > 0 ? (
                    <Text style={styles.itemDiscount}>
                      Discount: -{formatINR(item.discount_paise)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ width: colWidths.qty, paddingHorizontal: 4 }}>
                  <Text style={[styles.cellText, styles.rightAlign]}>
                    {item.quantity}
                  </Text>
                </View>
                <View style={{ width: colWidths.rate, paddingHorizontal: 4 }}>
                  <Text style={[styles.cellText, styles.rightAlign]}>
                    {formatINR(item.unit_price_paise)}
                  </Text>
                </View>
                {showGstColumns ? (
                  <View style={{ width: colWidths.gst, paddingHorizontal: 4 }}>
                    <Text style={[styles.cellText, styles.rightAlign]}>
                      {formatTaxPercent(item.tax_rate_bps)}
                    </Text>
                    <Text style={[styles.taxSubText, styles.rightAlign]}>
                      {formatINR(item.tax_paise)}
                    </Text>
                  </View>
                ) : null}
                <View style={{ width: colWidths.amount, paddingLeft: 4 }}>
                  <Text style={[styles.cellTextBold, styles.rightAlign]}>
                    {formatINR(item.line_total_paise)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Totals Summary */}
        <View style={styles.totalsSection} wrap={false}>
          <View style={styles.totalsBox}>
            <View style={styles.totalLine}>
              <Text style={styles.totalLabel}>Taxable Subtotal</Text>
              <Text style={styles.totalValue}>
                {formatINR(invoice.subtotal_paise)}
              </Text>
            </View>

            {invoice.tax_type === "cgst_sgst" ? (
              <>
                <View style={styles.totalLine}>
                  <Text style={styles.totalLabel}>CGST</Text>
                  <Text style={styles.totalValue}>
                    {formatINR(invoice.cgst_paise)}
                  </Text>
                </View>
                <View style={styles.totalLine}>
                  <Text style={styles.totalLabel}>SGST</Text>
                  <Text style={styles.totalValue}>
                    {formatINR(invoice.sgst_paise)}
                  </Text>
                </View>
              </>
            ) : null}

            {invoice.tax_type === "igst" ? (
              <View style={styles.totalLine}>
                <Text style={styles.totalLabel}>IGST</Text>
                <Text style={styles.totalValue}>
                  {formatINR(invoice.igst_paise)}
                </Text>
              </View>
            ) : null}

            {invoice.tax_type === "none" ? (
              <View style={styles.totalLine}>
                <Text style={styles.totalLabel}>Tax</Text>
                <Text style={styles.totalValue}>No Tax</Text>
              </View>
            ) : null}

            {invoice.discount_paise > 0 ? (
              <View style={styles.totalLine}>
                <Text style={styles.discountText}>Overall Discount</Text>
                <Text style={styles.discountText}>
                  -{formatINR(invoice.discount_paise)}
                </Text>
              </View>
            ) : null}

            {invoice.additional_charges_paise > 0 ? (
              <View style={styles.totalLine}>
                <Text style={styles.totalLabel}>Additional Charges</Text>
                <Text style={styles.totalValue}>
                  +{formatINR(invoice.additional_charges_paise)}
                </Text>
              </View>
            ) : null}

            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>Total</Text>
              <Text style={styles.grandTotalValue}>
                {formatINR(invoice.total_paise)}
              </Text>
            </View>

            <View style={styles.totalLine}>
              <Text style={styles.discountText}>Amount Paid</Text>
              <Text style={styles.discountText}>
                {formatINR(invoice.amount_paid_paise)}
              </Text>
            </View>

            <View style={styles.balanceRow}>
              <Text style={styles.balanceLabel}>Balance Due</Text>
              <Text style={styles.balanceValue}>
                {formatINR(balanceDuePaise)}
              </Text>
            </View>
          </View>
        </View>

        {/* Payment Information, Notes & Terms */}
        {(hasPaymentDetails(effectivePaymentInfo) ||
          invoice.notes ||
          invoice.terms) && (
          <View style={styles.footerDetails}>
            {hasPaymentDetails(effectivePaymentInfo) &&
            effectivePaymentInfo ? (
              <View style={styles.detailBlock} wrap={false}>
                <Text style={styles.detailHeading}>PAYMENT DETAILS</Text>
                <View style={styles.paymentGrid}>
                  {effectivePaymentInfo.upi_id ? (
                    <Text style={styles.paymentItem}>
                      UPI ID: {effectivePaymentInfo.upi_id}
                    </Text>
                  ) : null}
                  {effectivePaymentInfo.upi_name ? (
                    <Text style={styles.paymentItem}>
                      UPI Name: {effectivePaymentInfo.upi_name}
                    </Text>
                  ) : null}
                  {effectivePaymentInfo.bank_name ? (
                    <Text style={styles.paymentItem}>
                      Bank: {effectivePaymentInfo.bank_name}
                    </Text>
                  ) : null}
                  {effectivePaymentInfo.account_holder ? (
                    <Text style={styles.paymentItem}>
                      Account Holder: {effectivePaymentInfo.account_holder}
                    </Text>
                  ) : null}
                  {effectivePaymentInfo.account_number ? (
                    <Text style={styles.paymentItem}>
                      A/C No: {effectivePaymentInfo.account_number}
                    </Text>
                  ) : null}
                  {effectivePaymentInfo.ifsc_code ? (
                    <Text style={styles.paymentItem}>
                      IFSC: {effectivePaymentInfo.ifsc_code}
                    </Text>
                  ) : null}
                  {effectivePaymentInfo.branch ? (
                    <Text style={styles.paymentItem}>
                      Branch: {effectivePaymentInfo.branch}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {invoice.notes ? (
              <View style={styles.detailBlock} wrap={false}>
                <Text style={styles.detailHeading}>NOTES</Text>
                <Text style={styles.detailText}>{invoice.notes}</Text>
              </View>
            ) : null}

            {invoice.terms ? (
              <View style={styles.detailBlock} wrap={false}>
                <Text style={styles.detailHeading}>TERMS & CONDITIONS</Text>
                <Text style={styles.detailText}>{invoice.terms}</Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Fixed Page Footer */}
        <View style={styles.pageFooter} fixed>
          <Text>
            {business.business_name} • {displayInvoiceNumber}
          </Text>
          {showBranding ? <Text>Generated with HisaabPro</Text> : null}
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
