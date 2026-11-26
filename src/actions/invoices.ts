"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { calculateInvoiceTotals } from "@/lib/billing/calculations";
import { getTodayIstDate } from "@/lib/billing/status";
import {
  finalizeInvoiceSchema,
  invoiceFormSchema,
  type InvoiceFormInput,
} from "@/lib/schemas/invoice";
import { createClient } from "@/lib/supabase/server";
import { requireBusiness } from "@/lib/workspace";
import type { Business, InvoiceRow } from "@/types/database";

export interface InvoiceActionResult {
  success: boolean;
  invoiceId?: string;
  invoice?: InvoiceRow;
  shareToken?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

const uuidSchema = z.string().uuid();

const DAY_MS = 24 * 60 * 60 * 1000;

function buildFieldErrorResult(
  fieldErrors: Record<string, string[] | undefined>,
  fallbackMessage: string,
): InvoiceActionResult {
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

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day) + Math.max(0, days) * DAY_MS;
  return new Date(utc).toISOString().slice(0, 10);
}

function computeDateDeltaDays(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round((endUtc - startUtc) / DAY_MS));
}

function revalidateInvoicePaths(invoiceId?: string): void {
  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  revalidatePath("/customers");
  if (invoiceId) {
    revalidatePath(`/invoices/${invoiceId}`);
    revalidatePath(`/invoices/${invoiceId}/edit`);
  }
}

async function persistDraftForBusiness(
  business: Business,
  data: InvoiceFormInput,
  invoiceId?: string,
): Promise<InvoiceActionResult> {
  if (invoiceId !== undefined && !uuidSchema.safeParse(invoiceId).success) {
    return {
      success: false,
      error: "Invalid invoice identifier.",
    };
  }

  const supabase = await createClient();
  const normalizedCustomerId = normalizeOptionalText(data.customer_id);

  if (normalizedCustomerId) {
    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id")
      .eq("id", normalizedCustomerId)
      .eq("business_id", business.id)
      .maybeSingle();

    if (customerError) {
      return {
        success: false,
        error: "Unable to verify selected customer.",
      };
    }

    if (!customer) {
      return {
        success: false,
        error: "Selected customer does not belong to your workspace.",
      };
    }
  }

  const totals = calculateInvoiceTotals(
    data.items.map((item) => ({
      quantity: item.quantity,
      unitPricePaise: item.unit_price_paise,
      discountPaise: item.discount_paise,
      taxRateBps: item.tax_rate_bps,
    })),
    data.tax_type,
    data.discount_paise,
    data.additional_charges_paise,
  );

  const invoicePayload = {
    customer_id: normalizedCustomerId,
    invoice_number: null as string | null,
    reference_number: normalizeOptionalText(data.reference_number),
    invoice_date: data.invoice_date,
    due_date: data.due_date,
    tax_type: data.tax_type,
    subtotal_paise: totals.subtotalPaise,
    discount_paise: totals.discountPaise,
    additional_charges_paise: totals.additionalChargesPaise,
    tax_paise: totals.taxPaise,
    cgst_paise: totals.cgstPaise,
    sgst_paise: totals.sgstPaise,
    igst_paise: totals.igstPaise,
    total_paise: totals.totalPaise,
    amount_paid_paise: 0,
    outstanding_paise: totals.totalPaise,
    notes: normalizeOptionalText(data.notes),
    terms: normalizeOptionalText(data.terms),
    status: "draft" as const,
  };

  let savedInvoice: InvoiceRow;

  if (invoiceId) {
    const { data: existing, error: fetchError } = await supabase
      .from("invoices")
      .select("id, status")
      .eq("id", invoiceId)
      .eq("business_id", business.id)
      .maybeSingle();

    if (fetchError) {
      return {
        success: false,
        error: "Unable to load invoice for editing.",
      };
    }

    if (!existing) {
      return {
        success: false,
        error: "Invoice not found.",
      };
    }

    if (existing.status !== "draft") {
      return {
        success: false,
        error: "Finalized or cancelled invoices cannot be edited.",
      };
    }

    const { data: updated, error: updateError } = await supabase
      .from("invoices")
      .update(invoicePayload)
      .eq("id", invoiceId)
      .eq("business_id", business.id)
      .eq("status", "draft")
      .select("*")
      .single();

    if (updateError || !updated) {
      return {
        success: false,
        error: "Unable to update draft invoice. Please try again.",
      };
    }

    const { error: deleteItemsError } = await supabase
      .from("invoice_items")
      .delete()
      .eq("invoice_id", invoiceId);

    if (deleteItemsError) {
      return {
        success: false,
        error: "Unable to replace invoice line items. Please try again.",
      };
    }

    savedInvoice = updated;
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("invoices")
      .insert({
        business_id: business.id,
        ...invoicePayload,
      })
      .select("*")
      .single();

    if (insertError || !inserted) {
      return {
        success: false,
        error: "Unable to create draft invoice. Please try again.",
      };
    }

    savedInvoice = inserted;
  }

  const itemsPayload = data.items.map((item, index) => {
    const calc = totals.items[index];
    return {
      invoice_id: savedInvoice.id,
      sort_order: index,
      name: item.name.trim(),
      description: normalizeOptionalText(item.description),
      quantity: item.quantity,
      unit_price_paise: item.unit_price_paise,
      discount_paise: calc.discountPaise,
      taxable_paise: calc.taxablePaise,
      tax_rate_bps: calc.taxRateBps,
      tax_paise: calc.taxPaise,
      line_total_paise: calc.lineTotalPaise,
    };
  });

  const { error: itemsInsertError } = await supabase
    .from("invoice_items")
    .insert(itemsPayload);

  if (itemsInsertError) {
    if (!invoiceId) {
      await supabase
        .from("invoices")
        .delete()
        .eq("id", savedInvoice.id)
        .eq("business_id", business.id);
    }

    return {
      success: false,
      error: "Unable to save invoice line items. Please try again.",
    };
  }

  revalidateInvoicePaths(savedInvoice.id);
  return {
    success: true,
    invoiceId: savedInvoice.id,
    invoice: savedInvoice,
  };
}

