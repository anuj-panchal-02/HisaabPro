"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canUseSignature } from "@/lib/billing/entitlements";
import { normalizeIndianPhone } from "@/lib/format";
import { getBusinessPlanTier } from "@/lib/queries/billing";
import { sanitizeRedirectPath } from "@/lib/schemas/auth";
import {
  businessProfileSchema,
  DEFAULT_INVOICE_PREFIX,
  invoicePreferencesSchema,
  LOCKED_CURRENCY,
  onboardingSchema,
  paymentInformationSchema,
  taxPreferencesSchema,
  validateLogoUpload,
  type InvoicePreferencesInput,
  type PaymentInformationInput,
  type TaxPreferencesInput,
} from "@/lib/schemas/business";
import { createClient } from "@/lib/supabase/server";
import { requireBusiness } from "@/lib/workspace";
import type { PaymentInformation, TaxType } from "@/types/database";

export interface BusinessActionResult {
  success: boolean;
  code?: "PLAN_LIMIT_REACHED";
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  logoUrl?: string | null;
  signatureUrl?: string | null;
}

const LOGO_EXTENSIONS = ["png", "jpg", "webp"] as const;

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

function revalidateSettingsPaths(): void {
  revalidatePath("/settings");
  revalidatePath("/dashboard");
  revalidatePath("/invoices");
}

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

async function uploadBusinessLogo(
  supabase: ServerSupabaseClient,
  ownerId: string,
  logoFile: File,
): Promise<
  | { ok: true; logoUrl: string; storagePath: string; ext: "png" | "jpg" | "webp" }
  | { ok: false; result: BusinessActionResult }
> {
  const logoResult = await validateLogoUpload(logoFile);
  if (!logoResult.ok) {
    return {
      ok: false,
      result: buildFieldErrorResult({ logo: [logoResult.error] }, logoResult.error),
    };
  }

  const storagePath = `${ownerId}/logo.${logoResult.ext}`;
  const { error: uploadError } = await supabase.storage
    .from("business-logos")
    .upload(storagePath, logoResult.buffer, {
      contentType: logoResult.mimeType,
      upsert: true,
    });

  if (uploadError) {
    return {
      ok: false,
      result: {
        success: false,
        error: "Could not upload your business logo. Please try again.",
      },
    };
  }

  const { data: publicUrlData } = supabase.storage
    .from("business-logos")
    .getPublicUrl(storagePath);

  return {
    ok: true,
    logoUrl: publicUrlData.publicUrl,
    storagePath,
    ext: logoResult.ext,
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

  const redirectTarget = sanitizeRedirectPath(
    getFormString(formData, "redirect_to"),
    "/dashboard",
  );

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
    redirect(redirectTarget);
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
    const uploadResult = await uploadBusinessLogo(supabase, user.id, logoEntry);
    if (!uploadResult.ok) {
      return uploadResult.result;
    }
    logoUrl = uploadResult.logoUrl;
    uploadedLogoPath = uploadResult.storagePath;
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
      redirect(redirectTarget);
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

  redirect(redirectTarget);
}


/**
 * Updates the authenticated workspace's business profile and optionally uploads/replaces its logo.
 */
export async function updateBusinessProfileAction(
  formData: FormData,
): Promise<BusinessActionResult> {
  const business = await requireBusiness();

  const rawCurrency = formData.get("currency");
  const parsed = businessProfileSchema.safeParse({
    business_name: getFormString(formData, "business_name"),
    owner_name: getFormString(formData, "owner_name"),
    phone: getFormString(formData, "phone"),
    state: getFormString(formData, "state"),
    email: getFormString(formData, "email"),
    address: getFormString(formData, "address"),
    pincode: getFormString(formData, "pincode"),
    gstin: getFormString(formData, "gstin"),
    currency:
      typeof rawCurrency === "string" && rawCurrency !== ""
        ? rawCurrency
        : LOCKED_CURRENCY,
  });

  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted business profile fields and try again.",
    );
  }

  const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return buildFieldErrorResult(
      { phone: ["Enter a valid 10-digit Indian phone number (or international with +)"] },
      "Enter a valid phone number.",
    );
  }

  const supabase = await createClient();
  let nextLogoUrl = business.logo_url;
  let uploadedLogoPath: string | null = null;
  let uploadedExt: "png" | "jpg" | "webp" | null = null;

  const logoEntry = formData.get("logo");
  if (logoEntry instanceof File && (logoEntry.size > 0 || logoEntry.name.trim().length > 0)) {
    const uploadResult = await uploadBusinessLogo(supabase, business.owner_id, logoEntry);
    if (!uploadResult.ok) {
      return uploadResult.result;
    }
    nextLogoUrl = uploadResult.logoUrl;
    uploadedLogoPath = uploadResult.storagePath;
    uploadedExt = uploadResult.ext;
  }

  const { error: updateError } = await supabase
    .from("businesses")
    .update({
      business_name: parsed.data.business_name,
      owner_name: parsed.data.owner_name,
      email: parsed.data.email || null,
      phone: normalizedPhone,
      address: parsed.data.address || null,
      state: parsed.data.state,
      pincode: parsed.data.pincode || null,
      gstin: parsed.data.gstin ? parsed.data.gstin.toUpperCase() : null,
      logo_url: nextLogoUrl,
      currency: LOCKED_CURRENCY,
    })
    .eq("id", business.id)
    .eq("owner_id", business.owner_id);

  if (updateError) {
    if (uploadedLogoPath && !business.logo_url) {
      await supabase.storage.from("business-logos").remove([uploadedLogoPath]);
    }
    return {
      success: false,
      error: "Unable to save business profile changes. Please try again.",
    };
  }

  if (uploadedExt) {
    const stalePaths = LOGO_EXTENSIONS.filter((ext) => ext !== uploadedExt).map(
      (ext) => `${business.owner_id}/logo.${ext}`,
    );
    if (stalePaths.length > 0) {
      await supabase.storage.from("business-logos").remove(stalePaths);
    }
  }

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Business profile updated.",
    logoUrl: nextLogoUrl,
  };
}

