import { createClient } from "@/lib/supabase/server";
import { ALLOWED_GST_RATE_BPS } from "@/lib/schemas/business";
import type {
  BusinessSettingsRow,
  InvoicePreferences,
  PaymentInformation,
  TaxPreferences,
  TaxType,
} from "@/types/database";

export interface ResolvedTaxPreferences {
  gst_enabled: boolean;
  default_tax_type: TaxType;
  default_tax_rate_bps: number;
}

export interface ResolvedInvoicePreferences {
  default_due_days: number;
  default_notes: string;
  default_terms: string;
  signature_url: string | null;
}

export interface ResolvedBusinessSettings {
  id: string | null;
  business_id: string;
  tax_preferences: ResolvedTaxPreferences;
  invoice_preferences: ResolvedInvoicePreferences;
  payment_information: PaymentInformation;
  created_at: string | null;
  updated_at: string | null;
}

export const DEFAULT_TAX_PREFERENCES: ResolvedTaxPreferences = {
  gst_enabled: true,
  default_tax_type: "cgst_sgst",
  default_tax_rate_bps: 1800,
};

export const DEFAULT_INVOICE_PREFERENCES: ResolvedInvoicePreferences = {
  default_due_days: 15,
  default_notes: "Thank you for your business!",
  default_terms: "Payment is due within 15 days from the invoice date.",
  signature_url: null,
};

const ALLOWED_TAX_TYPES = new Set<TaxType>(["none", "cgst_sgst", "igst"]);
const ALLOWED_RATE_SET = new Set<number>(ALLOWED_GST_RATE_BPS);

export function normalizeBusinessSettings(
  businessId: string,
  row: BusinessSettingsRow | null,
): ResolvedBusinessSettings {
  const rawTax: TaxPreferences = row?.tax_preferences ?? {};
  const gstEnabled =
    typeof rawTax.gst_enabled === "boolean"
      ? rawTax.gst_enabled
      : DEFAULT_TAX_PREFERENCES.gst_enabled;

  const rawTaxType = rawTax.default_tax_type;
  const resolvedTaxType: TaxType = !gstEnabled
    ? "none"
    : rawTaxType && ALLOWED_TAX_TYPES.has(rawTaxType)
      ? rawTaxType
      : DEFAULT_TAX_PREFERENCES.default_tax_type;

  const rawRate = rawTax.default_tax_rate_bps;
  const resolvedRateBps = !gstEnabled
    ? 0
    : typeof rawRate === "number" && ALLOWED_RATE_SET.has(rawRate)
      ? rawRate
      : DEFAULT_TAX_PREFERENCES.default_tax_rate_bps;

  const rawInvoice: InvoicePreferences = row?.invoice_preferences ?? {};
  const rawDueDays = rawInvoice.default_due_days;
  const resolvedDueDays =
    typeof rawDueDays === "number" &&
    Number.isInteger(rawDueDays) &&
    rawDueDays >= 1 &&
    rawDueDays <= 365
      ? rawDueDays
      : DEFAULT_INVOICE_PREFERENCES.default_due_days;

  const rawPayment: PaymentInformation = row?.payment_information ?? {};

  return {
    id: row?.id ?? null,
    business_id: businessId,
    tax_preferences: {
      gst_enabled: gstEnabled,
      default_tax_type: resolvedTaxType,
      default_tax_rate_bps: resolvedRateBps,
    },
    invoice_preferences: {
      default_due_days: resolvedDueDays,
      default_notes:
        typeof rawInvoice.default_notes === "string"
          ? rawInvoice.default_notes
          : DEFAULT_INVOICE_PREFERENCES.default_notes,
      default_terms:
        typeof rawInvoice.default_terms === "string"
          ? rawInvoice.default_terms
          : DEFAULT_INVOICE_PREFERENCES.default_terms,
      signature_url:
        typeof rawInvoice.signature_url === "string" &&
        rawInvoice.signature_url.trim().length > 0
          ? rawInvoice.signature_url.trim()
          : null,
    },
    payment_information: {
      upi_id: rawPayment.upi_id ?? "",
      upi_name: rawPayment.upi_name ?? "",
      bank_name: rawPayment.bank_name ?? "",
      account_holder: rawPayment.account_holder ?? "",
      account_number: rawPayment.account_number ?? "",
      ifsc_code: rawPayment.ifsc_code ?? "",
      branch: rawPayment.branch ?? "",
    },
    created_at: row?.created_at ?? null,
    updated_at: row?.updated_at ?? null,
  };
}

/**
 * Loads and normalizes `business_settings` for a workspace, falling back to safe defaults
 * for missing keys without mutating the database.
 */
export async function getBusinessSettings(
  businessId: string,
): Promise<ResolvedBusinessSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_settings")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load business settings: ${error.message}`);
  }

  return normalizeBusinessSettings(businessId, data ?? null);
}

/**
 * Loads the authenticated user's email address for the Account Settings subsection.
 */
export async function getAuthenticatedUserEmail(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return user.email ?? null;
}
