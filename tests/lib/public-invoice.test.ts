import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockRequireBusiness = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: mockRpc,
    from: mockFrom,
  })),
}));

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mockRevalidatePath(path),
}));

import { regenerateShareTokenAction } from "@/actions/invoices";
import { getPublicInvoiceByToken } from "@/lib/queries/public-invoice";
import type { Business, InvoiceRow, PublicInvoice } from "@/types/database";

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
  next_invoice_seq: 2,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const INVOICE_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_PUBLIC_INVOICE: PublicInvoice = {
  id: INVOICE_ID,
  invoice_number: "INV-2026-0001",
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
  amount_paid_paise: 50_000,
  outstanding_paise: 68_000,
  notes: "Thank you for your business",
  terms: "Net 15 days",
  effective_status: "partially_paid",
  business_snapshot: {
    id: BUSINESS.id,
    business_name: BUSINESS.business_name,
    owner_name: BUSINESS.owner_name,
    email: BUSINESS.email,
    phone: BUSINESS.phone,
    address: BUSINESS.address,
    state: BUSINESS.state,
    pincode: BUSINESS.pincode,
    gstin: BUSINESS.gstin,
    logo_url: null,
    currency: "INR",
    payment_information: {
      upi_id: "mehta@upi",
    },
  },
  customer_snapshot: {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Rohan Sharma",
    business_name: "Sharma Traders",
    email: "rohan@sharma.in",
    phone: "919811112222",
    billing_address: "Pune",
    state: "Maharashtra",
    pincode: "411001",
    gstin: null,
  },
  items: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      sort_order: 0,
      name: "Website Build",
      description: "Landing page + GST setup",
      quantity: 2,
      unit_price_paise: 50_000,
      discount_paise: 0,
      taxable_paise: 100_000,
      tax_rate_bps: 1800,
      tax_paise: 18_000,
      line_total_paise: 118_000,
    },
  ],
};

const SAMPLE_FINALIZED_ROW: InvoiceRow = {
  id: INVOICE_ID,
  business_id: BUSINESS.id,
  customer_id: "22222222-2222-4222-8222-222222222222",
  invoice_number: "INV-2026-0001",
  reference_number: null,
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
  status: "sent",
  share_token: "a".repeat(48),
  business_snapshot: SAMPLE_PUBLIC_INVOICE.business_snapshot,
  customer_snapshot: SAMPLE_PUBLIC_INVOICE.customer_snapshot,
  finalized_at: "2026-11-26T00:00:00Z",
  cancelled_at: null,
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

describe("getPublicInvoiceByToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null immediately for empty or whitespace-only tokens", async () => {
    expect(await getPublicInvoiceByToken("")).toBeNull();
    expect(await getPublicInvoiceByToken("   \t\n ")).toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("trims the token and returns public invoice data for a valid token", async () => {
    mockRpc.mockResolvedValue({
      data: SAMPLE_PUBLIC_INVOICE,
      error: null,
    });

    const result = await getPublicInvoiceByToken(`  ${"b".repeat(48)}  `);

    expect(mockRpc).toHaveBeenCalledWith("get_public_invoice", {
      p_token: "b".repeat(48),
    });
    expect(result).toEqual(SAMPLE_PUBLIC_INVOICE);
  });

  it("returns null when the RPC returns null for an invalid or draft token", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: null,
    });

    const result = await getPublicInvoiceByToken("unknown-token");

    expect(mockRpc).toHaveBeenCalledWith("get_public_invoice", {
      p_token: "unknown-token",
    });
    expect(result).toBeNull();
  });

  it("preserves cancelled effective_status so the public view renders a cancelled banner", async () => {
    const cancelledInvoice: PublicInvoice = {
      ...SAMPLE_PUBLIC_INVOICE,
      amount_paid_paise: 0,
      outstanding_paise: 118_000,
      effective_status: "cancelled",
    };

    mockRpc.mockResolvedValue({
      data: cancelledInvoice,
      error: null,
    });

    const result = await getPublicInvoiceByToken("c".repeat(48));

    expect(result).not.toBeNull();
    expect(result?.effective_status).toBe("cancelled");
  });

  it("throws an explicit error when the RPC fails", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "Database unavailable" },
    });

    await expect(getPublicInvoiceByToken("d".repeat(48))).rejects.toThrow(
      /Database unavailable/,
    );
  });
});

describe("regenerateShareTokenAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue(BUSINESS);
  });

  it("rejects unauthorized callers when requireBusiness fails", async () => {
    mockRequireBusiness.mockRejectedValue(new Error("Unauthorized"));

    await expect(regenerateShareTokenAction(INVOICE_ID)).rejects.toThrow(
      /Unauthorized/,
    );
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("rejects invalid invoice identifiers", async () => {
    const result = await regenerateShareTokenAction("not-a-uuid");

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/invalid invoice/i);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns not found when invoice does not belong to current business", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const result = await regenerateShareTokenAction(INVOICE_ID);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });

  it("rejects draft invoices and does not generate a share token", async () => {
    const updateSpy = vi.fn();

    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: INVOICE_ID,
                    status: "draft",
                    share_token: null,
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: updateSpy,
        };
      }
      return {};
    });

    const result = await regenerateShareTokenAction(INVOICE_ID);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/draft/i);
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("generates a 48-hex-char share_token and updates non-draft invoices", async () => {
    const oldToken = "a".repeat(48);
    let capturedPayload: { share_token?: string } | null = null;

    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: INVOICE_ID,
                    status: "sent",
                    share_token: oldToken,
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: (payload: { share_token?: string }) => {
            capturedPayload = payload;
            return {
              eq: () => ({
                eq: () => ({
                  neq: () => ({
                    select: () => ({
                      single: async () => ({
                        data: {
                          ...SAMPLE_FINALIZED_ROW,
                          share_token: payload.share_token ?? null,
                        },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          },
        };
      }
      return {};
    });

    const result = await regenerateShareTokenAction(INVOICE_ID);

    expect(result.success).toBe(true);
    expect(result.invoiceId).toBe(INVOICE_ID);
    expect(capturedPayload).not.toBeNull();
    const newToken = (capturedPayload as unknown as { share_token: string })
      .share_token;
    expect(newToken).toMatch(/^[0-9a-f]{48}$/);
    expect(newToken).not.toBe(oldToken);
    expect(result.invoice?.share_token).toBe(newToken);
    expect(result.shareToken).toBe(newToken);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/invoices/${INVOICE_ID}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/i/${oldToken}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/i/${newToken}`);
  });
});
