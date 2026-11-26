import { formatINR, normalizeIndianPhone } from "@/lib/format";
import type { ReminderType } from "@/types/database";

export type ReminderTemplateType = Exclude<ReminderType, "invoice_share">;

export interface InvoiceShareMessageInput {
  customerName: string;
  businessName: string;
  invoiceNumber: string;
  totalPaise: number;
  dueDateLabel: string;
  shareUrl: string;
}

export interface ReminderMessageInput {
  template: ReminderTemplateType;
  customerName: string;
  businessName: string;
  invoiceNumber: string;
  totalPaise: number;
  outstandingPaise: number;
  dueDateLabel: string;
  shareUrl: string;
}

export const REMINDER_TEMPLATE_OPTIONS: ReadonlyArray<{
  value: ReminderTemplateType;
  label: string;
  description: string;
}> = [
  {
    value: "gentle",
    label: "Upcoming / Gentle",
    description: "Polite reminder before the invoice due date",
  },
  {
    value: "due_today",
    label: "Due Today",
    description: "Friendly nudge on the day payment is due",
  },
  {
    value: "overdue",
    label: "Overdue",
    description: "Clear follow-up after the due date has passed",
  },
  {
    value: "final_notice",
    label: "Second Follow-up",
    description: "Firm follow-up for pending overdue invoices",
  },
];

export const REMINDER_TYPE_LABELS: Record<ReminderType, string> = {
  invoice_share: "Invoice Share",
  gentle: "Upcoming / Gentle",
  due_today: "Due Today",
  overdue: "Overdue",
  final_notice: "Second Follow-up",
};

const REMINDER_BODY_BY_TEMPLATE: Record<
  ReminderTemplateType,
  (ctx: {
    invoiceNumber: string;
    businessName: string;
    outstandingFormatted: string;
    totalLine: string;
    dueDateLabel: string;
  }) => string
> = {
  gentle: ({
    invoiceNumber,
    businessName,
    outstandingFormatted,
    totalLine,
    dueDateLabel,
  }) =>
    `This is a gentle reminder regarding upcoming invoice ${invoiceNumber} from ${businessName}.\n` +
    `Balance Due: ${outstandingFormatted}${totalLine}\n` +
    `Due Date: ${dueDateLabel}\n\n` +
    `Please let us know if you need any assistance.`,

  due_today: ({
    invoiceNumber,
    businessName,
    outstandingFormatted,
    totalLine,
    dueDateLabel,
  }) =>
    `Friendly reminder that invoice ${invoiceNumber} from ${businessName} is due today (${dueDateLabel}).\n` +
    `Balance Due: ${outstandingFormatted}${totalLine}\n\n` +
    `Kindly arrange the payment at your convenience.`,

  overdue: ({
    invoiceNumber,
    businessName,
    outstandingFormatted,
    totalLine,
    dueDateLabel,
  }) =>
    `Invoice ${invoiceNumber} from ${businessName} was due on ${dueDateLabel} and is currently overdue.\n` +
    `Outstanding Balance: ${outstandingFormatted}${totalLine}\n\n` +
    `We would appreciate your prompt payment or an update on the transfer.`,

  final_notice: ({
    invoiceNumber,
    businessName,
    outstandingFormatted,
    totalLine,
    dueDateLabel,
  }) =>
    `Following up again on overdue invoice ${invoiceNumber} from ${businessName} (due ${dueDateLabel}), which remains pending.\n` +
    `Outstanding Balance: ${outstandingFormatted}${totalLine}\n\n` +
    `Please settle the pending balance at the earliest or share a payment confirmation.`,
};

function resolveRecipientName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : "Customer";
}

function resolveBusinessName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : "Our Business";
}

function buildShareLinkSection(shareUrl: string, heading: string): string {
  const trimmed = shareUrl.trim();
  return trimmed.length > 0 ? `\n\n${heading}\n${trimmed}` : "";
}

/**
 * Builds a WhatsApp-ready message for sharing a finalized invoice and its public link.
 */
export function buildInvoiceShareMessage(
  input: InvoiceShareMessageInput,
): string {
  const recipient = resolveRecipientName(input.customerName);
  const business = resolveBusinessName(input.businessName);
  const totalFormatted = formatINR(input.totalPaise);
  const shareSection = buildShareLinkSection(
    input.shareUrl,
    "View invoice & payment details:",
  );

  return (
    `Hi ${recipient},\n\n` +
    `Please find invoice ${input.invoiceNumber} from ${business} for ${totalFormatted}.\n` +
    `Due Date: ${input.dueDateLabel}` +
    shareSection +
    `\n\nThank you for your business!\n- ${business}`
  );
}

/**
 * Builds a prefilled WhatsApp payment reminder message for one of the 4 supported templates.
 */
export function buildReminderMessage(input: ReminderMessageInput): string {
  const recipient = resolveRecipientName(input.customerName);
  const business = resolveBusinessName(input.businessName);
  const outstandingFormatted = formatINR(input.outstandingPaise);
  const totalLine =
    input.outstandingPaise !== input.totalPaise
      ? ` (Invoice Total: ${formatINR(input.totalPaise)})`
      : "";
  const bodyBuilder = REMINDER_BODY_BY_TEMPLATE[input.template];
  const shareSection = buildShareLinkSection(
    input.shareUrl,
    "View invoice & payment details:",
  );

  return (
    `Hi ${recipient},\n\n` +
    bodyBuilder({
      invoiceNumber: input.invoiceNumber,
      businessName: business,
      outstandingFormatted,
      totalLine,
      dueDateLabel: input.dueDateLabel,
    }) +
    shareSection +
    `\n\nThank you,\n- ${business}`
  );
}

/**
 * Builds an official `https://wa.me/{phone}?text=...` click-to-chat URL.
 * Returns `null` when the phone number is missing or fails normalization.
 */
export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message: string,
): string | null {
  if (!phone) {
    return null;
  }

  const normalized = normalizeIndianPhone(phone);
  if (!normalized) {
    return null;
  }

  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
