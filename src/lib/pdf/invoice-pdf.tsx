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
import { formatINR, formatINRWords } from "@/lib/format";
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

const PDF_FONT_DIR = path.join(process.cwd(), "src", "app", "fonts", "pdf");
const INTER_REGULAR_PATH = path.join(PDF_FONT_DIR, "Inter-Regular.ttf");
const INTER_MEDIUM_PATH = path.join(PDF_FONT_DIR, "Inter-Medium.ttf");
const INTER_SEMIBOLD_PATH = path.join(PDF_FONT_DIR, "Inter-SemiBold.ttf");
const INTER_BOLD_PATH = path.join(PDF_FONT_DIR, "Inter-Bold.ttf");
const INTER_FALLBACK_VARIABLE_PATH = path.join(
  process.cwd(),
  "src",
  "app",
  "fonts",
  "Inter-Variable.ttf",
);

const MAX_LOGO_FETCH_BYTES = 2 * 1024 * 1024;
const LOGO_DATA_URI_REGEX = /^data:image\/(png|jpe?g);base64,[A-Za-z0-9+/=]+$/i;

let fontRegistrationAttempted = false;
let registeredBodyFont = "Helvetica";

function resolveBodyFontFamily(): string {
  if (!fontRegistrationAttempted) {
    fontRegistrationAttempted = true;
    const hasStaticWeights =
      fs.existsSync(INTER_REGULAR_PATH) &&
      fs.existsSync(INTER_MEDIUM_PATH) &&
      fs.existsSync(INTER_SEMIBOLD_PATH) &&
      fs.existsSync(INTER_BOLD_PATH);

    if (hasStaticWeights) {
      Font.register({
        family: "HisaabSans",
        fonts: [
          { src: INTER_REGULAR_PATH, fontWeight: 400 },
          { src: INTER_MEDIUM_PATH, fontWeight: 500 },
          { src: INTER_SEMIBOLD_PATH, fontWeight: 600 },
          { src: INTER_BOLD_PATH, fontWeight: 700 },
        ],
      });
      registeredBodyFont = "HisaabSans";
    } else if (fs.existsSync(INTER_FALLBACK_VARIABLE_PATH)) {
      Font.register({
        family: "HisaabSans",
        fonts: [
          { src: INTER_FALLBACK_VARIABLE_PATH, fontWeight: "normal" },
          { src: INTER_FALLBACK_VARIABLE_PATH, fontWeight: "bold" },
        ],
      });
      registeredBodyFont = "HisaabSans";
    }
    Font.registerHyphenationCallback((word) => [word]);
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
    if (
      arrayBuffer.byteLength === 0 ||
      arrayBuffer.byteLength > MAX_LOGO_FETCH_BYTES
    ) {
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
      return "PARTIAL";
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
  cardBg: string;
  cardBorder: string;
  accentText: string;
} {
  switch (status) {
    case "paid":
      return {
        bg: "#ECFDF5",
        text: "#047857",
        border: "#A7F3D0",
        cardBg: "#ECFDF5",
        cardBorder: "#A7F3D0",
        accentText: "#047857",
      };
    case "partially_paid":
      return {
        bg: "#FFFBEB",
        text: "#B45309",
        border: "#FDE68A",
        cardBg: "#EEF2FF",
        cardBorder: "#C7D2FE",
        accentText: "#4338CA",
      };
    case "overdue":
      return {
        bg: "#FEF2F2",
        text: "#B91C1C",
        border: "#FECACA",
        cardBg: "#FEF2F2",
        cardBorder: "#FECACA",
        accentText: "#B91C1C",
      };
    case "cancelled":
      return {
        bg: "#FEF2F2",
        text: "#B91C1C",
        border: "#FECACA",
        cardBg: "#F4F4F5",
        cardBorder: "#E4E4E7",
        accentText: "#52525B",
      };
    case "sent":
      return {
        bg: "#EEF2FF",
        text: "#4338CA",
        border: "#C7D2FE",
        cardBg: "#EEF2FF",
        cardBorder: "#C7D2FE",
        accentText: "#4338CA",
      };
    case "draft":
    default:
      return {
        bg: "#F4F4F5",
        text: "#3F3F46",
        border: "#D4D4D8",
        cardBg: "#FAFAFA",
        cardBorder: "#E4E4E7",
        accentText: "#18181B",
      };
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
    fontWeight: 400,
    fontSize: 9,
    color: "#18181B",
    backgroundColor: "#FFFFFF",
    paddingTop: 32,
    paddingBottom: 52,
    paddingHorizontal: 34,
    lineHeight: 1.4,
  },
  topAccentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4.5,
    backgroundColor: "#4F46E5",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E4E4E7",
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
  logoWrap: {
    width: 42,
    height: 42,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#E4E4E7",
    backgroundColor: "#FFFFFF",
    padding: 3,
    marginRight: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 34,
    height: 34,
    objectFit: "contain",
  },
  businessName: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 15,
    color: "#09090B",
    lineHeight: 1.2,
  },
  businessGstin: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.2,
    color: "#4F46E5",
    marginTop: 2,
  },
  mutedLine: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.2,
    color: "#52525B",
    lineHeight: 1.4,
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
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 9,
    letterSpacing: 0.4,
    color: "#4F46E5",
    marginRight: 8,
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 7.2,
    letterSpacing: 0.4,
  },
  invoiceNumber: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 14.5,
    color: "#09090B",
    marginBottom: 7,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 2.5,
  },
  metaLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.2,
    color: "#71717A",
    marginRight: 10,
  },
  metaValue: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.2,
    color: "#09090B",
    minWidth: 78,
    textAlign: "right",
  },
  partiesRow: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "stretch",
  },
  billToCard: {
    width: "59%",
    padding: 11,
    backgroundColor: "#FAFAFA",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#E4E4E7",
  },
  summaryHeroCard: {
    width: "38%",
    padding: 11,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: "space-between",
  },
  sectionLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 7.5,
    letterSpacing: 0.8,
    color: "#71717A",
    marginBottom: 4,
  },
  customerName: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10.5,
    color: "#09090B",
    marginBottom: 2,
  },
  customerSubName: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.5,
    color: "#3F3F46",
    marginBottom: 2,
  },
  customerGstin: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.2,
    color: "#18181B",
    marginTop: 1,
  },
  heroAmount: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 16,
    lineHeight: 1.2,
    marginVertical: 3,
  },
  heroSubline: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8,
    color: "#52525B",
  },
  tableContainer: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#E4E4E7",
    borderRadius: 6,
    overflow: "hidden",
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F4F4F5",
    borderBottomWidth: 1,
    borderBottomColor: "#E4E4E7",
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  tableHeaderText: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 7.5,
    letterSpacing: 0.5,
    color: "#52525B",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: "#F4F4F5",
    paddingVertical: 7.5,
    paddingHorizontal: 8,
  },
  tableRowAlt: {
    backgroundColor: "#FAFAFA",
  },
  itemName: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.8,
    color: "#09090B",
    lineHeight: 1.3,
  },
  itemDesc: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.6,
    color: "#71717A",
    marginTop: 2,
    lineHeight: 1.3,
  },
  itemDiscount: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 7.5,
    color: "#047857",
    marginTop: 2,
  },
  cellText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.4,
    color: "#3F3F46",
  },
  cellTextBold: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.5,
    color: "#09090B",
  },
  taxSubText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.2,
    color: "#71717A",
    marginTop: 1,
  },
  rightAlign: {
    textAlign: "right",
  },
  bottomGrid: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  leftBottomCol: {
    width: "52%",
    paddingRight: 12,
  },
  rightBottomCol: {
    width: "45%",
  },
  totalsBox: {
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#E4E4E7",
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
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.5,
    color: "#52525B",
  },
  totalValue: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.5,
    color: "#09090B",
  },
  discountText: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.5,
    color: "#047857",
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#D4D4D8",
    paddingTop: 6,
    marginTop: 4,
    marginBottom: 4,
  },
  grandTotalLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10,
    color: "#09090B",
  },
  grandTotalValue: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10.5,
    color: "#09090B",
  },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#EEF2FF",
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 5,
    marginTop: 4,
  },
  balanceLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 9,
    color: "#312E81",
  },
  balanceValue: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 9.5,
    color: "#312E81",
  },
  wordsBox: {
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#E4E4E7",
    borderRadius: 6,
    padding: 8.5,
    marginBottom: 9,
  },
  wordsLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 7.3,
    letterSpacing: 0.6,
    color: "#71717A",
    marginBottom: 2,
  },
  wordsText: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.1,
    color: "#18181B",
    lineHeight: 1.35,
  },
  paymentCard: {
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#E4E4E7",
    borderRadius: 6,
    padding: 9,
    marginBottom: 9,
  },
  detailHeading: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 7.5,
    letterSpacing: 0.6,
    color: "#52525B",
    marginBottom: 4,
  },
  detailBlock: {
    marginBottom: 8,
  },
  detailText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8,
    color: "#52525B",
    lineHeight: 1.4,
  },
  paymentRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  paymentKey: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8,
    color: "#71717A",
    width: "36%",
  },
  paymentVal: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8,
    color: "#18181B",
    width: "64%",
    textAlign: "right",
  },
  signatoryBox: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#E4E4E7",
    paddingTop: 8,
    alignItems: "flex-end",
  },
  signatoryLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8,
    color: "#18181B",
  },
  signatorySub: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.5,
    color: "#71717A",
    marginTop: 14,
  },
  pageFooter: {
    position: "absolute",
    bottom: 20,
    left: 34,
    right: 34,
    borderTopWidth: 1,
    borderTopColor: "#E4E4E7",
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.6,
    color: "#71717A",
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
 * frozen snapshots, Indian numbering INR formatting, amount-in-words, and GST breakdowns.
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
    ? {
        index: "5%",
        item: "35%",
        qty: "7%",
        rate: "13%",
        taxable: "14%",
        gst: "12%",
        amount: "14%",
      }
    : {
        index: "6%",
        item: "50%",
        qty: "11%",
        rate: "16%",
        taxable: "0%",
        gst: "0%",
        amount: "17%",
      };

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

  const heroTitle =
    status === "paid"
      ? "AMOUNT PAID"
      : status === "cancelled"
        ? "INVOICE VOID"
        : status === "draft"
          ? "DRAFT TOTAL"
          : "BALANCE DUE";
  const heroAmountPaise =
    status === "paid" || status === "draft"
      ? invoice.total_paise
      : balanceDuePaise;

  return (
    <Document
      title={`Invoice ${displayInvoiceNumber}`}
      author={business.business_name}
      subject={`Invoice ${displayInvoiceNumber}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.topAccentBar} fixed />

        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.businessCol}>
            <View style={styles.brandRow}>
              {resolvedLogo ? (
                <View style={styles.logoWrap}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={resolvedLogo} style={styles.logo} />
                </View>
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
            {customer?.state ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Place of Supply</Text>
                <Text style={styles.metaValue}>{customer.state}</Text>
              </View>
            ) : null}
            {invoice.reference_number ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Reference #</Text>
                <Text style={styles.metaValue}>{invoice.reference_number}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Bill To + Highlight Summary */}
        <View style={styles.partiesRow} wrap={false}>
          <View style={styles.billToCard}>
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
                  <Text style={styles.customerGstin}>
                    GSTIN: {customer.gstin}
                  </Text>
                ) : null}
                {customerContact ? (
                  <Text style={styles.mutedLine}>{customerContact}</Text>
                ) : null}
              </View>
            ) : (
              <Text style={styles.mutedLine}>No customer selected</Text>
            )}
          </View>

          <View
            style={[
              styles.summaryHeroCard,
              {
                backgroundColor: statusColors.cardBg,
                borderColor: statusColors.cardBorder,
              },
            ]}
          >
            <View>
              <Text style={styles.sectionLabel}>{heroTitle}</Text>
              <Text
                style={[styles.heroAmount, { color: statusColors.accentText }]}
              >
                {formatINR(heroAmountPaise)}
              </Text>
            </View>
            <View>
              <Text style={styles.heroSubline}>
                Invoice Total: {formatINR(invoice.total_paise)}
              </Text>
              {status !== "paid" && status !== "cancelled" ? (
                <Text style={styles.heroSubline}>
                  Due {formatDateLabel(invoice.due_date)}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* Line Items Table */}
        <View style={styles.tableContainer}>
          <View style={styles.tableHeader} fixed>
            <View style={{ width: colWidths.index, paddingRight: 4 }}>
              <Text style={styles.tableHeaderText}>#</Text>
            </View>
            <View style={{ width: colWidths.item, paddingRight: 6 }}>
              <Text style={styles.tableHeaderText}>ITEM</Text>
            </View>
            <View style={{ width: colWidths.qty, paddingHorizontal: 3 }}>
              <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                QTY
              </Text>
            </View>
            <View style={{ width: colWidths.rate, paddingHorizontal: 3 }}>
              <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                RATE
              </Text>
            </View>
            {showGstColumns ? (
              <>
                <View style={{ width: colWidths.taxable, paddingHorizontal: 3 }}>
                  <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                    TAXABLE
                  </Text>
                </View>
                <View style={{ width: colWidths.gst, paddingHorizontal: 3 }}>
                  <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                    GST
                  </Text>
                </View>
              </>
            ) : null}
            <View style={{ width: colWidths.amount, paddingLeft: 3 }}>
              <Text style={[styles.tableHeaderText, styles.rightAlign]}>
                {showGstColumns ? "TOTAL" : "AMOUNT"}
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
                style={[
                  styles.tableRow,
                  idx % 2 === 1 ? styles.tableRowAlt : {},
                ]}
                wrap={false}
              >
                <View style={{ width: colWidths.index, paddingRight: 4 }}>
                  <Text style={styles.mutedLine}>{idx + 1}</Text>
                </View>
                <View style={{ width: colWidths.item, paddingRight: 6 }}>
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
                <View style={{ width: colWidths.qty, paddingHorizontal: 3 }}>
                  <Text style={[styles.cellText, styles.rightAlign]}>
                    {item.quantity}
                  </Text>
                </View>
                <View style={{ width: colWidths.rate, paddingHorizontal: 3 }}>
                  <Text style={[styles.cellText, styles.rightAlign]}>
                    {formatINR(item.unit_price_paise)}
                  </Text>
                </View>
                {showGstColumns ? (
                  <>
                    <View
                      style={{ width: colWidths.taxable, paddingHorizontal: 3 }}
                    >
                      <Text style={[styles.cellText, styles.rightAlign]}>
                        {formatINR(item.taxable_paise)}
                      </Text>
                    </View>
                    <View style={{ width: colWidths.gst, paddingHorizontal: 3 }}>
                      <Text style={[styles.cellText, styles.rightAlign]}>
                        {formatTaxPercent(item.tax_rate_bps)}
                      </Text>
                      <Text style={[styles.taxSubText, styles.rightAlign]}>
                        {formatINR(item.tax_paise)}
                      </Text>
                    </View>
                  </>
                ) : null}
                <View style={{ width: colWidths.amount, paddingLeft: 3 }}>
                  <Text style={[styles.cellTextBold, styles.rightAlign]}>
                    {formatINR(item.line_total_paise)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Bottom 2-Column Block: Left = Amount in Words + Payment Details + Notes/Terms, Right = Totals + Signatory */}
        <View style={styles.bottomGrid} wrap={false}>
          <View style={styles.leftBottomCol}>
            <View style={styles.wordsBox}>
              <Text style={styles.wordsLabel}>AMOUNT IN WORDS</Text>
              <Text style={styles.wordsText}>
                {formatINRWords(invoice.total_paise)}
              </Text>
            </View>

            {hasPaymentDetails(effectivePaymentInfo) && effectivePaymentInfo ? (
              <View style={styles.paymentCard}>
                <Text style={styles.detailHeading}>PAYMENT DETAILS</Text>
                {effectivePaymentInfo.upi_id ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>UPI ID</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.upi_id}
                    </Text>
                  </View>
                ) : null}
                {effectivePaymentInfo.upi_name ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>UPI Name</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.upi_name}
                    </Text>
                  </View>
                ) : null}
                {effectivePaymentInfo.bank_name ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>Bank</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.bank_name}
                    </Text>
                  </View>
                ) : null}
                {effectivePaymentInfo.account_holder ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>Account Holder</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.account_holder}
                    </Text>
                  </View>
                ) : null}
                {effectivePaymentInfo.account_number ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>A/C No</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.account_number}
                    </Text>
                  </View>
                ) : null}
                {effectivePaymentInfo.ifsc_code ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>IFSC</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.ifsc_code}
                    </Text>
                  </View>
                ) : null}
                {effectivePaymentInfo.branch ? (
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentKey}>Branch</Text>
                    <Text style={styles.paymentVal}>
                      {effectivePaymentInfo.branch}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {invoice.notes ? (
              <View style={styles.detailBlock}>
                <Text style={styles.detailHeading}>NOTES</Text>
                <Text style={styles.detailText}>{invoice.notes}</Text>
              </View>
            ) : null}

            {invoice.terms ? (
              <View style={styles.detailBlock}>
                <Text style={styles.detailHeading}>TERMS & CONDITIONS</Text>
                <Text style={styles.detailText}>{invoice.terms}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.rightBottomCol}>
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
                  <Text style={styles.totalValue}>No Tax (0%)</Text>
                </View>
              ) : null}

              {invoice.discount_paise > 0 ? (
                <View style={styles.totalLine}>
                  <Text style={styles.discountText}>
                    Overall Discount (Post-tax)
                  </Text>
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

              {invoice.amount_paid_paise > 0 ? (
                <View style={styles.totalLine}>
                  <Text style={styles.discountText}>Amount Paid</Text>
                  <Text style={styles.discountText}>
                    -{formatINR(invoice.amount_paid_paise)}
                  </Text>
                </View>
              ) : null}

              <View style={styles.balanceRow}>
                <Text style={styles.balanceLabel}>Balance Due</Text>
                <Text style={styles.balanceValue}>
                  {formatINR(balanceDuePaise)}
                </Text>
              </View>
            </View>

            <View style={styles.signatoryBox}>
              <Text style={styles.signatoryLabel}>
                For {business.business_name}
              </Text>
              <Text style={styles.signatorySub}>Authorised Signatory</Text>
            </View>
          </View>
        </View>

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
