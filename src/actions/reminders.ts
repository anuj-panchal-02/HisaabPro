"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireBusiness } from "@/lib/workspace";
import type { ReminderLogRow, ReminderType } from "@/types/database";

const logReminderInitiatedSchema = z.object({
  invoiceId: z.string().uuid("Invalid invoice identifier."),
  reminderType: z.enum([
    "invoice_share",
    "gentle",
    "due_today",
    "overdue",
    "final_notice",
  ]),
  messagePreview: z
    .string()
    .trim()
    .min(1, "Message preview cannot be empty.")
    .max(4000, "Message preview is too long."),
});

export interface LogReminderInitiatedInput {
  invoiceId: string;
  reminderType: ReminderType;
  messagePreview: string;
}

export interface LogReminderActionResult {
  success: boolean;
  reminderLog?: ReminderLogRow;
  error?: string;
}

/**
 * Logs when a user opens WhatsApp click-to-chat for a finalized invoice.
 * Records only `status = 'initiated'` (never delivery or read receipts).
 */
export async function logReminderInitiatedAction(
  input: LogReminderInitiatedInput,
): Promise<LogReminderActionResult> {
  const business = await requireBusiness();

  const parsed = logReminderInitiatedSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return {
      success: false,
      error: firstIssue ?? "Invalid reminder log input.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      error: "You must be signed in to log a reminder.",
    };
  }

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("id, status")
    .eq("id", parsed.data.invoiceId)
    .eq("business_id", business.id)
    .maybeSingle();

  if (invoiceError || !invoice) {
    return {
      success: false,
      error: "Invoice not found.",
    };
  }

  if (invoice.status === "draft") {
    return {
      success: false,
      error:
        "Draft invoices must be finalized before logging WhatsApp messages.",
    };
  }

  const { data: reminderLog, error: insertError } = await supabase
    .from("reminder_logs")
    .insert({
      business_id: business.id,
      invoice_id: invoice.id,
      reminder_type: parsed.data.reminderType,
      channel: "whatsapp",
      message_preview: parsed.data.messagePreview,
      initiated_by: user.id,
      status: "initiated",
    })
    .select("*")
    .single();

  if (insertError || !reminderLog) {
    return {
      success: false,
      error: "Unable to log WhatsApp initiation. Please try again.",
    };
  }

  revalidatePath(`/invoices/${invoice.id}`);
  return {
    success: true,
    reminderLog,
  };
}