/**
 * Validates and saves a draft invoice with server-side integer-paise recalculation.
 * Rejects editing non-draft invoices.
 */
export async function saveDraftInvoice(
  input: InvoiceFormInput,
  invoiceId?: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  const parsed = invoiceFormSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted invoice fields and try again.",
    );
  }

  return persistDraftForBusiness(business, parsed.data, invoiceId);
}

/**
 * Saves/updates a draft invoice and atomically finalizes it via `finalize_invoice` RPC
 * to assign a sequential invoice number, freeze snapshots, and generate a share token.
 */
export async function finalizeInvoiceAction(
  input: InvoiceFormInput,
  invoiceId?: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  const parsed = finalizeInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Select a customer and at least one valid line item before finalizing.",
    );
  }

  const draftResult = await persistDraftForBusiness(
    business,
    parsed.data,
    invoiceId,
  );
  if (!draftResult.success || !draftResult.invoiceId) {
    return draftResult;
  }

  const supabase = await createClient();
  const { data: finalized, error: rpcError } = await supabase.rpc(
    "finalize_invoice",
    {
      p_invoice_id: draftResult.invoiceId,
    },
  );

  if (rpcError || !finalized) {
    return {
      success: false,
      invoiceId: draftResult.invoiceId,
      error: rpcError?.message || "Unable to finalize invoice. Please try again.",
    };
  }

  revalidateInvoicePaths(draftResult.invoiceId);
  return {
    success: true,
    invoiceId: draftResult.invoiceId,
    invoice: finalized,
  };
}

/**
 * Finalizes an existing persisted draft invoice directly from its detail page.
 */
