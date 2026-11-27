import fs from "node:fs";
import path from "node:path";
import type { ComponentProps, ReactElement } from "react";
import {
  Document,
  Font,
  Image,
  Page,
  Path,
  StyleSheet,
  Svg,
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
 * Resolves a business logo or signature URL into a React-PDF-safe PNG/JPEG data URI.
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
      return "Draft";
    case "sent":
      return "Sent";
    case "partially_paid":
      return "Partially Paid";
    case "paid":
      return "Paid";
    case "overdue":
      return "Overdue";
    case "cancelled":
      return "Cancelled";
  }
}

function getStatusColors(status: EffectiveInvoiceStatus): {
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  switch (status) {
    case "paid":
      return {
        bg: "#ECFDF5",
        text: "#047857",
        border: "#A7F3D0",
        dot: "#10B981",
      };
    case "partially_paid":
      return {
        bg: "#FFFBEB",
        text: "#B45309",
        border: "#FDE68A",
        dot: "#F59E0B",
      };
    case "overdue":
    case "cancelled":
      return {
        bg: "#FEF2F2",
        text: "#B91C1C",
        border: "#FECACA",
        dot: "#EF4444",
      };
    case "sent":
      return {
        bg: "#EEF2FF",
        text: "#4338CA",
        border: "#C7D2FE",
        dot: "#6366F1",
      };
    case "draft":
    default:
      return {
        bg: "#F4F4F5",
        text: "#3F3F46",
        border: "#D4D4D8",
        dot: "#71717A",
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
    paddingTop: 22,
    paddingBottom: 38,
    paddingHorizontal: 30,
    lineHeight: 1.38,
  },
  watermarkLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  watermarkText: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 60,
    letterSpacing: 6,
    color: "#52525B",
    opacity: 0.085,
    transform: "rotate(-30deg)",
  },
  cardFrame: {
    borderWidth: 1,
    borderColor: "#E4E4E7",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
  headerBand: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#E4E4E7",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    width: "72%",
    paddingRight: 12,
  },
  logoWrap: {
    width: 36,
    height: 36,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "#E4E4E7",
    backgroundColor: "#FFFFFF",
    padding: 3,
    marginRight: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 28,
    height: 28,
    objectFit: "contain",
  },
  titleBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  invoiceNumber: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 13,
    lineHeight: 1.1,
    color: "#09090B",
    marginRight: 8,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 99,
    borderWidth: 1,
  },
  statusDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 99,
    marginRight: 4,
  },
  statusBadgeText: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 7.5,
    lineHeight: 1,
  },
  headerSubline: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.2,
    lineHeight: 1.2,
    color: "#71717A",
  },
  docTypePill: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E4E4E7",
    backgroundColor: "#FFFFFF",
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
  },
  docTypePillIcon: {
    marginRight: 5,
  },
  docTypePillText: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8,
    lineHeight: 1,
    color: "#09090B",
  },
  partiesOuter: {
    paddingTop: 12,
    paddingHorizontal: 20,
    backgroundColor: "#FFFFFF",
  },
  partiesCard: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#E4E4E7",
    borderRadius: 7,
    backgroundColor: "#FAFAFA",
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  partyColLeft: {
    width: "50%",
    paddingRight: 12,
  },
  partyColRight: {
    width: "50%",
    paddingLeft: 12,
    borderLeftWidth: 1,
    borderLeftColor: "#E4E4E7",
  },
  sectionLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 7.3,
    letterSpacing: 0.7,
    color: "#71717A",
    marginBottom: 3,
  },
  partyName: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 9.8,
    color: "#09090B",
    marginBottom: 1.5,
  },
  partySubName: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.2,
    color: "#27272A",
    marginBottom: 1.5,
  },
  partyGstin: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8,
    color: "#18181B",
    marginBottom: 1,
  },
  mutedLine: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8,
    color: "#71717A",
    lineHeight: 1.38,
  },
  tableOuter: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: "#FFFFFF",
  },
  tableFrame: {
    borderWidth: 1,
    borderColor: "#E4E4E7",
    borderRadius: 7,
    overflow: "hidden",
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F4F4F5",
    borderBottomWidth: 1,
    borderBottomColor: "#E4E4E7",
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  tableHeaderText: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 7.4,
    letterSpacing: 0.5,
    color: "#71717A",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: "#F4F4F5",
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: "#FFFFFF",
  },
  tableRowLast: {
    borderBottomWidth: 0,
  },
  itemName: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.6,
    color: "#09090B",
    lineHeight: 1.35,
  },
  itemDesc: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.5,
    color: "#71717A",
    marginTop: 1.5,
    lineHeight: 1.3,
  },
  itemDiscount: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.4,
    color: "#047857",
    marginTop: 1.5,
  },
  cellText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.4,
    color: "#27272A",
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
  totalsBand: {
    backgroundColor: "#FAFAFA",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#E4E4E7",
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignItems: "flex-end",
  },
  totalsCol: {
    width: "52%",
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
    fontSize: 8.3,
    color: "#71717A",
  },
  totalValue: {
    fontFamily: BODY_FONT,
    fontWeight: 500,
    fontSize: 8.3,
    color: "#09090B",
  },
  discountText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.3,
    color: "#047857",
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#E4E4E7",
    paddingTop: 5,
    marginTop: 2,
    marginBottom: 4,
  },
  grandTotalLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.6,
    color: "#09090B",
  },
  grandTotalValue: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.6,
    color: "#09090B",
  },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#E4E4E7",
    paddingTop: 6,
    marginTop: 2,
    marginBottom: 5,
  },
  balanceLabel: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10,
    color: "#09090B",
  },
  balanceValueDue: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10.5,
    color: "#4F46E5",
  },
  balanceValuePaid: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10.5,
    color: "#047857",
  },
  balanceValueMuted: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 10.5,
    color: "#71717A",
  },
  wordsLine: {
    borderTopWidth: 1,
    borderTopColor: "#F4F4F5",
    paddingTop: 5,
    marginTop: 2,
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.8,
    color: "#71717A",
    lineHeight: 1.35,
  },
  wordsPrefix: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    color: "#09090B",
  },
  footerSection: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: "#FFFFFF",
  },
  detailBlock: {
    marginBottom: 6,
  },
  detailHeading: {
    fontFamily: BODY_FONT,
    fontWeight: 600,
    fontSize: 8.4,
    color: "#09090B",
    marginBottom: 2,
  },
  detailText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.1,
    color: "#71717A",
    lineHeight: 1.38,
  },
  paymentGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  paymentItem: {
    width: "50%",
    paddingRight: 10,
    marginBottom: 2,
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.1,
    color: "#52525B",
  },
  signatoryRow: {
    marginTop: 5,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: "#F4F4F5",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  cardBrandingText: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.8,
    color: "#71717A",
  },
  signatoryBox: {
    alignItems: "flex-end",
  },
  signatoryTitle: {
    fontFamily: BODY_FONT,
    fontWeight: 700,
    fontSize: 9.2,
    color: "#09090B",
  },
  signatureImage: {
    width: 118,
    height: 32,
    objectFit: "contain",
    marginTop: 4,
    marginBottom: 3,
  },
  signatureSpacer: {
    height: 22,
  },
  signatorySub: {
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 8.2,
    color: "#71717A",
  },
  pageFooter: {
    position: "absolute",
    bottom: 18,
    left: 30,
    right: 30,
    flexDirection: "row",
    justifyContent: "space-between",
    fontFamily: BODY_FONT,
    fontWeight: 400,
    fontSize: 7.5,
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
  signatureSource?: string | null;
  showBranding?: boolean;
}

