import { z } from "zod";
import { rupeesToPaise } from "@/lib/format";
import type { PaymentMethod } from "@/types/database";

export const PAYMENT_METHODS = [
  "upi",
  "bank_transfer",
  "cash",
  "cheque",
  "card",
  "other",
] as const satisfies readonly PaymentMethod[];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  cheque: "Cheque",
  card: "Card",
  other: "Other",
};

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a `YYYY-MM-DD` string corresponds to a real calendar date.
 */
function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day
  );
}

/**
 * Parses a rupee input string (e.g. "1,234.50" or "₹500") into integer paise.
 * Returns `null` when the string is empty or cannot be parsed cleanly.
 */
export function parsePaymentRupeesToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  try {
    return rupeesToPaise(trimmed);
  } catch {
    return null;
  }
}

export const recordPaymentSchema = z.object({
  invoice_id: z.string().uuid("Please select a valid invoice"),
  amount_paise: z
    .number({ error: "Payment amount must be a valid amount" })
    .int("Payment amount must be in integer paise")
    .positive("Payment amount must be greater than ₹0.00")
    .max(1_000_000_000_00, "Payment amount is too large"),
  payment_method: z.enum(PAYMENT_METHODS, {
    error: "Please select a valid payment method",
  }),
  payment_date: z
    .string()
    .regex(ISO_DATE_REGEX, "Payment date must be in YYYY-MM-DD format")
    .refine(isValidIsoCalendarDate, "Please enter a valid payment date"),
  transaction_reference: z
    .string()
    .trim()
    .max(120, "Transaction reference must be 120 characters or fewer")
    .optional(),
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer")
    .optional(),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const reversePaymentSchema = z.object({
  payment_id: z.string().uuid("Invalid payment identifier"),
  reason: z
    .string()
    .trim()
    .min(3, "Reversal reason must be at least 3 characters")
    .max(500, "Reversal reason must be 500 characters or fewer"),
});

export type ReversePaymentInput = z.infer<typeof reversePaymentSchema>;
