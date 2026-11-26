import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBusiness = vi.fn();
const mockGetBusinessBillingContext = vi.fn();
const mockRevalidatePath = vi.fn();
const mockInsertSingle = vi.fn();
const mockUpdateMaybeSingle = vi.fn();
const mockFrom = vi.fn();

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
  })),
}));

import {
  archiveCustomer,
  createCustomer,
  restoreCustomer,
  updateCustomer,
} from "@/actions/customers";
import type { Business, Customer } from "@/types/database";

const BUSINESS: Business = {
  id: "biz-11111111-1111-4111-8111-111111111111",
  owner_id: "user-123",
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

const SAMPLE_CUSTOMER: Customer = {
  id: CUSTOMER_ID,
  business_id: BUSINESS.id,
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

describe("customer server actions", () => {
  const mockInsert = vi.fn(() => ({
    select: vi.fn(() => ({
      single: mockInsertSingle,
    })),
  }));

  const mockUpdateEqBiz = vi.fn(() => ({
    select: vi.fn(() => ({
      maybeSingle: mockUpdateMaybeSingle,
    })),
  }));

  const mockUpdateEqId = vi.fn(() => ({
    eq: mockUpdateEqBiz,
  }));

  const mockUpdate = vi.fn(() => ({
    eq: mockUpdateEqId,
  }));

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
    mockInsertSingle.mockResolvedValue({ data: SAMPLE_CUSTOMER, error: null });
    mockUpdateMaybeSingle.mockResolvedValue({ data: SAMPLE_CUSTOMER, error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: CUSTOMER_ID,
                    archived_at: "2026-11-26T00:00:00Z",
                  },
                  error: null,
                }),
              }),
            }),
          }),
          insert: mockInsert,
          update: mockUpdate,
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  describe("createCustomer", () => {
    it("returns fieldErrors when validation fails", async () => {
      const result = await createCustomer({
        name: "",
        phone: "123",
      });

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.name).toBeDefined();
      expect(result.fieldErrors?.phone).toBeDefined();
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it("creates customer scoped to requireBusiness().id with normalized phone and uppercase GSTIN", async () => {
      const result = await createCustomer({
        name: "  Rajesh Sharma ",
        business_name: "Sharma Traders",
        phone: "9876543210",
        email: "billing@sharma.in",
        state: "Maharashtra",
        pincode: "411001",
        gstin: "27aabcu9603r1zm",
      });

      expect(result.success).toBe(true);
      expect(result.customer).toEqual(SAMPLE_CUSTOMER);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          business_id: BUSINESS.id,
          name: "Rajesh Sharma",
          business_name: "Sharma Traders",
          phone: "919876543210",
          gstin: "27AABCU9603R1ZM",
        }),
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/customers");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    });

    it("returns an error when database insert fails", async () => {
      mockInsertSingle.mockResolvedValue({
        data: null,
        error: { message: "insert failed" },
      });

      const result = await createCustomer({ name: "Anita Verma" });
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/unable to create customer/i);
    });
  });

  describe("updateCustomer", () => {
    it("rejects invalid customer uuid", async () => {
      const result = await updateCustomer("not-a-uuid", { name: "Updated Name" });
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/invalid customer/i);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("updates customer scoped by id and business_id", async () => {
      const result = await updateCustomer(CUSTOMER_ID, {
        name: "Rajesh K Sharma",
        phone: "+91 98765 43210",
      });

      expect(result.success).toBe(true);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Rajesh K Sharma",
          phone: "919876543210",
        }),
      );
      expect(mockUpdateEqId).toHaveBeenCalledWith("id", CUSTOMER_ID);
      expect(mockUpdateEqBiz).toHaveBeenCalledWith("business_id", BUSINESS.id);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/customers");
      expect(mockRevalidatePath).toHaveBeenCalledWith(`/customers/${CUSTOMER_ID}`);
    });

    it("returns error when customer does not belong to current business", async () => {
      mockUpdateMaybeSingle.mockResolvedValue({ data: null, error: null });

      const result = await updateCustomer(CUSTOMER_ID, { name: "Other Biz" });
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/not found/i);
    });
  });

  describe("archiveCustomer and restoreCustomer", () => {
    it("soft-archives customer by setting archived_at scoped to business_id", async () => {
      const archived = { ...SAMPLE_CUSTOMER, archived_at: "2026-11-26T00:00:00Z" };
      mockUpdateMaybeSingle.mockResolvedValue({ data: archived, error: null });

      const result = await archiveCustomer(CUSTOMER_ID);

      expect(result.success).toBe(true);
      expect(result.customer?.archived_at).toBeTruthy();
      expect(mockUpdate).toHaveBeenCalledWith({
        archived_at: expect.any(String),
      });
      expect(mockUpdateEqId).toHaveBeenCalledWith("id", CUSTOMER_ID);
      expect(mockUpdateEqBiz).toHaveBeenCalledWith("business_id", BUSINESS.id);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/customers");
      expect(mockRevalidatePath).toHaveBeenCalledWith(`/customers/${CUSTOMER_ID}`);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    });

    it("restores archived customer by clearing archived_at scoped to business_id", async () => {
      const result = await restoreCustomer(CUSTOMER_ID);

      expect(result.success).toBe(true);
      expect(mockUpdate).toHaveBeenCalledWith({ archived_at: null });
      expect(mockUpdateEqId).toHaveBeenCalledWith("id", CUSTOMER_ID);
      expect(mockUpdateEqBiz).toHaveBeenCalledWith("business_id", BUSINESS.id);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/customers");
      expect(mockRevalidatePath).toHaveBeenCalledWith(`/customers/${CUSTOMER_ID}`);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    });

    it("rejects invalid uuid on archive and restore", async () => {
      const archRes = await archiveCustomer("bad-id");
      const restRes = await restoreCustomer("bad-id");

      expect(archRes.success).toBe(false);
      expect(restRes.success).toBe(false);
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });
});
