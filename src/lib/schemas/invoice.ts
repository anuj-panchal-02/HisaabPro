import { z } from "zod";
import {
  calculateInvoiceTotals,
  computeLineSubtotalPaise,
} from "@/lib/billing/calculations";
import type { TaxType } from "@/types/database";

export const TAX_TYPES = ["none", "cgst_sgst", "igst"] as const;

export const GST_RATE_OPTIONS = [
  { label: "0% (Exempt / Nil)", bps: 0 },
  { label: "5% GST", bps: 500 },
  { label: "12% GST", bps: 1200 },
  { label: "18% GST", bps: 1800 },
  { label: "28% GST", bps: 2800 },
] as const;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const invoiceLineItemSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Item name is required")
      .max(160, "Item name must be 160 characters or fewer"),
    description: z
      .string()
      .trim()
      .max(500, "Description must be 500 characters or fewer")
      .optional(),
    quantity: z
      .number({ error: "Quantity must be a number" })
      .finite("Quantity must be finite")
      .min(0.001, "Quantity must be at least 0.001")
      .max(1_000_000, "Quantity is too large")
      .refine(
        (val) => Math.abs(val * 1000 - Math.round(val * 1000)) < 1e-6,
        "Quantity supports up to 3 decimal places",
      ),
    unit_price_paise: z
      .number({ error: "Unit price must be a valid amount" })
      .int("Unit price must be in integer paise")
      .min(0, "Unit price cannot be negative"),
    discount_paise: z
      .number({ error: "Discount must be a valid amount" })
      .int("Discount must be in integer paise")
      .min(0, "Discount cannot be negative"),
    tax_rate_bps: z
      .number({ error: "Tax rate must be a valid percentage" })
      .int("Tax rate must be in integer basis points")
      .min(0, "Tax rate cannot be negative")
      .max(10_000, "Tax rate cannot exceed 100%"),
  })
  .superRefine((item, ctx) => {
    const subtotalPaise = computeLineSubtotalPaise(
      item.quantity,
      item.unit_price_paise,
    );

    if (item.discount_paise > subtotalPaise) {
      ctx.addIssue({
        code: "custom",
        path: ["discount_paise"],
        message: "Line item discount cannot exceed item subtotal",
      });
    }
  });

const invoiceBaseSchema = z.object({
  customer_id: z
    .union([
      z.string().uuid("Please select a valid customer"),
      z.literal(""),
      z.null(),
    ])
    .optional(),
  reference_number: z
    .string()
    .trim()
    .max(80, "Reference number must be 80 characters or fewer")
    .optional(),
  invoice_date: z
    .string()
    .regex(ISO_DATE_REGEX, "Invoice date must be in YYYY-MM-DD format"),
  due_date: z
    .string()
    .regex(ISO_DATE_REGEX, "Due date must be in YYYY-MM-DD format"),
  tax_type: z.enum(TAX_TYPES),
  discount_paise: z
    .number({ error: "Discount must be a valid amount" })
    .int("Discount must be in integer paise")
    .min(0, "Overall discount cannot be negative"),
  additional_charges_paise: z
    .number({ error: "Additional charges must be a valid amount" })
    .int("Additional charges must be in integer paise")
    .min(0, "Additional charges cannot be negative"),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer")
    .optional(),
  terms: z
    .string()
    .trim()
    .max(1000, "Terms must be 1000 characters or fewer")
    .optional(),
  items: z
    .array(invoiceLineItemSchema)
    .min(1, "Add at least one line item to the invoice"),
});

function applyInvoiceCrossFieldValidation(
  data: z.infer<typeof invoiceBaseSchema>,
  ctx: z.RefinementCtx,
): void {
  if (data.due_date < data.invoice_date) {
    ctx.addIssue({
      code: "custom",
      path: ["due_date"],
      message: "Due date cannot be earlier than invoice date",
    });
  }

  try {
    calculateInvoiceTotals(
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
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      path: ["discount_paise"],
      message:
        error instanceof Error
          ? error.message
          : "Invoice totals could not be calculated",
    });
  }
}

export const invoiceFormSchema = invoiceBaseSchema.superRefine(
  applyInvoiceCrossFieldValidation,
);

export const finalizeInvoiceSchema = invoiceBaseSchema
  .extend({
    customer_id: z
      .string({ error: "Please select a customer before finalizing" })
      .uuid("Please select a customer before finalizing"),
  })
  .superRefine(applyInvoiceCrossFieldValidation);

export type InvoiceLineItemInput = z.infer<typeof invoiceLineItemSchema>;
export type InvoiceFormInput = z.infer<typeof invoiceFormSchema>;
export type FinalizeInvoiceInput = z.infer<typeof finalizeInvoiceSchema>;

/**
 * Auto-suggests the GST mode by comparing the business state and customer state.
 * Matching states use intra-state CGST + SGST; different states use IGST.
 */
export function suggestTaxType(
  businessState: string | null | undefined,
  customerState: string | null | undefined,
  gstEnabled = true,
): TaxType {
  if (!gstEnabled) {
    return "none";
  }

  const normalizedBusinessState = businessState?.trim().toLowerCase() ?? "";
  const normalizedCustomerState = customerState?.trim().toLowerCase() ?? "";

  if (normalizedBusinessState && normalizedCustomerState) {
    return normalizedBusinessState === normalizedCustomerState
      ? "cgst_sgst"
      : "igst";
  }

  return "cgst_sgst";
}