/**
 * Removes the current workspace's logo from Storage and clears `businesses.logo_url`.
 */
export async function removeBusinessLogoAction(): Promise<BusinessActionResult> {
  const business = await requireBusiness();
  const supabase = await createClient();

  const { error: updateError } = await supabase
    .from("businesses")
    .update({ logo_url: null })
    .eq("id", business.id)
    .eq("owner_id", business.owner_id);

  if (updateError) {
    return {
      success: false,
      error: "Unable to remove your business logo. Please try again.",
    };
  }

  const candidatePaths = LOGO_EXTENSIONS.map(
    (ext) => `${business.owner_id}/logo.${ext}`,
  );
  await supabase.storage.from("business-logos").remove(candidatePaths);

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Business logo removed.",
    logoUrl: null,
  };
}

/**
 * Updates invoice numbering prefix/sequence and default invoice due days, notes, and terms.
 */
export async function updateInvoicePreferencesAction(
  input: InvoicePreferencesInput,
): Promise<BusinessActionResult> {
  const business = await requireBusiness();

  const parsed = invoicePreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted invoice preferences and try again.",
    );
  }

  if (
    parsed.data.next_invoice_seq !== undefined &&
    parsed.data.next_invoice_seq < business.next_invoice_seq
  ) {
    return buildFieldErrorResult(
      {
        next_invoice_seq: [
          `Next invoice sequence must be at least ${business.next_invoice_seq} to avoid duplicate invoice numbers.`,
        ],
      },
      "Next invoice sequence cannot be lower than the current counter.",
    );
  }

  const supabase = await createClient();
  const businessUpdates: { invoice_prefix: string; next_invoice_seq?: number } = {
    invoice_prefix: parsed.data.invoice_prefix,
  };
  if (parsed.data.next_invoice_seq !== undefined) {
    businessUpdates.next_invoice_seq = parsed.data.next_invoice_seq;
  }

  const { error: businessUpdateError } = await supabase
    .from("businesses")
    .update(businessUpdates)
    .eq("id", business.id)
    .eq("owner_id", business.owner_id);

  if (businessUpdateError) {
    return {
      success: false,
      error: "Unable to update invoice numbering settings. Please try again.",
    };
  }

  const { data: existingSettings } = await supabase
    .from("business_settings")
    .select("invoice_preferences")
    .eq("business_id", business.id)
    .maybeSingle();

  const existingSignatureUrl =
    existingSettings?.invoice_preferences &&
    typeof existingSettings.invoice_preferences.signature_url === "string" &&
    existingSettings.invoice_preferences.signature_url.trim().length > 0
      ? existingSettings.invoice_preferences.signature_url.trim()
      : null;

  const nextInvoicePreferences: {
    default_due_days: number;
    default_notes: string;
    default_terms: string;
    signature_url?: string;
  } = {
    default_due_days: parsed.data.default_due_days,
    default_notes: parsed.data.default_notes ?? "",
    default_terms: parsed.data.default_terms ?? "",
  };
  if (existingSignatureUrl) {
    nextInvoicePreferences.signature_url = existingSignatureUrl;
  }

  const { error: settingsUpsertError } = await supabase
    .from("business_settings")
    .upsert(
      {
        business_id: business.id,
        invoice_preferences: nextInvoicePreferences,
      },
      { onConflict: "business_id" },
    );

  if (settingsUpsertError) {
    return {
      success: false,
      error: "Unable to save invoice preferences. Please try again.",
    };
  }

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Invoice preferences updated.",
  };
}

