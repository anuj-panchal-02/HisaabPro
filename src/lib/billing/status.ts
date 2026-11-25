import type {
  EffectiveInvoiceStatus,
  InvoiceStatus,
} from "@/types/database";

const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Returns the calendar date in Asia/Kolkata (IST) formatted as YYYY-MM-DD.
 */
export function getTodayIstDate(now: Date = new Date()): string {
  const parts = IST_DATE_FORMATTER.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Failed to format IST date");
  }

  return `${year}-${month}-${day}`;
}

/**
 * Derives the effective invoice status using IST due-date comparison.
 * Draft and cancelled invoices never transition to paid or overdue dynamically.
 */
export function deriveEffectiveStatus(
  invoice: {
    status: InvoiceStatus | EffectiveInvoiceStatus;
    due_date: string;
    outstanding_paise: number;
  },
  todayIst: string = getTodayIstDate()
): EffectiveInvoiceStatus {
  if (invoice.status === "draft") {
    return "draft";
  }

  if (invoice.status === "cancelled") {
    return "cancelled";
  }

  if (invoice.status === "paid" || invoice.outstanding_paise <= 0) {
    return "paid";
  }

  if (
    (invoice.status === "sent" ||
      invoice.status === "partially_paid" ||
      invoice.status === "overdue") &&
    invoice.due_date < todayIst &&
    invoice.outstanding_paise > 0
  ) {
    return "overdue";
  }

  if (invoice.status === "partially_paid") {
    return "partially_paid";
  }

  return "sent";
}
