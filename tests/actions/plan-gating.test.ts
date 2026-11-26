import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBusiness = vi.fn();
const mockGetBusinessBillingContext = vi.fn();
const mockGetBusinessPlanTier = vi.fn();
const mockRevalidatePath = vi.fn();
const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("@/lib/queries/billing", () => ({
  getBusinessBillingContext: (businessId: string) =>
    mockGetBusinessBillingContext(businessId),
  getBusinessPlanTier: (businessId: string) =>
    mockGetBusinessPlanTier(businessId),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mockRevalidatePath(path),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

import {
  archiveCustomer,
  createCustomer,
  restoreCustomer,
  updateCustomer,
} from "@/actions/customers";
import {
  finalizeDraftByIdAction,
  finalizeInvoiceAction,
} from "@/actions/invoices";
import { GET as exportReportsGet } from "@/app/api/reports/export/route";
import { InvoicePdfDocument } from "@/lib/pdf/invoice-pdf";
import type {
  Business,
  Customer,
  InvoiceItemRow,
  InvoiceRow,
  PlanTier,
  SubscriptionRow,
} from "@/types/database";

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";

const BUSINESS: Business = {
  id: BUSINESS_ID,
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

const SAMPLE_CUSTOMER: Customer = {
  id: CUSTOMER_ID,
  business_id: BUSINESS_ID,
  name: "Rajesh Sharma",
  business_name: "Sharma Traders",
  email: "billing@sharma.in",
  phone: "919876543210",
  billing_address: "Pune",
  state: "Maharashtra",
  pincode: "411001",
  gstin: "27AABCU9603R1ZM",
  notes: null,
  archived_at: null,
  created_at: "2026-11-10T00:00:00Z",
  updated_at: "2026-11-10T00:00:00Z",
};

const SAMPLE_DRAFT: InvoiceRow = {
  id: INVOICE_ID,
  business_id: BUSINESS_ID,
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

const SAMPLE_ITEM: InvoiceItemRow = {
  id: "44444444-4444-4444-8444-444444444444",
  invoice_id: INVOICE_ID,
  sort_order: 0,
  name: "Consulting Retainer",
  description: null,
  quantity: 1,
  unit_price_paise: 100_000,
  discount_paise: 0,
  taxable_paise: 100_000,
  tax_rate_bps: 1800,
  tax_paise: 18_000,
  line_total_paise: 118_000,
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

const VALID_INVOICE_INPUT = {
  customer_id: CUSTOMER_ID,
  reference_number: "PO-1",
  invoice_date: "2026-11-26",
  due_date: "2026-12-11",
  tax_type: "cgst_sgst" as const,
  discount_paise: 0,
  additional_charges_paise: 0,
  items: [
    {
      name: "Consulting Retainer",
      description: "",
      quantity: 1,
      unit_price_paise: 100_000,
      discount_paise: 0,
      tax_rate_bps: 1800,
    },
  ],
};

function makeBillingContext(
  effectiveTier: PlanTier,
  overrides: {
    finalizedInvoicesThisMonth?: number;
    activeCustomersCount?: number;
    subscription?: SubscriptionRow | null;
  } = {},
) {
  return {
    subscription: overrides.subscription ?? null,
    effectiveTier,
    isWarningPastDue: false,
    finalizedInvoicesThisMonth: overrides.finalizedInvoicesThisMonth ?? 0,
    activeCustomersCount: overrides.activeCustomersCount ?? 0,
  };
}

function collectElementText(node: unknown): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(collectElementText).join(" ");
  }
  if (React.isValidElement<{ children?: unknown }>(node)) {
    return collectElementText(node.props.children);
  }
  return "";
}

describe("server-side plan gating", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue(BUSINESS);
  });

  describe("invoice finalization quotas", () => {
    it("rejects finalizeInvoiceAction with PLAN_LIMIT_REACHED when Free user has 10 finalized invoices this IST month", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { finalizedInvoicesThisMonth: 10 }),
      );

      const result = await finalizeInvoiceAction(VALID_INVOICE_INPUT);

      expect(result.success).toBe(false);
      expect(result.code).toBe("PLAN_LIMIT_REACHED");
      expect(result.error).toMatch(/10|free plan|upgrade/i);
      expect(mockFrom).not.toHaveBeenCalled();
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejects finalizeDraftByIdAction with PLAN_LIMIT_REACHED when Free user has 10 finalized invoices this IST month", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { finalizedInvoicesThisMonth: 10 }),
      );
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
                      customer_id: CUSTOMER_ID,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const result = await finalizeDraftByIdAction(INVOICE_ID);

      expect(result.success).toBe(false);
      expect(result.code).toBe("PLAN_LIMIT_REACHED");
      expect(result.error).toMatch(/10|free plan|upgrade/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("allows finalizeInvoiceAction and finalizeDraftByIdAction for Pro users beyond 10 monthly invoices", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("pro", { finalizedInvoicesThisMonth: 25 }),
      );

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
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: INVOICE_ID,
                      status: "draft",
                      customer_id: CUSTOMER_ID,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "invoice_items") {
          return {
            insert: async () => ({ error: null }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const finalizedInvoice: InvoiceRow = {
        ...SAMPLE_DRAFT,
        status: "sent",
        invoice_number: "INV-2026-0026",
      };
      mockRpc.mockResolvedValue({ data: finalizedInvoice, error: null });

      const createAndFinalize = await finalizeInvoiceAction(VALID_INVOICE_INPUT);
      expect(createAndFinalize.success).toBe(true);
      expect(createAndFinalize.code).toBeUndefined();

      const draftFinalize = await finalizeDraftByIdAction(INVOICE_ID);
      expect(draftFinalize.success).toBe(true);
      expect(draftFinalize.code).toBeUndefined();
      expect(mockRpc).toHaveBeenCalledTimes(2);
    });
  });

  describe("customer active count quotas", () => {
    it("rejects createCustomer with PLAN_LIMIT_REACHED when Free user has 20 active customers", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { activeCustomersCount: 20 }),
      );

      const result = await createCustomer({
        name: "New Customer",
        phone: "9876543210",
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe("PLAN_LIMIT_REACHED");
      expect(result.error).toMatch(/20|free plan|upgrade/i);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("rejects restoreCustomer with PLAN_LIMIT_REACHED when Free user has 20 active customers", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { activeCustomersCount: 20 }),
      );
      mockFrom.mockImplementation((table: string) => {
        if (table === "customers") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: CUSTOMER_ID,
                      archived_at: "2026-11-26T00:00:00Z",
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const result = await restoreCustomer(CUSTOMER_ID);

      expect(result.success).toBe(false);
      expect(result.code).toBe("PLAN_LIMIT_REACHED");
      expect(result.error).toMatch(/20|free plan|upgrade/i);
    });

    it("returns Customer not found instead of PLAN_LIMIT_REACHED when restoring missing customer at Free limit", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { activeCustomersCount: 20 }),
      );
      mockFrom.mockImplementation((table: string) => {
        if (table === "customers") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: null,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const result = await restoreCustomer(CUSTOMER_ID);

      expect(result.success).toBe(false);
      expect(result.code).toBeUndefined();
      expect(result.error).toBe("Customer not found.");
      expect(mockGetBusinessBillingContext).not.toHaveBeenCalled();
    });

    it("allows archiveCustomer even when Free user has 20 active customers", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { activeCustomersCount: 20 }),
      );
      mockFrom.mockImplementation((table: string) => {
        if (table === "customers") {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: {
                        ...SAMPLE_CUSTOMER,
                        archived_at: "2026-11-26T00:00:00Z",
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const result = await archiveCustomer(CUSTOMER_ID);
      expect(result.success).toBe(true);
    });

    it("allows updateCustomer when Free user has 20 active customers", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("free", { activeCustomersCount: 20 }),
      );
      mockFrom.mockImplementation((table: string) => {
        if (table === "customers") {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: {
                        ...SAMPLE_CUSTOMER,
                        phone: "9876500000",
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const result = await updateCustomer(CUSTOMER_ID, {
        name: "Rajesh Sharma",
        phone: "9876500000",
      });

      expect(result.success).toBe(true);
      expect(result.code).toBeUndefined();
      expect(mockGetBusinessBillingContext).not.toHaveBeenCalled();
    });

    it("allows createCustomer and restoreCustomer for Pro users beyond 20 active customers", async () => {
      mockGetBusinessBillingContext.mockResolvedValue(
        makeBillingContext("pro", { activeCustomersCount: 55 }),
      );
      mockFrom.mockImplementation((table: string) => {
        if (table === "customers") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: CUSTOMER_ID,
                      archived_at: "2026-11-26T00:00:00Z",
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            insert: () => ({
              select: () => ({
                single: async () => ({ data: SAMPLE_CUSTOMER, error: null }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: SAMPLE_CUSTOMER,
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const created = await createCustomer({
        name: "Pro Customer",
        phone: "9876543210",
      });
      expect(created.success).toBe(true);
      expect(created.code).toBeUndefined();

      const restored = await restoreCustomer(CUSTOMER_ID);
      expect(restored.success).toBe(true);
      expect(restored.code).toBeUndefined();
    });
  });

  describe("CSV export gating", () => {
    it("returns 403 PRO_REQUIRED JSON for Free users on GET /api/reports/export", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });
      mockGetBusinessPlanTier.mockResolvedValue("free");
      mockFrom.mockImplementation((table: string) => {
        if (table === "businesses") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: BUSINESS_ID },
                  error: null,
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const req = new NextRequest(
        "http://localhost:3000/api/reports/export?type=revenue&preset=this_month",
      );
      const res = await exportReportsGet(req);

      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body).toEqual({
        error: expect.any(String),
        code: "PRO_REQUIRED",
      });
    });

    it("returns 200 text/csv for Pro users on GET /api/reports/export", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "user-1" } },
        error: null,
      });
      mockGetBusinessPlanTier.mockResolvedValue("pro");
      mockFrom.mockImplementation((table: string) => {
        if (table === "businesses") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: BUSINESS_ID },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "invoices") {
          return {
            select: () => ({
              eq: () => ({
                gte: () => ({
                  lte: () => ({
                    order: () => ({
                      order: () => ({
                        order: () => ({
                          range: async () => ({ data: [], error: null }),
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "payments") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  gte: () => ({
                    lte: () => ({
                      order: () => ({
                        order: () => ({
                          order: () => ({
                            range: async () => ({ data: [], error: null }),
                          }),
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "customers") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  range: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const req = new NextRequest(
        "http://localhost:3000/api/reports/export?type=revenue&preset=this_month",
      );
      const res = await exportReportsGet(req);

      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    });
  });

  describe("PDF branding visibility", () => {
    it("includes 'Generated with HisaabPro' when showBranding is true and omits it when false", async () => {
      const freeDoc = InvoicePdfDocument({
        invoice: {
          ...SAMPLE_DRAFT,
          status: "sent",
          invoice_number: "INV-2026-0001",
        },
        items: [SAMPLE_ITEM],
        business: BUSINESS,
        customer: SAMPLE_CUSTOMER,
        effectiveStatus: "sent",
        showBranding: true,
      });

      expect(collectElementText(freeDoc)).toContain("Generated with HisaabPro");

      const freePdfBuffer = await renderToBuffer(freeDoc);
      expect(freePdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");

      const proDoc = InvoicePdfDocument({
        invoice: {
          ...SAMPLE_DRAFT,
          status: "sent",
          invoice_number: "INV-2026-0001",
        },
        items: [SAMPLE_ITEM],
        business: BUSINESS,
        customer: SAMPLE_CUSTOMER,
        effectiveStatus: "sent",
        showBranding: false,
      });

      expect(collectElementText(proDoc)).not.toContain(
        "Generated with HisaabPro",
      );
    });
  });
});
