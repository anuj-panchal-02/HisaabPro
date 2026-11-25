"use server";

import { redirect } from "next/navigation";
import { normalizeIndianPhone } from "@/lib/format";
import {
  DEFAULT_INVOICE_PREFIX,
  LOCKED_CURRENCY,
  onboardingSchema,
  validateLogoUpload,
} from "@/lib/schemas/business";
import { createClient } from "@/lib/supabase/server";

export interface BusinessActionResult {
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function buildFieldErrorResult(
  fieldErrors: Record<string, string[] | undefined>,
  fallbackMessage: string,
): BusinessActionResult {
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

/**
 * Validates onboarding inputs, uploads an optional business logo to Supabase Storage,
 * creates the user's `businesses` and `business_settings` rows, and redirects to `/dashboard`.
 */
export async function completeOnboarding(
  formData: FormData,
): Promise<BusinessActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: existingBusiness, error: existingError } = await supabase
    .from("businesses")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (existingError) {
    return {
      success: false,
      error: "Unable to verify your workspace right now. Please try again.",
    };
  }

  if (existingBusiness) {
    redirect("/dashboard");
  }

  const rawCurrency = formData.get("currency");
  const parsed = onboardingSchema.safeParse({
    business_name: getFormString(formData, "business_name"),
    owner_name: getFormString(formData, "owner_name"),
    phone: getFormString(formData, "phone"),
    state: getFormString(formData, "state"),
    email: getFormString(formData, "email"),
    address: getFormString(formData, "address"),
    pincode: getFormString(formData, "pincode"),
    gstin: getFormString(formData, "gstin"),
    invoice_prefix: getFormString(formData, "invoice_prefix"),
    currency: typeof rawCurrency === "string" && rawCurrency !== "" ? rawCurrency : LOCKED_CURRENCY,
  });

  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted business details and try again.",
    );
  }

  const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return buildFieldErrorResult(
      { phone: ["Enter a valid 10-digit Indian phone number (or international with +)"] },
      "Enter a valid phone number.",
    );
  }

  let logoUrl: string | null = null;
  let uploadedLogoPath: string | null = null;
  const logoEntry = formData.get("logo");

  if (logoEntry instanceof File && (logoEntry.size > 0 || logoEntry.name.trim().length > 0)) {
    const logoResult = await validateLogoUpload(logoEntry);
    if (!logoResult.ok) {
      return buildFieldErrorResult({ logo: [logoResult.error] }, logoResult.error);
    }

    const storagePath = `${user.id}/logo.${logoResult.ext}`;
    const { error: uploadError } = await supabase.storage
      .from("business-logos")
      .upload(storagePath, logoResult.buffer, {
        contentType: logoResult.mimeType,
        upsert: true,
      });

    if (uploadError) {
      return {
        success: false,
        error: "Could not upload your business logo. Please try again.",
      };
    }

    uploadedLogoPath = storagePath;
    const { data: publicUrlData } = supabase.storage
      .from("business-logos")
      .getPublicUrl(storagePath);
    logoUrl = publicUrlData.publicUrl;
  }

  const normalizedEmail = parsed.data.email || null;
  const normalizedAddress = parsed.data.address || null;
  const normalizedPincode = parsed.data.pincode || null;
  const normalizedGstin = parsed.data.gstin ? parsed.data.gstin.toUpperCase() : null;
  const invoicePrefix = parsed.data.invoice_prefix || DEFAULT_INVOICE_PREFIX;

  const { data: createdBusiness, error: businessInsertError } = await supabase
    .from("businesses")
    .insert({
      owner_id: user.id,
      business_name: parsed.data.business_name,
      owner_name: parsed.data.owner_name,
      email: normalizedEmail,
      phone: normalizedPhone,
      address: normalizedAddress,
      state: parsed.data.state,
      pincode: normalizedPincode,
      gstin: normalizedGstin,
      logo_url: logoUrl,
      currency: LOCKED_CURRENCY,
      invoice_prefix: invoicePrefix,
    })
    .select("id")
    .single();

  if (businessInsertError || !createdBusiness) {
    if (uploadedLogoPath) {
      await supabase.storage.from("business-logos").remove([uploadedLogoPath]);
    }
    if (businessInsertError?.code === "23505") {
      redirect("/dashboard");
    }
    return {
      success: false,
      error: "Unable to save your business details. Please try again.",
    };
  }

  const hasGstin = Boolean(normalizedGstin);
  const { error: settingsInsertError } = await supabase
    .from("business_settings")
    .insert({
      business_id: createdBusiness.id,
      tax_preferences: {
        gst_enabled: hasGstin,
        default_tax_type: hasGstin ? "cgst_sgst" : "none",
        default_tax_rate_bps: hasGstin ? 1800 : 0,
      },
      invoice_preferences: {
        default_due_days: 15,
        default_notes: "Thank you for your business!",
        default_terms: "Payment is due within 15 days from the invoice date.",
      },
      payment_information: {},
    });

  if (settingsInsertError) {
    // Roll back partial workspace creation so the user never lands in a half-initialized state.
    await supabase
      .from("businesses")
      .delete()
      .eq("id", createdBusiness.id)
      .eq("owner_id", user.id);
    if (uploadedLogoPath) {
      await supabase.storage.from("business-logos").remove([uploadedLogoPath]);
    }
    return {
      success: false,
      error: "Unable to initialize workspace settings. Please try again.",
    };
  }

  redirect("/dashboard");
}