/**
 * Updates default GST enablement, tax type (`none` | `cgst_sgst` | `igst`), and rate (bps).
 */
export async function updateTaxSettingsAction(
  input: TaxPreferencesInput,
): Promise<BusinessActionResult> {
  const business = await requireBusiness();

  const parsed = taxPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted tax settings and try again.",
    );
  }

  const normalizedTaxType: TaxType = parsed.data.gst_enabled
    ? parsed.data.default_tax_type
    : "none";
  const normalizedRateBps = parsed.data.gst_enabled
    ? parsed.data.default_tax_rate_bps
    : 0;

  const supabase = await createClient();
  const { error: settingsUpsertError } = await supabase
    .from("business_settings")
    .upsert(
      {
        business_id: business.id,
        tax_preferences: {
          gst_enabled: parsed.data.gst_enabled,
          default_tax_type: normalizedTaxType,
          default_tax_rate_bps: normalizedRateBps,
        },
      },
      { onConflict: "business_id" },
    );

  if (settingsUpsertError) {
    return {
      success: false,
      error: "Unable to save tax settings. Please try again.",
    };
  }

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Tax settings updated.",
  };
}

/**
 * Updates UPI and bank payment instructions displayed on invoices, PDFs, and public links.
 */
export async function updatePaymentInfoAction(
  input: PaymentInformationInput,
): Promise<BusinessActionResult> {
  const business = await requireBusiness();

  const parsed = paymentInformationSchema.safeParse(input);
  if (!parsed.success) {
    return buildFieldErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted payment details and try again.",
    );
  }

  const paymentInformation: PaymentInformation = {};
  if (parsed.data.upi_id) paymentInformation.upi_id = parsed.data.upi_id;
  if (parsed.data.upi_name) paymentInformation.upi_name = parsed.data.upi_name;
  if (parsed.data.bank_name) paymentInformation.bank_name = parsed.data.bank_name;
  if (parsed.data.account_holder) {
    paymentInformation.account_holder = parsed.data.account_holder;
  }
  if (parsed.data.account_number) {
    paymentInformation.account_number = parsed.data.account_number;
  }
  if (parsed.data.ifsc_code) {
    paymentInformation.ifsc_code = parsed.data.ifsc_code.toUpperCase();
  }
  if (parsed.data.branch) paymentInformation.branch = parsed.data.branch;

  const supabase = await createClient();
  const { error: settingsUpsertError } = await supabase
    .from("business_settings")
    .upsert(
      {
        business_id: business.id,
        payment_information: paymentInformation,
      },
      { onConflict: "business_id" },
    );

  if (settingsUpsertError) {
    return {
      success: false,
      error: "Unable to save payment information. Please try again.",
    };
  }

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Payment information updated.",
  };
}

