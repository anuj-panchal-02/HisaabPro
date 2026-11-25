import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/format";
import {
  GSTIN_REGEX,
  INDIAN_STATE_SET,
  PINCODE_REGEX,
} from "@/lib/schemas/business";

export const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Customer name is required")
    .max(120, "Customer name must be 120 characters or fewer"),
  business_name: z
    .string()
    .trim()
    .max(120, "Business name must be 120 characters or fewer")
    .optional(),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || z.string().email().safeParse(val).success,
      "Please enter a valid email address",
    )
    .optional(),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || normalizeIndianPhone(val) !== null,
      "Enter a valid 10-digit Indian phone number (or international with +)",
    )
    .optional(),
  billing_address: z
    .string()
    .trim()
    .max(300, "Billing address must be 300 characters or fewer")
    .optional(),
  state: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || INDIAN_STATE_SET.has(val),
      "Please select a valid Indian state or union territory",
    )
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
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer")
    .optional(),
});

export type CustomerInput = z.infer<typeof customerSchema>;

export interface NormalizedCustomerPayload {
  name: string;
  business_name: string | null;
  email: string | null;
  phone: string | null;
  billing_address: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  notes: string | null;
}

function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Normalizes validated customer form fields for persistence:
 * trims strings, converts blanks to null, uppercases GSTIN, and normalizes phone.
 */
export function normalizeCustomerPayload(
  input: CustomerInput,
): NormalizedCustomerPayload {
  const rawPhone = input.phone?.trim() ?? "";
  const normalizedPhone = rawPhone.length > 0 ? normalizeIndianPhone(rawPhone) : null;
  const rawGstin = input.gstin?.trim() ?? "";

  return {
    name: input.name.trim(),
    business_name: emptyToNull(input.business_name),
    email: emptyToNull(input.email),
    phone: normalizedPhone,
    billing_address: emptyToNull(input.billing_address),
    state: emptyToNull(input.state),
    pincode: emptyToNull(input.pincode),
    gstin: rawGstin.length > 0 ? rawGstin.toUpperCase() : null,
    notes: emptyToNull(input.notes),
  };
}

/**
 * Matches a customer against a free-text search query across name, business name, phone, and email.
 */
export function matchesCustomerSearch(
  customer: {
    name: string;
    business_name: string | null;
    phone: string | null;
    email: string | null;
  },
  query: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  return [customer.name, customer.business_name, customer.phone, customer.email].some(
    (field) => Boolean(field && field.toLowerCase().includes(normalized)),
  );
}
