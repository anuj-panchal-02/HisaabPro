import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/format";

export const DEFAULT_INVOICE_PREFIX = "INV-2026-";
export const LOCKED_CURRENCY = "INR" as const;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024; // 2 MB (matches Supabase storage bucket limit)

export const ALLOWED_LOGO_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type LogoMimeType = (typeof ALLOWED_LOGO_MIME_TYPES)[number];

const MIME_TO_EXTENSION: Record<LogoMimeType, "png" | "jpg" | "webp"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

export const INDIAN_STATE_SET = new Set<string>(INDIAN_STATES);
export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const INVOICE_PREFIX_REGEX = /^[A-Za-z0-9/_-]+$/;
export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const BANK_ACCOUNT_REGEX = /^[A-Za-z0-9]{6,34}$/;

export const ALLOWED_GST_RATE_BPS = [0, 500, 1200, 1800, 2800] as const;
const ALLOWED_GST_RATE_SET = new Set<number>(ALLOWED_GST_RATE_BPS);

export const businessProfileSchema = z.object({
  business_name: z
    .string()
    .trim()
    .min(1, "Business name is required")
    .max(120, "Business name must be 120 characters or fewer"),
  owner_name: z
    .string()
    .trim()
    .min(1, "Owner name is required")
    .max(120, "Owner name must be 120 characters or fewer"),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .refine(
      (val) => normalizeIndianPhone(val) !== null,
      "Enter a valid 10-digit Indian phone number (or international with +)",
    ),
  state: z
    .string()
    .trim()
    .min(1, "State is required")
    .refine(
      (val) => INDIAN_STATE_SET.has(val),
      "Please select a valid Indian state or union territory",
    ),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || z.string().email().safeParse(val).success,
      "Please enter a valid email address",
    )
    .optional(),
  address: z
    .string()
    .trim()
    .max(300, "Address must be 300 characters or fewer")
    .optional(),
  pincode: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || PINCODE_REGEX.test(val),
      "PIN code must be a valid 6-digit Indian PIN",
    )
    .optional(),
  gstin: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || GSTIN_REGEX.test(val.toUpperCase()),
      "Enter a valid 15-character GSTIN (e.g. 27AABCU9603R1ZM)",
    )
    .optional(),
  currency: z
    .literal(LOCKED_CURRENCY, {
      error: "Currency is locked to INR",
    })
    .optional(),
});

export const onboardingSchema = businessProfileSchema.extend({
  invoice_prefix: z
    .string()
    .trim()
    .max(20, "Invoice prefix must be 20 characters or fewer")
    .refine(
      (val) => val === "" || INVOICE_PREFIX_REGEX.test(val),
      "Prefix can only contain letters, numbers, hyphens, underscores, or slashes",
    )
    .optional(),
});

export const invoicePreferencesSchema = z.object({
  invoice_prefix: z
    .string()
    .trim()
    .min(1, "Invoice prefix is required")
    .max(20, "Invoice prefix must be 20 characters or fewer")
    .refine(
      (val) => INVOICE_PREFIX_REGEX.test(val),
      "Prefix can only contain letters, numbers, hyphens, underscores, or slashes",
    ),
  next_invoice_seq: z
    .number({ error: "Next invoice sequence must be a whole number" })
    .int("Next invoice sequence must be a whole number")
    .min(1, "Next invoice sequence must be at least 1")
    .max(999_999_999, "Next invoice sequence is too large")
    .optional(),
  default_due_days: z
    .number({ error: "Default due days must be a whole number" })
    .int("Default due days must be a whole number")
    .min(1, "Default due days must be between 1 and 365")
    .max(365, "Default due days must be between 1 and 365"),
  default_notes: z
    .string()
    .trim()
    .max(1000, "Default notes must be 1000 characters or fewer")
    .optional(),
  default_terms: z
    .string()
    .trim()
    .max(1000, "Default terms must be 1000 characters or fewer")
    .optional(),
});

export const taxPreferencesSchema = z.object({
  gst_enabled: z.boolean(),
  default_tax_type: z.enum(["none", "cgst_sgst", "igst"]),
  default_tax_rate_bps: z
    .number({ error: "Default GST rate must be selected" })
    .int("Default GST rate must be an integer")
    .refine(
      (val) => ALLOWED_GST_RATE_SET.has(val),
      "Default GST rate must be 0%, 5%, 12%, 18%, or 28%",
    ),
});

export const paymentInformationSchema = z.object({
  upi_id: z
    .string()
    .trim()
    .max(100, "UPI ID must be 100 characters or fewer")
    .refine(
      (val) => val === "" || UPI_ID_REGEX.test(val),
      "Enter a valid UPI ID (e.g. business@upi)",
    )
    .optional(),
  upi_name: z
    .string()
    .trim()
    .max(120, "UPI display name must be 120 characters or fewer")
    .optional(),
  bank_name: z
    .string()
    .trim()
    .max(120, "Bank name must be 120 characters or fewer")
    .optional(),
  account_holder: z
    .string()
    .trim()
    .max(120, "Account holder name must be 120 characters or fewer")
    .optional(),
  account_number: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || BANK_ACCOUNT_REGEX.test(val),
      "Account number must be 6 to 34 letters or digits",
    )
    .optional(),
  ifsc_code: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || IFSC_REGEX.test(val.toUpperCase()),
      "Enter a valid 11-character IFSC code (e.g. HDFC0001234)",
    )
    .optional(),
  branch: z
    .string()
    .trim()
    .max(120, "Branch name must be 120 characters or fewer")
    .optional(),
});

export type BusinessProfileInput = z.infer<typeof businessProfileSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type InvoicePreferencesInput = z.infer<typeof invoicePreferencesSchema>;
export type TaxPreferencesInput = z.infer<typeof taxPreferencesSchema>;
export type PaymentInformationInput = z.infer<typeof paymentInformationSchema>;

export function isAllowedLogoMimeType(mimeType: string): mimeType is LogoMimeType {
  return (ALLOWED_LOGO_MIME_TYPES as readonly string[]).includes(mimeType);
}

/**
 * Validates logo metadata (size <= 2 MB and PNG/JPEG/WebP MIME type) for quick client feedback.
 */
export function validateLogoFileMeta(file: { size: number; type: string }): string | null {
  if (file.size <= 0) {
    return "Selected logo file is empty.";
  }
  if (file.size > LOGO_MAX_BYTES) {
    return "Logo file must be 2 MB or smaller.";
  }
  if (!isAllowedLogoMimeType(file.type)) {
    return "Logo must be a PNG, JPG, or WebP image.";
  }
  return null;
}

/**
 * Inspects file magic bytes to verify the binary payload matches PNG, JPEG, or WebP.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): LogoMimeType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export type LogoValidationResult =
  | {
      ok: true;
      ext: "png" | "jpg" | "webp";
      mimeType: LogoMimeType;
      buffer: ArrayBuffer;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Validates an uploaded logo File on the server (size, MIME type, and magic bytes).
 */
export async function validateLogoUpload(file: File): Promise<LogoValidationResult> {
  const metaError = validateLogoFileMeta({ size: file.size, type: file.type });
  if (metaError) {
    return { ok: false, error: metaError };
  }

  const buffer = await file.arrayBuffer();
  const detectedMime = detectImageMimeFromBytes(new Uint8Array(buffer));

  if (!detectedMime || detectedMime !== file.type) {
    return {
      ok: false,
      error: "Uploaded file does not match a valid PNG, JPG, or WebP image.",
    };
  }

  return {
    ok: true,
    ext: MIME_TO_EXTENSION[detectedMime],
    mimeType: detectedMime,
    buffer,
  };
}