/**
 * Deterministic A4 React-PDF invoice document combining the side-by-side From/Bill To card,
 * rounded line-items frame, accented Balance Due, Pro authorised signature, and Free watermark.
 */
export function InvoicePdfDocument({
  invoice,
  items,
  business,
  customer,
  paymentInformation,
  effectiveStatus,
  logoSource,
  signatureSource,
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

  const rawBusinessSignature =
    "signature_url" in business ? business.signature_url : null;
  const resolvedSignature =
    signatureSource !== undefined
      ? isInlinePdfImageUri(signatureSource)
        ? signatureSource
        : null
      : isInlinePdfImageUri(rawBusinessSignature)
        ? rawBusinessSignature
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
        item: "49%",
        qty: "11%",
        rate: "16%",
        taxable: "0%",
        gst: "0%",
        amount: "18%",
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

  const balanceValueStyle =
    balanceDuePaise > 0
      ? styles.balanceValueDue
      : status === "paid"
        ? styles.balanceValuePaid
        : styles.balanceValueMuted;

  return (
    <Document
      title={`Invoice ${displayInvoiceNumber}`}
      author={business.business_name}
      subject={`Invoice ${displayInvoiceNumber}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.cardFrame}>
          {/* Header Band */}
          <View style={styles.headerBand}>
            <View style={styles.headerLeft}>
              {resolvedLogo ? (
                <View style={styles.logoWrap}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={resolvedLogo} style={styles.logo} />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <View style={styles.titleBadgeRow}>
                  <Text style={styles.invoiceNumber}>
                    {displayInvoiceNumber}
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
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: statusColors.dot },
                      ]}
                    />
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
                <Text style={styles.headerSubline}>
                  Issued {formatDateLabel(invoice.invoice_date)} • Due{" "}
                  {formatDateLabel(invoice.due_date)}
                  {invoice.reference_number
                    ? ` • Ref ${invoice.reference_number}`
                    : ""}
                </Text>
              </View>
            </View>

            <View style={styles.docTypePill}>
              <Svg
                width={10}
                height={10}
                viewBox="0 0 24 24"
                style={styles.docTypePillIcon}
              >
                <Path
                  d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"
                  stroke="#4F46E5"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <Path
                  d="M14 2v4a2 2 0 0 0 2 2h4"
                  stroke="#4F46E5"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <Path
                  d="M10 9H8M16 13H8M16 17H8"
                  stroke="#4F46E5"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
              <Text style={styles.docTypePillText}>
                {showGstColumns ? "Tax Invoice" : "Invoice"}
              </Text>
            </View>
          </View>

          {/* Side-by-Side From & Bill To */}
          <View style={styles.partiesOuter} wrap={false}>
            <View style={styles.partiesCard}>
              <View style={styles.partyColLeft}>
                <Text style={styles.sectionLabel}>FROM</Text>
                <Text style={styles.partyName}>{business.business_name}</Text>
                {business.gstin ? (
                  <Text style={styles.partyGstin}>
                    GSTIN: {business.gstin}
                  </Text>
                ) : null}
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

              <View style={styles.partyColRight}>
                <Text style={styles.sectionLabel}>BILL TO</Text>
                {customer ? (
                  <View>
                    <Text style={styles.partyName}>
                      {customer.business_name || customer.name}
                    </Text>
                    {customer.business_name && customer.name ? (
                      <Text style={styles.partySubName}>
                        Attn: {customer.name}
                      </Text>
                    ) : null}
                    {customer.billing_address ? (
                      <Text style={styles.mutedLine}>
                        {customer.billing_address}
                      </Text>
                    ) : null}
                    {customerLocation ? (
                      <Text style={styles.mutedLine}>{customerLocation}</Text>
                    ) : null}
                    {customer.gstin ? (
                      <Text style={styles.partyGstin}>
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
            </View>
          </View>

          {/* Line Items (Rounded Inner Table Frame) */}
          <View style={styles.tableOuter}>
            <View style={styles.tableFrame}>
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
                    <View
                      style={{ width: colWidths.taxable, paddingHorizontal: 3 }}
                    >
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
                    TOTAL
                  </Text>
                </View>
              </View>

              {items.length === 0 ? (
                <View style={[styles.tableRow, styles.tableRowLast]}>
                  <Text style={styles.mutedLine}>No line items added.</Text>
                </View>
              ) : (
                items.map((item, idx) => (
                  <View
                    key={item.id || `${idx}-${item.name}`}
                    style={
                      idx === items.length - 1
                        ? [styles.tableRow, styles.tableRowLast]
                        : styles.tableRow
                    }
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
                    <View
                      style={{ width: colWidths.rate, paddingHorizontal: 3 }}
                    >
                      <Text style={[styles.cellText, styles.rightAlign]}>
                        {formatINR(item.unit_price_paise)}
                      </Text>
                    </View>
                    {showGstColumns ? (
                      <>
                        <View
                          style={{
                            width: colWidths.taxable,
                            paddingHorizontal: 3,
                          }}
                        >
                          <Text style={[styles.cellText, styles.rightAlign]}>
                            {formatINR(item.taxable_paise)}
                          </Text>
                        </View>
                        <View
                          style={{ width: colWidths.gst, paddingHorizontal: 3 }}
                        >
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
          </View>

          {/* Totals Band */}
          <View style={styles.totalsBand} wrap={false}>
            <View style={styles.totalsCol}>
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
                <Text style={balanceValueStyle}>
                  {formatINR(balanceDuePaise)}
                </Text>
              </View>

              <Text style={styles.wordsLine}>
                <Text style={styles.wordsPrefix}>In words: </Text>
                {formatINRWords(invoice.total_paise)}
              </Text>
            </View>
          </View>

          {/* Footer: Payment Details, Notes, Terms & Authorised Signatory */}
          <View style={styles.footerSection} wrap={false}>
            {hasPaymentDetails(effectivePaymentInfo) && effectivePaymentInfo ? (
              <View style={styles.detailBlock}>
                <Text style={styles.detailHeading}>Payment Details</Text>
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
              <View style={styles.detailBlock}>
                <Text style={styles.detailHeading}>Notes</Text>
                <Text style={styles.detailText}>{invoice.notes}</Text>
              </View>
            ) : null}

            {invoice.terms ? (
              <View style={styles.detailBlock}>
                <Text style={styles.detailHeading}>Terms & Conditions</Text>
                <Text style={styles.detailText}>{invoice.terms}</Text>
              </View>
            ) : null}

            <View style={styles.signatoryRow}>
              <Text style={styles.cardBrandingText}>
                {showBranding ? "Generated with HisaabPro" : ""}
              </Text>
              <View style={styles.signatoryBox}>
                <Text style={styles.signatoryTitle}>
                  For {business.business_name}
                </Text>
                {resolvedSignature ? (
                  // eslint-disable-next-line jsx-a11y/alt-text
                  <Image src={resolvedSignature} style={styles.signatureImage} />
                ) : (
                  <View style={styles.signatureSpacer} />
                )}
                <Text style={styles.signatorySub}>Authorised Signatory</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Free Tier Diagonal Watermark (fixed on every page, rendered above card background) */}
        {showBranding ? (
          <View style={styles.watermarkLayer} fixed>
            <Text style={styles.watermarkText}>HISAABPRO</Text>
          </View>
        ) : null}

        {/* Fixed Page Footer */}
        <View style={styles.pageFooter} fixed>
          <Text>
            {business.business_name} • {displayInvoiceNumber}
          </Text>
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
