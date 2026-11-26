import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBusiness = vi.fn();
const mockGetBusinessBillingContext = vi.fn();
const mockRevalidatePath = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("@/lib/queries/billing", () => ({
  getBusinessBillingContext: (businessId: string) =>
    mockGetBusinessBillingContext(businessId),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mockRevalidatePath(path),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

import {
  cancelInvoiceAction,
  deleteDraftInvoiceAction,
  duplicateInvoiceAction,
  finalizeInvoiceAction,
  saveDraftInvoice,
} from "@/actions/invoices";
import type { Business, InvoiceRow } from "@/types/database";

const BUSINESS: Business = {
  id: "11111111-1111-4111-8111-111111111111",
  owner_id: "user-1",
  business_name: "Mehta Digital",
  owner_name: "Aarav Mehta",
  email: "aarav@mehta.in",
  phone: "919876543210",
  address: "Mumbai",
  state: "Maharashtra",
  pincode: "400001",
  gstin: "27AABCU9603R1ZM",
  logo_url: null,
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 1,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_DRAFT: InvoiceRow = {
  id: INVOICE_ID,
  business_id: BUSINESS.id,
  customer_id: CUSTOMER_ID,
  invoice_number: null,
  reference_number: "PO-1",
  invoice_date: "2026-11-26",
  due_date: "2026-12-11",
  tax_type: "cgst_sgst",
  subtotal_paise: 100_000,
  discount_paise: 0,
  additional_charges_paise: 0,
  tax_paise: 18_000,
  cgst_paise: 9_000,
  sgst_paise: 9_000,
  igst_paise: 0,
  total_paise: 118_000,
  amount_paid_paise: 0,
  outstanding_paise: 118_000,
  notes: null,
  terms: null,
  status: "draft",
  share_token: null,
  business_snapshot: null,
  customer_snapshot: null,
  finalized_at: null,
  cancelled_at: null,
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

describe("invoice server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue(BUSINESS);
    mockGetBusinessBillingContext.mockResolvedValue({
      subscription: null,
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 0,
      activeCustomersCount: 0,
    });
  });

  it("saveDraftInvoice recalculates paise totals on the server and saves items", async () => {
    const invoiceInsertPayloadSpy = vi.fn();
    const itemsInsertPayloadSpy = vi.fn();

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: CUSTOMER_ID },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "invoices") {
        return {
          insert: (payload: Record<string, unknown>) => {
            invoiceInsertPayloadSpy(payload);
            return {
              select: () => ({
                single: async () => ({ data: SAMPLE_DRAFT, error: null }),
              }),
            };
          },
        };
      }
      if (table === "invoice_items") {
        return {
          insert: async (payload: unknown) => {
            itemsInsertPayloadSpy(payload);
            return { error: null };
          },
        };
      }
      return {};
    });

    const result = await saveDraftInvoice({
      customer_id: CUSTOMER_ID,
      reference_number: "PO-1",
      invoice_date: "2026-11-26",
      due_date: "2026-12-11",
      tax_type: "cgst_sgst",
      discount_paise: 0,
      additional_charges_paise: 5_000,
      notes: "Test",
      terms: "",
      items: [
        {
          name: "Website Build",
          description: "",
          quantity: 2,
          unit_price_paise: 50_000,
          discount_paise: 0,
          tax_rate_bps: 1800,
        },
      ],
    });

    expect(result.success).toBe(true);
    expect(result.invoiceId).toBe(INVOICE_ID);
    expect(invoiceInsertPayloadSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: BUSINESS.id,
        status: "draft",
        invoice_number: null,
        subtotal_paise: 100_000,
        tax_paise: 18_000,
        cgst_paise: 9_000,
        sgst_paise: 9_000,
        igst_paise: 0,
        additional_charges_paise: 5_000,
        total_paise: 123_000,
        outstanding_paise: 123_000,
      }),
    );
    expect(itemsInsertPayloadSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        invoice_id: INVOICE_ID,
        taxable_paise: 100_000,
        tax_paise: 18_000,
        line_total_paise: 118_000,
      }),
    ]);
  });

  it("saveDraftInvoice updates an existing draft atomically via update_draft_invoice_with_items RPC", async () => {
    const updatedDraft: InvoiceRow = {
      ...SAMPLE_DRAFT,
      reference_number: "PO-2",
      total_paise: 123_000,
      outstanding_paise: 123_000,
    };
    mockRpc.mockResolvedValue({ data: updatedDraft, error: null });

    const result = await saveDraftInvoice(
      {
        customer_id: CUSTOMER_ID,
        reference_number: "PO-2",
        invoice_date: "2026-11-26",
        due_date: "2026-12-11",
        tax_type: "cgst_sgst",
        discount_paise: 0,
        additional_charges_paise: 5_000,
        notes: "Updated note",
        terms: "",
        items: [
          {
            name: "Website Build",
            description: "",
            quantity: 2,
            unit_price_paise: 50_000,
            discount_paise: 0,
            tax_rate_bps: 1800,
          },
        ],
      },
      INVOICE_ID,
    );

    expect(result.success).toBe(true);
    expect(result.invoiceId).toBe(INVOICE_ID);
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith("update_draft_invoice_with_items", {
      p_invoice_id: INVOICE_ID,
      p_customer_id: CUSTOMER_ID,
      p_reference_number: "PO-2",
      p_invoice_date: "2026-11-26",
      p_due_date: "2026-12-11",
      p_tax_type: "cgst_sgst",
      p_subtotal_paise: 100_000,
      p_discount_paise: 0,
      p_additional_charges_paise: 5_000,
      p_tax_paise: 18_000,
      p_cgst_paise: 9_000,
      p_sgst_paise: 9_000,
      p_igst_paise: 0,
      p_total_paise: 123_000,
      p_notes: "Updated note",
      p_terms: null,
      p_items: [
        {
          sort_order: 0,
          name: "Website Build",
          description: null,
          quantity: 2,
          unit_price_paise: 50_000,
          discount_paise: 0,
          taxable_paise: 100_000,
          tax_rate_bps: 1800,
          tax_paise: 18_000,
          line_total_paise: 118_000,
        },
      ],
    });
  });

  it("saveDraftInvoice rejects editing a non-draft invoice via RPC error", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "Finalized or cancelled invoices cannot be edited." },
    });

    const result = await saveDraftInvoice(
      {
        customer_id: "",
        invoice_date: "2026-11-26",
        due_date: "2026-12-11",
        tax_type: "none",
        discount_paise: 0,
        additional_charges_paise: 0,
        items: [
          {
            name: "Item",
            quantity: 1,
            unit_price_paise: 10_000,
            discount_paise: 0,
            tax_rate_bps: 0,
          },
        ],
      },
      INVOICE_ID,
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot be edited/i);
  });

  it("finalizeInvoiceAction requires a customer and calls finalize_invoice RPC", async () => {
    const missingCustomer = await finalizeInvoiceAction({
      customer_id: "",
      invoice_date: "2026-11-26",
      due_date: "2026-12-11",
      tax_type: "cgst_sgst",
      discount_paise: 0,
      additional_charges_paise: 0,
      items: [
        {
          name: "Item",
          quantity: 1,
          unit_price_paise: 10_000,
          discount_paise: 0,
          tax_rate_bps: 1800,
        },
      ],
    });
    expect(missingCustomer.success).toBe(false);

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: CUSTOMER_ID },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "invoices") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: SAMPLE_DRAFT, error: null }),
            }),
          }),
        };
      }
      if (table === "invoice_items") {
        return {
          insert: async () => ({ error: null }),
        };
      }
      return {};
    });

    const finalizedInvoice: InvoiceRow = {
      ...SAMPLE_DRAFT,
      status: "sent",
      invoice_number: "INV-2026-0001",
      share_token: "abc123",
    };
    mockRpc.mockResolvedValue({ data: finalizedInvoice, error: null });

    const ok = await finalizeInvoiceAction({
      customer_id: CUSTOMER_ID,
      invoice_date: "2026-11-26",
      due_date: "2026-12-11",
      tax_type: "cgst_sgst",
      discount_paise: 0,
      additional_charges_paise: 0,
      items: [
        {
          name: "Item",
          quantity: 2,
          unit_price_paise: 50_000,
          discount_paise: 0,
          tax_rate_bps: 1800,
        },
      ],
    });

    expect(ok.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("finalize_invoice", {
      p_invoice_id: INVOICE_ID,
    });
    expect(ok.invoice?.invoice_number).toBe("INV-2026-0001");
  });

  it("cancelInvoiceAction blocks cancellation when payments exist via cancel_invoice RPC", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: {
        message: "Reverse recorded payments before cancelling this invoice",
      },
    });

    const result = await cancelInvoiceAction(INVOICE_ID);
    expect(mockRpc).toHaveBeenCalledWith("cancel_invoice", {
      p_invoice_id: INVOICE_ID,
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      "Reverse recorded payments before cancelling this invoice",
    );
  });

  it("cancelInvoiceAction rejects invalid UUIDs without calling RPC", async () => {
    const result = await cancelInvoiceAction("not-a-uuid");
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/invalid invoice/i);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("cancelInvoiceAction cancels unpaid sent invoice atomically via cancel_invoice RPC", async () => {
    const cancelledRow: InvoiceRow = {
      ...SAMPLE_DRAFT,
      status: "cancelled",
      cancelled_at: "2026-11-26T10:00:00Z",
    };
    mockRpc.mockResolvedValue({ data: cancelledRow, error: null });

    const result = await cancelInvoiceAction(INVOICE_ID);
    expect(mockRpc).toHaveBeenCalledWith("cancel_invoice", {
      p_invoice_id: INVOICE_ID,
    });
    expect(result.success).toBe(true);
    expect(result.invoice?.status).toBe("cancelled");
  });

  it("deleteDraftInvoiceAction rejects non-draft invoices", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: INVOICE_ID, status: "sent" },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const result = await deleteDraftInvoiceAction(INVOICE_ID);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/only draft invoices/i);
  });

  it("duplicateInvoiceAction creates a new draft copy", async () => {
    const newId = "44444444-4444-4444-8444-444444444444";
    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    ...SAMPLE_DRAFT,
                    status: "sent",
                    invoice_number: "INV-2026-0001",
                  },
                  error: null,
                }),
              }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: { ...SAMPLE_DRAFT, id: newId },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "invoice_items") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: "item-1",
                    invoice_id: INVOICE_ID,
                    sort_order: 0,
                    name: "Consulting",
                    description: null,
                    quantity: 2,
                    unit_price_paise: 50_000,
                    discount_paise: 0,
                    taxable_paise: 100_000,
                    tax_rate_bps: 1800,
                    tax_paise: 18_000,
                    line_total_paise: 118_000,
                    created_at: "2026-11-26T00:00:00Z",
                    updated_at: "2026-11-26T00:00:00Z",
                  },
                ],
                error: null,
              }),
            }),
          }),
          insert: async () => ({ error: null }),
        };
      }
      return {};
    });

    const result = await duplicateInvoiceAction(INVOICE_ID);
    expect(result.success).toBe(true);
    expect(result.invoiceId).toBe(newId);
  });
});
