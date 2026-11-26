import { describe, expect, it } from "vitest";
import { filterAndPaginateInvoices, type InvoiceListItem } from "@/lib/queries/invoices";
import {
  finalizeInvoiceSchema,
  invoiceFormSchema,
  suggestTaxType,
} from "@/lib/schemas/invoice";

const VALID_CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";

const VALID_DRAFT_INPUT = {
  customer_id: "",
  reference_number: "PO-101",
  invoice_date: "2026-11-26",
  due_date: "2026-12-11",
  tax_type: "cgst_sgst" as const,
  discount_paise: 0,
  additional_charges_paise: 0,
  notes: "Thanks!",
  terms: "Net 15",
  items: [
    {
      name: "Consulting",
      description: "Architecture review",
      quantity: 2,
      unit_price_paise: 50_000,
      discount_paise: 0,
      tax_rate_bps: 1800,
    },
  ],
};

describe("invoiceFormSchema & finalizeInvoiceSchema", () => {
  it("accepts a valid draft invoice without a customer", () => {
    const result = invoiceFormSchema.safeParse(VALID_DRAFT_INPUT);
    expect(result.success).toBe(true);
  });

  it("rejects finalizing without a valid customer_id", () => {
    const result = finalizeInvoiceSchema.safeParse(VALID_DRAFT_INPUT);
    expect(result.success).toBe(false);
  });

  it("accepts finalizing when customer_id is a valid UUID", () => {
    const result = finalizeInvoiceSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      customer_id: VALID_CUSTOMER_ID,
    });
    expect(result.success).toBe(true);
  });

  it("rejects due_date earlier than invoice_date", () => {
    const result = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      due_date: "2026-11-20",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.due_date?.[0]).toMatch(
        /earlier than invoice date/i,
      );
    }
  });

  it("rejects empty items array", () => {
    const result = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      items: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects line item discount exceeding line subtotal", () => {
    const result = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      items: [
        {
          name: "Item",
          quantity: 1,
          unit_price_paise: 10_000,
          discount_paise: 15_000,
          tax_rate_bps: 1800,
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects overall discount exceeding subtotal + tax", () => {
    const result = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      discount_paise: 500_000,
    });
    expect(result.success).toBe(false);
  });

  it("rejects sub-milli quantities (< 0.001) and >3 decimal places while allowing 0.001 and 1.005", () => {
    const tooSmall = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      items: [
        {
          name: "Item",
          quantity: 0.0004,
          unit_price_paise: 10_000,
          discount_paise: 0,
          tax_rate_bps: 1800,
        },
      ],
    });
    expect(tooSmall.success).toBe(false);

    const tooManyDecimals = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      items: [
        {
          name: "Item",
          quantity: 1.2345,
          unit_price_paise: 10_000,
          discount_paise: 0,
          tax_rate_bps: 1800,
        },
      ],
    });
    expect(tooManyDecimals.success).toBe(false);

    const validFractional = invoiceFormSchema.safeParse({
      ...VALID_DRAFT_INPUT,
      items: [
        {
          name: "Item",
          quantity: 1.005,
          unit_price_paise: 10_000,
          discount_paise: 0,
          tax_rate_bps: 1800,
        },
      ],
    });
    expect(validFractional.success).toBe(true);
  });
});

describe("suggestTaxType", () => {
  it("suggests cgst_sgst when business and customer states match (case-insensitive)", () => {
    expect(suggestTaxType("Maharashtra", "maharashtra")).toBe("cgst_sgst");
  });

  it("suggests igst when business and customer states differ", () => {
    expect(suggestTaxType("Maharashtra", "Karnataka")).toBe("igst");
  });

  it("returns none when GST is disabled", () => {
    expect(suggestTaxType("Maharashtra", "Karnataka", false)).toBe("none");
  });
});

describe("filterAndPaginateInvoices", () => {
  const rows: InvoiceListItem[] = [
    {
      id: "1",
      invoice_number: null,
      reference_number: null,
      invoice_date: "2026-11-26",
      due_date: "2026-12-10",
      total_paise: 10_000,
      amount_paid_paise: 0,
      outstanding_paise: 10_000,
      status: "draft",
      effective_status: "draft",
      customer_id: "c1",
      customer_name: "Asha",
      customer_business_name: "Asha Crafts",
      created_at: "2026-11-26T00:00:00Z",
    },
    {
      id: "2",
      invoice_number: "INV-2026-0001",
      reference_number: "PO-9",
      invoice_date: "2026-11-20",
      due_date: "2026-11-22",
      total_paise: 50_000,
      amount_paid_paise: 0,
      outstanding_paise: 50_000,
      status: "sent",
      effective_status: "overdue",
      customer_id: "c2",
      customer_name: "Rohan",
      customer_business_name: "Rohan Tech",
      created_at: "2026-11-20T00:00:00Z",
    },
  ];

  it("computes statusCounts and filters by search and status", () => {
    const res = filterAndPaginateInvoices(rows, {
      status: "overdue",
      search: "rohan",
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].id).toBe("2");
    expect(res.statusCounts.all).toBe(1);
    expect(res.statusCounts.overdue).toBe(1);
    expect(res.statusCounts.draft).toBe(0);
  });
});