export async function finalizeDraftByIdAction(
  invoiceId: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(invoiceId).success) {
    return {
      success: false,
      error: "Invalid invoice identifier.",
    };
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from("invoices")
    .select("id, status, customer_id")
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .maybeSingle();

  if (fetchError || !existing) {
    return {
      success: false,
      error: "Invoice not found.",
    };
  }

  if (existing.status !== "draft") {
    return {
      success: false,
      error: "Only draft invoices can be finalized.",
    };
  }

  if (!existing.customer_id) {
    return {
      success: false,
      error: "Please edit this draft and select a customer before finalizing.",
    };
  }

  const { data: finalized, error: rpcError } = await supabase.rpc(
    "finalize_invoice",
    {
      p_invoice_id: invoiceId,
    },
  );

  if (rpcError || !finalized) {
    return {
      success: false,
      error: rpcError?.message || "Unable to finalize invoice.",
    };
  }

  revalidateInvoicePaths(invoiceId);
  return {
    success: true,
    invoiceId,
    invoice: finalized,
  };
}

/**
 * Creates a new draft copy of an existing invoice with today's IST invoice_date.
 */
export async function duplicateInvoiceAction(
  invoiceId: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(invoiceId).success) {
    return {
      success: false,
      error: "Invalid invoice identifier.",
    };
  }

  const supabase = await createClient();

  const { data: source, error: sourceError } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .maybeSingle();

  if (sourceError || !source) {
    return {
      success: false,
      error: "Invoice not found.",
    };
  }

  const { data: sourceItems, error: itemsError } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", source.id)
    .order("sort_order", { ascending: true });

  if (itemsError) {
    return {
      success: false,
      error: "Unable to load invoice line items for duplication.",
    };
  }

  const items = sourceItems ?? [];
  const todayIst = getTodayIstDate();
  const deltaDays = computeDateDeltaDays(source.invoice_date, source.due_date);
  const newDueDate = addDaysToIsoDate(todayIst, deltaDays);

  const totals = calculateInvoiceTotals(
    items.map((item) => ({
      quantity: item.quantity,
      unitPricePaise: item.unit_price_paise,
      discountPaise: item.discount_paise,
      taxRateBps: item.tax_rate_bps,
    })),
    source.tax_type,
    source.discount_paise,
    source.additional_charges_paise,
  );

  const { data: duplicated, error: insertError } = await supabase
    .from("invoices")
    .insert({
      business_id: business.id,
      customer_id: source.customer_id,
      invoice_number: null,
      reference_number: source.reference_number,
      invoice_date: todayIst,
      due_date: newDueDate,
      tax_type: source.tax_type,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      additional_charges_paise: totals.additionalChargesPaise,
      tax_paise: totals.taxPaise,
      cgst_paise: totals.cgstPaise,
      sgst_paise: totals.sgstPaise,
      igst_paise: totals.igstPaise,
      total_paise: totals.totalPaise,
      amount_paid_paise: 0,
      outstanding_paise: totals.totalPaise,
      notes: source.notes,
      terms: source.terms,
      status: "draft",
      share_token: null,
      business_snapshot: null,
      customer_snapshot: null,
      finalized_at: null,
      cancelled_at: null,
    })
    .select("*")
    .single();

  if (insertError || !duplicated) {
    return {
      success: false,
      error: "Unable to duplicate invoice. Please try again.",
    };
  }

  if (items.length > 0) {
    const newItems = items.map((item, index) => {
      const calc = totals.items[index];
      return {
        invoice_id: duplicated.id,
        sort_order: index,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unit_price_paise: item.unit_price_paise,
        discount_paise: calc.discountPaise,
        taxable_paise: calc.taxablePaise,
        tax_rate_bps: calc.taxRateBps,
        tax_paise: calc.taxPaise,
        line_total_paise: calc.lineTotalPaise,
      };
    });

    const { error: itemsInsertError } = await supabase
      .from("invoice_items")
      .insert(newItems);

    if (itemsInsertError) {
      await supabase
        .from("invoices")
        .delete()
        .eq("id", duplicated.id)
        .eq("business_id", business.id);

      return {
        success: false,
        error: "Unable to copy invoice line items. Please try again.",
      };
    }
  }

  revalidateInvoicePaths(duplicated.id);
  return {
    success: true,
    invoiceId: duplicated.id,
    invoice: duplicated,
  };
}

/**
 * Cancels a finalized invoice only if it has zero valid payments.
 */