/**
 * Pro-only: uploads or replaces the workspace's authorised signature image in Storage
 * and stores its URL in `business_settings.invoice_preferences.signature_url`.
 */
export async function updateBusinessSignatureAction(
  formData: FormData,
): Promise<BusinessActionResult> {
  const business = await requireBusiness();
  const planTier = await getBusinessPlanTier(business.id);

  if (!canUseSignature(planTier)) {
    return {
      success: false,
      code: "PLAN_LIMIT_REACHED",
      error:
        "Authorised signature on invoices is a Pro feature. Upgrade to Pro to upload and print your signature.",
    };
  }

  const signatureEntry = formData.get("signature");
  if (
    !(signatureEntry instanceof File) ||
    (signatureEntry.size === 0 && signatureEntry.name.trim().length === 0)
  ) {
    return buildFieldErrorResult(
      { signature: ["Please upload or draw a signature image first."] },
      "Please select a signature image.",
    );
  }

  const validation = await validateLogoUpload(signatureEntry);
  if (!validation.ok) {
    return buildFieldErrorResult(
      { signature: [validation.error.replace(/logo/gi, "signature")] },
      validation.error.replace(/logo/gi, "signature"),
    );
  }

  const supabase = await createClient();
  const storagePath = `${business.owner_id}/signature.${validation.ext}`;

  const { error: uploadError } = await supabase.storage
    .from("business-logos")
    .upload(storagePath, validation.buffer, {
      contentType: validation.mimeType,
      upsert: true,
    });

  if (uploadError) {
    return {
      success: false,
      error: "Could not upload your signature image. Please try again.",
    };
  }

  const { data: publicUrlData } = supabase.storage
    .from("business-logos")
    .getPublicUrl(storagePath);

  const signatureUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

  const { data: existingSettings } = await supabase
    .from("business_settings")
    .select("invoice_preferences")
    .eq("business_id", business.id)
    .maybeSingle();

  const currentPrefs = existingSettings?.invoice_preferences ?? {};
  const { error: settingsUpsertError } = await supabase
    .from("business_settings")
    .upsert(
      {
        business_id: business.id,
        invoice_preferences: {
          ...currentPrefs,
          signature_url: signatureUrl,
        },
      },
      { onConflict: "business_id" },
    );

  if (settingsUpsertError) {
    return {
      success: false,
      error: "Unable to save signature settings. Please try again.",
    };
  }

  const stalePaths = LOGO_EXTENSIONS.filter((ext) => ext !== validation.ext).map(
    (ext) => `${business.owner_id}/signature.${ext}`,
  );
  if (stalePaths.length > 0) {
    await supabase.storage.from("business-logos").remove(stalePaths);
  }

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Authorised signature updated.",
    signatureUrl,
  };
}

/**
 * Removes the saved authorised signature image from Storage and `business_settings`.
 */
export async function removeBusinessSignatureAction(): Promise<BusinessActionResult> {
  const business = await requireBusiness();
  const supabase = await createClient();

  const { data: existingSettings } = await supabase
    .from("business_settings")
    .select("invoice_preferences")
    .eq("business_id", business.id)
    .maybeSingle();

  const currentPrefs = existingSettings?.invoice_preferences ?? {};
  const { signature_url: _removed, ...restPrefs } = currentPrefs;
  void _removed;

  const { error: upsertError } = await supabase
    .from("business_settings")
    .upsert(
      {
        business_id: business.id,
        invoice_preferences: restPrefs,
      },
      { onConflict: "business_id" },
    );

  if (upsertError) {
    return {
      success: false,
      error: "Unable to remove your signature. Please try again.",
    };
  }

  const candidatePaths = LOGO_EXTENSIONS.map(
    (ext) => `${business.owner_id}/signature.${ext}`,
  );
  await supabase.storage.from("business-logos").remove(candidatePaths);

  revalidateSettingsPaths();
  return {
    success: true,
    message: "Authorised signature removed.",
    signatureUrl: null,
  };
}
