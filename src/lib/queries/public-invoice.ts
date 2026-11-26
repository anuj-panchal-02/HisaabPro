import { createClient } from "@/lib/supabase/server";
import type { PublicInvoice } from "@/types/database";

/**
 * Fetches a finalized or cancelled invoice by its public `share_token` using
 * the `get_public_invoice` SECURITY DEFINER RPC. Returns `null` for empty,
 * invalid, unknown, or draft tokens.
 */
export async function getPublicInvoiceByToken(
  token: string,
): Promise<PublicInvoice | null> {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_invoice", {
    p_token: trimmed,
  });

  if (error) {
    throw new Error(`Failed to load shared invoice: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return Array.isArray(data.items) ? data : { ...data, items: [] };
}
