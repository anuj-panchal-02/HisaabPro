"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  customerSchema,
  normalizeCustomerPayload,
  type CustomerInput,
} from "@/lib/schemas/customer";
import { createClient } from "@/lib/supabase/server";
import { requireBusiness } from "@/lib/workspace";
import type { Customer } from "@/types/database";

export interface CustomerActionResult {
  success: boolean;
  customer?: Customer;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

const uuidSchema = z.string().uuid();

function buildFieldErrorResult(
  fieldErrors: Record<string, string[] | undefined>,
  fallbackMessage: string,
): CustomerActionResult {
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

function revalidateCustomerPaths(customerId?: string): void {
  revalidatePath("/customers");
  revalidatePath("/dashboard");
  if (customerId) {
    revalidatePath(`/customers/${customerId}`);
  }
}

/**
 * Creates a new customer record scoped to the authenticated user's business.
 */
export async function createCustomer(
  input: CustomerInput,
): Promise<CustomerActionResult> {
  const business = await requireBusiness();

  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted customer fields and try again.",
    );
  }

  const payload = normalizeCustomerPayload(parsed.data);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("customers")
    .insert({
      business_id: business.id,
      ...payload,
    })
    .select("*")
    .single();

  if (error || !data) {
    return {
      success: false,
      error: "Unable to create customer. Please try again.",
    };
  }

  revalidateCustomerPaths(data.id);
  return {
    success: true,
    customer: data,
  };
}

/**
 * Updates an existing customer record belonging to the authenticated user's business.
 */
export async function updateCustomer(
  id: string,
  input: CustomerInput,
): Promise<CustomerActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(id).success) {
    return {
      success: false,
      error: "Invalid customer identifier.",
    };
  }

  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted customer fields and try again.",
    );
  }

  const payload = normalizeCustomerPayload(parsed.data);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("customers")
    .update(payload)
    .eq("id", id)
    .eq("business_id", business.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: "Unable to update customer. Please try again.",
    };
  }

  if (!data) {
    return {
      success: false,
      error: "Customer not found.",
    };
  }

  revalidateCustomerPaths(id);
  return {
    success: true,
    customer: data,
  };
}

async function setCustomerArchiveTimestamp(
  id: string,
  archivedAt: string | null,
  actionLabel: "archive" | "restore",
): Promise<CustomerActionResult> {
  const business = await requireBusiness();

  if (!uuidSchema.safeParse(id).success) {
    return {
      success: false,
      error: "Invalid customer identifier.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ archived_at: archivedAt })
    .eq("id", id)
    .eq("business_id", business.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: `Unable to ${actionLabel} customer. Please try again.`,
    };
  }

  if (!data) {
    return {
      success: false,
      error: "Customer not found.",
    };
  }

  revalidateCustomerPaths(id);
  return {
    success: true,
    customer: data,
  };
}

/**
 * Soft-archives a customer by setting `archived_at` (never hard-deletes historical billing records).
 */
export async function archiveCustomer(id: string): Promise<CustomerActionResult> {
  return setCustomerArchiveTimestamp(id, new Date().toISOString(), "archive");
}

/**
 * Restores an archived customer back to active status by clearing `archived_at`.
 */
export async function restoreCustomer(id: string): Promise<CustomerActionResult> {
  return setCustomerArchiveTimestamp(id, null, "restore");
}
