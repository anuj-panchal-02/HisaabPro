"use server";

import { revalidatePath } from "next/cache";
import {
  recordPaymentSchema,
  reversePaymentSchema,
  type RecordPaymentInput,
  type ReversePaymentInput,
} from "@/lib/schemas/payment";
import { createClient } from "@/lib/supabase/server";
import { requireBusiness } from "@/lib/workspace";
import type { PaymentRow } from "@/types/database";

export interface PaymentActionResult {
  success: boolean;
  payment?: PaymentRow;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

function buildFieldErrorResult(
  fieldErrors: Record<string, string[] | undefined>,
  fallbackMessage: string,
): PaymentActionResult {
  const cleaned: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(fieldErrors)) {
    if (messages && messages.length > 0) {
      cleaned[key] = messages;
    }
  }

  return {
    success: false,
    error: Object.values(cleaned)[0]?.[0] ?? fallbackMessage,
    fieldErrors: cleaned,
  };
}

function normalizeOptionalText(value: string | undefined | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function revalidatePaymentPaths(invoiceId?: string | null): void {
  revalidatePath("/invoices");
  if (invoiceId) {
    revalidatePath(`/invoices/${invoiceId}`);
  }
  revalidatePath("/payments");
  revalidatePath("/dashboard");
  revalidatePath("/customers");
}

function mapRecordPaymentError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();

  if (lower.includes("unauthorized")) {
    return "You must be signed in to record a payment.";
  }
  if (lower.includes("invoice not found")) {
    return "Invoice not found or access denied.";
  }
  if (lower.includes("cannot record payment for invoice with status")) {
    if (lower.includes("draft")) {
      return "Draft invoices must be finalized before recording payments.";
    }
    if (lower.includes("paid")) {
      return "This invoice is already fully paid.";
    }
    if (lower.includes("cancelled")) {
      return "Cannot record payment on a cancelled invoice.";
    }
    return "Payments cannot be recorded for this invoice status.";
  }
  if (lower.includes("greater than zero")) {
    return "Payment amount must be greater than ₹0.00.";
  }
  if (lower.includes("exceeds outstanding balance")) {
    return "Payment amount cannot exceed the remaining outstanding balance.";
  }

  return "Unable to record payment. Please try again.";
}

function mapReversePaymentError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();

  if (lower.includes("unauthorized")) {
    return "You must be signed in to reverse a payment.";
  }
  if (lower.includes("reversal reason is required")) {
    return "Please enter a reason for reversing this payment.";
  }
  if (lower.includes("payment not found")) {
    return "Payment not found or access denied.";
  }
  if (lower.includes("only valid payments can be reversed")) {
    return "This payment has already been reversed.";
  }
  if (lower.includes("associated invoice not found")) {
    return "Associated invoice could not be found.";
  }

  return "Unable to reverse payment. Please try again.";
}

/**
 * Records a payment against an unpaid or partially paid invoice via the atomic
 * `record_payment` Supabase RPC and revalidates all affected ledger routes.
 */
export async function recordPaymentAction(
  input: RecordPaymentInput,
): Promise<PaymentActionResult> {
  await requireBusiness();

  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please check the payment details and try again.",
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_payment", {
    p_invoice_id: parsed.data.invoice_id,
    p_amount_paise: parsed.data.amount_paise,
    p_payment_method: parsed.data.payment_method,
    p_payment_date: parsed.data.payment_date,
    p_transaction_reference: normalizeOptionalText(
      parsed.data.transaction_reference,
    ),
    p_notes: normalizeOptionalText(parsed.data.notes),
  });

  if (error || !data) {
    return {
      success: false,
      error: mapRecordPaymentError(error?.message ?? ""),
    };
  }

  revalidatePaymentPaths(data.invoice_id);
  return {
    success: true,
    payment: data,
  };
}

/**
 * Reverses a valid payment with an audit-trail reason via the atomic
 * `reverse_payment` Supabase RPC and recalculates invoice balances.
 */
export async function reversePaymentAction(
  input: ReversePaymentInput,
): Promise<PaymentActionResult> {
  await requireBusiness();

  const parsed = reversePaymentSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please enter a valid reversal reason.",
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reverse_payment", {
    p_payment_id: parsed.data.payment_id,
    p_reason: parsed.data.reason,
  });

  if (error || !data) {
    return {
      success: false,
      error: mapReversePaymentError(error?.message ?? ""),
    };
  }

  revalidatePaymentPaths(data.invoice_id);
  return {
    success: true,
    payment: data,
  };
}