export async function cancelInvoiceAction(
  invoiceId: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(invoiceId).success) {
    return {
      success: false,
      error: "Invalid invoice identifier.",
    };
  }

  const supabase = await createClient();

  const { data: existing, error: fetchError } = await supabase
    .from("invoices")
    .select("id, status, amount_paid_paise")
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .maybeSingle();

  if (fetchError || !existing) {
    return {
      success: false,
      error: "Invoice not found.",
    };
  }

  if (existing.status === "draft") {
    return {
      success: false,
      error: "Draft invoices cannot be cancelled. Delete the draft instead.",
    };
  }

  if (existing.status === "cancelled") {
    return {
      success: false,
      error: "This invoice is already cancelled.",
    };
  }

  if (existing.amount_paid_paise > 0) {
    return {
      success: false,
      error: "Reverse recorded payments before cancelling this invoice",
    };
  }

  const { count: validPaymentCount, error: paymentCheckError } = await supabase
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("invoice_id", invoiceId)
    .eq("business_id", business.id)
    .eq("status", "valid");

  if (paymentCheckError) {
    return {
      success: false,
      error: "Unable to verify payment status before cancelling.",
    };
  }

  if ((validPaymentCount ?? 0) > 0) {
    return {
      success: false,
      error: "Reverse recorded payments before cancelling this invoice",
    };
  }

  const { data: cancelled, error: updateError } = await supabase
    .from("invoices")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
    })
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .select("*")
    .single();

  if (updateError || !cancelled) {
    return {
      success: false,
      error: "Unable to cancel invoice. Please try again.",
    };
  }

  revalidateInvoicePaths(invoiceId);
  return {
    success: true,
    invoiceId,
    invoice: cancelled,
  };
}

/**
 * Deletes a draft invoice owned by the current business.
 */
export async function deleteDraftInvoiceAction(
  invoiceId: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(invoiceId).success) {
    return {
      success: false,
      error: "Invalid invoice identifier.",
    };
  }

  const supabase = await createClient();

  const { data: existing, error: fetchError } = await supabase
    .from("invoices")
    .select("id, status")
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .maybeSingle();

  if (fetchError || !existing) {
    return {
      success: false,
      error: "Invoice not found.",
    };
  }

  if (existing.status !== "draft") {
    return {
      success: false,
      error: "Only draft invoices can be deleted.",
    };
  }

  const { error: deleteError } = await supabase
    .from("invoices")
    .delete()
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .eq("status", "draft");

  if (deleteError) {
    return {
      success: false,
      error: "Unable to delete draft invoice. Please try again.",
    };
  }

  revalidateInvoicePaths(invoiceId);
  return {
    success: true,
    invoiceId,
  };
}

/**
 * Generates a new 48-hex-character public share token for a non-draft invoice,
 * revoking the previous `/i/[token]` link immediately.
 */
export async function regenerateShareTokenAction(
  invoiceId: string,
): Promise<InvoiceActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(invoiceId).success) {
    return {
      success: false,
      error: "Invalid invoice identifier.",
    };
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from("invoices")
    .select("id, status, share_token")
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .maybeSingle();

  if (fetchError || !existing) {
    return {
      success: false,
      error: "Invoice not found.",
    };
  }

  if (existing.status === "draft") {
    return {
      success: false,
      error:
        "Draft invoices do not have a public share link. Finalize the invoice first.",
    };
  }

  const nextToken = randomBytes(24).toString("hex");

  const { data: updated, error: updateError } = await supabase
    .from("invoices")
    .update({ share_token: nextToken })
    .eq("id", invoiceId)
    .eq("business_id", business.id)
    .neq("status", "draft")
    .select("*")
    .single();

  if (updateError || !updated) {
    return {
      success: false,
      error: "Unable to regenerate share link. Please try again.",
    };
  }

  revalidateInvoicePaths(invoiceId);
  if (existing.share_token) {
    revalidatePath(`/i/${existing.share_token}`);
  }
  revalidatePath(`/i/${nextToken}`);

  return {
    success: true,
    invoiceId,
    invoice: updated,
    shareToken: updated.share_token ?? nextToken,
  };
}
