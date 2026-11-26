import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBusiness = vi.fn();
const mockGetBusinessPlanTier = vi.fn();
const mockRevalidatePath = vi.fn();
const mockBusinessesUpdateEqOwner = vi.fn();
const mockSettingsUpsert = vi.fn();
const mockSettingsMaybeSingle = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageGetPublicUrl = vi.fn();
const mockStorageRemove = vi.fn();

const mockBusinessesUpdateEqId = vi.fn(() => ({
  eq: mockBusinessesUpdateEqOwner,
}));

const mockBusinessesUpdate = vi.fn(() => ({
  eq: mockBusinessesUpdateEqId,
}));

const mockFrom = vi.fn((table: string) => {
  if (table === "businesses") {
    return {
      update: mockBusinessesUpdate,
    };
  }
  if (table === "business_settings") {
    return {
      upsert: mockSettingsUpsert,
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: mockSettingsMaybeSingle,
        })),
      })),
    };
  }
  throw new Error(`Unexpected table: ${table}`);
});

const mockStorageFrom = vi.fn(() => ({
  upload: mockStorageUpload,
  getPublicUrl: mockStorageGetPublicUrl,
  remove: mockStorageRemove,
}));

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("@/lib/queries/billing", () => ({
  getBusinessPlanTier: () => mockGetBusinessPlanTier(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mockRevalidatePath(path),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
    storage: { from: mockStorageFrom },
  })),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string): never => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

import {
  removeBusinessLogoAction,
  removeBusinessSignatureAction,
  updateBusinessProfileAction,
  updateBusinessSignatureAction,
  updateInvoicePreferencesAction,
  updatePaymentInfoAction,
  updateTaxSettingsAction,
} from "@/actions/business";
import {
  DEFAULT_INVOICE_PREFERENCES,
  DEFAULT_TAX_PREFERENCES,
  getBusinessSettings,
} from "@/lib/queries/settings";
import type { Business } from "@/types/database";

const BUSINESS: Business = {
  id: "biz-11111111-1111-4111-8111-111111111111",
  owner_id: "user-999",
  business_name: "Mehta Digital",
  owner_name: "Aarav Mehta",
  email: "aarav@mehta.in",
  phone: "919876543210",
  address: "12 MG Road, Mumbai",
  state: "Maharashtra",
  pincode: "400001",
  gstin: "27AABCU9603R1ZM",
  logo_url:
    "https://example.supabase.co/storage/v1/object/public/business-logos/user-999/logo.jpg",
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 5,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

function buildProfileFormData(): FormData {
  const fd = new FormData();
  fd.set("business_name", "Mehta Digital LLP");
  fd.set("owner_name", "Aarav Mehta");
  fd.set("phone", "9876543210");
  fd.set("state", "Maharashtra");
  fd.set("email", "accounts@mehta.in");
  fd.set("address", "Suite 401, BKC, Mumbai");
  fd.set("pincode", "400051");
  fd.set("gstin", "27aabcu9603r1zm");
  fd.set("currency", "INR");
  return fd;
}

describe("settings server actions & queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue(BUSINESS);
    mockGetBusinessPlanTier.mockResolvedValue("free");
    mockBusinessesUpdateEqOwner.mockResolvedValue({ error: null });
    mockSettingsUpsert.mockResolvedValue({ error: null });
    mockSettingsMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockStorageUpload.mockResolvedValue({ error: null });
    mockStorageGetPublicUrl.mockReturnValue({
      data: {
        publicUrl:
          "https://example.supabase.co/storage/v1/object/public/business-logos/user-999/logo.png",
      },
    });
    mockStorageRemove.mockResolvedValue({ error: null });
  });

  describe("updateBusinessProfileAction", () => {
    it("updates workspace-scoped business profile fields and revalidates paths", async () => {
      const result = await updateBusinessProfileAction(buildProfileFormData());

      expect(result.success).toBe(true);
      expect(mockBusinessesUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          business_name: "Mehta Digital LLP",
          owner_name: "Aarav Mehta",
          phone: "919876543210",
          gstin: "27AABCU9603R1ZM",
          currency: "INR",
        }),
      );
      expect(mockBusinessesUpdateEqId).toHaveBeenCalledWith("id", BUSINESS.id);
      expect(mockBusinessesUpdateEqOwner).toHaveBeenCalledWith(
        "owner_id",
        BUSINESS.owner_id,
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/settings");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/invoices");
    });

    it("rejects invalid currency, GSTIN, and empty required fields", async () => {
      const fd = buildProfileFormData();
      fd.set("business_name", "");
      fd.set("gstin", "BADGSTIN");
      fd.set("currency", "USD");

      const result = await updateBusinessProfileAction(fd);

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.business_name).toBeDefined();
      expect(result.fieldErrors?.gstin).toBeDefined();
      expect(result.fieldErrors?.currency).toBeDefined();
      expect(mockBusinessesUpdate).not.toHaveBeenCalled();
    });

    it("uploads valid PNG logo, updates logo_url, and removes stale extensions", async () => {
      const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
      ]);
      const fd = buildProfileFormData();
      fd.set(
        "logo",
        new File([pngBytes.buffer as ArrayBuffer], "brand.png", {
          type: "image/png",
        }),
      );

      const result = await updateBusinessProfileAction(fd);

      expect(result.success).toBe(true);
      expect(result.logoUrl).toContain("user-999/logo.png");
      expect(mockStorageFrom).toHaveBeenCalledWith("business-logos");
      expect(mockStorageUpload).toHaveBeenCalledWith(
        "user-999/logo.png",
        expect.any(ArrayBuffer),
        { contentType: "image/png", upsert: true },
      );
      expect(mockStorageRemove).toHaveBeenCalledWith([
        "user-999/logo.jpg",
        "user-999/logo.webp",
      ]);
    });

    it("rejects spoofed logo bytes before uploading", async () => {
      const fakeBytes = new Uint8Array([0x48, 0x45, 0x4c, 0x4c, 0x4f]);
      const fd = buildProfileFormData();
      fd.set(
        "logo",
        new File([fakeBytes.buffer as ArrayBuffer], "fake.png", {
          type: "image/png",
        }),
      );

      const result = await updateBusinessProfileAction(fd);

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.logo).toBeDefined();
      expect(mockStorageUpload).not.toHaveBeenCalled();
      expect(mockBusinessesUpdate).not.toHaveBeenCalled();
    });
  });

  describe("removeBusinessLogoAction", () => {
    it("clears logo_url in businesses and removes storage files", async () => {
      const result = await removeBusinessLogoAction();

      expect(result.success).toBe(true);
      expect(result.logoUrl).toBeNull();
      expect(mockBusinessesUpdate).toHaveBeenCalledWith({ logo_url: null });
      expect(mockBusinessesUpdateEqId).toHaveBeenCalledWith("id", BUSINESS.id);
      expect(mockBusinessesUpdateEqOwner).toHaveBeenCalledWith(
        "owner_id",
        BUSINESS.owner_id,
      );
      expect(mockStorageRemove).toHaveBeenCalledWith([
        "user-999/logo.png",
        "user-999/logo.jpg",
        "user-999/logo.webp",
      ]);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/settings");
    });

    it("does not delete storage files if DB update fails", async () => {
      mockBusinessesUpdateEqOwner.mockResolvedValue({
        error: { message: "db error" },
      });

      const result = await removeBusinessLogoAction();

      expect(result.success).toBe(false);
      expect(mockStorageRemove).not.toHaveBeenCalled();
    });
  });

  describe("updateInvoicePreferencesAction", () => {
    it("rejects next_invoice_seq lower than current counter", async () => {
      const result = await updateInvoicePreferencesAction({
        invoice_prefix: "HP-",
        next_invoice_seq: 4,
        default_due_days: 15,
        default_notes: "Thank you!",
        default_terms: "Pay on time.",
      });

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.next_invoice_seq).toBeDefined();
      expect(mockBusinessesUpdate).not.toHaveBeenCalled();
      expect(mockSettingsUpsert).not.toHaveBeenCalled();
    });

    it("rejects out-of-range default_due_days", async () => {
      const result = await updateInvoicePreferencesAction({
        invoice_prefix: "HP-",
        next_invoice_seq: 5,
        default_due_days: 400,
        default_notes: "",
        default_terms: "",
      });

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.default_due_days).toBeDefined();
    });

    it("updates businesses numbering and upserts business_settings on business_id", async () => {
      const result = await updateInvoicePreferencesAction({
        invoice_prefix: "HP-2026-",
        next_invoice_seq: 10,
        default_due_days: 30,
        default_notes: "Thanks for choosing us",
        default_terms: "Due in 30 days",
      });

      expect(result.success).toBe(true);
      expect(mockBusinessesUpdate).toHaveBeenCalledWith({
        invoice_prefix: "HP-2026-",
        next_invoice_seq: 10,
      });
      expect(mockBusinessesUpdateEqId).toHaveBeenCalledWith("id", BUSINESS.id);
      expect(mockSettingsUpsert).toHaveBeenCalledWith(
        {
          business_id: BUSINESS.id,
          invoice_preferences: {
            default_due_days: 30,
            default_notes: "Thanks for choosing us",
            default_terms: "Due in 30 days",
          },
        },
        { onConflict: "business_id" },
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/settings");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/invoices");
    });
  });

  describe("updateTaxSettingsAction", () => {
    it("rejects unsupported GST rate bps", async () => {
      const result = await updateTaxSettingsAction({
        gst_enabled: true,
        default_tax_type: "cgst_sgst",
        default_tax_rate_bps: 1500,
      });

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.default_tax_rate_bps).toBeDefined();
      expect(mockSettingsUpsert).not.toHaveBeenCalled();
    });

    it("normalizes tax type and rate to none/0 when GST is disabled", async () => {
      const result = await updateTaxSettingsAction({
        gst_enabled: false,
        default_tax_type: "igst",
        default_tax_rate_bps: 1800,
      });

      expect(result.success).toBe(true);
      expect(mockSettingsUpsert).toHaveBeenCalledWith(
        {
          business_id: BUSINESS.id,
          tax_preferences: {
            gst_enabled: false,
            default_tax_type: "none",
            default_tax_rate_bps: 0,
          },
        },
        { onConflict: "business_id" },
      );
    });
  });

  describe("updatePaymentInfoAction", () => {
    it("rejects invalid UPI ID and IFSC code", async () => {
      const result = await updatePaymentInfoAction({
        upi_id: "not-a-upi-id",
        ifsc_code: "INVALID",
      });

      expect(result.success).toBe(false);
      expect(result.fieldErrors?.upi_id).toBeDefined();
      expect(result.fieldErrors?.ifsc_code).toBeDefined();
      expect(mockSettingsUpsert).not.toHaveBeenCalled();
    });

    it("uppercases IFSC and upserts payment_information on business_id", async () => {
      const result = await updatePaymentInfoAction({
        upi_id: "mehta@okicici",
        upi_name: "Mehta Digital",
        bank_name: "HDFC Bank",
        account_holder: "Mehta Digital LLP",
        account_number: "50200012345678",
        ifsc_code: "hdfc0001234",
        branch: "BKC Mumbai",
      });

      expect(result.success).toBe(true);
      expect(mockSettingsUpsert).toHaveBeenCalledWith(
        {
          business_id: BUSINESS.id,
          payment_information: {
            upi_id: "mehta@okicici",
            upi_name: "Mehta Digital",
            bank_name: "HDFC Bank",
            account_holder: "Mehta Digital LLP",
            account_number: "50200012345678",
            ifsc_code: "HDFC0001234",
            branch: "BKC Mumbai",
          },
        },
        { onConflict: "business_id" },
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/settings");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/invoices");
    });
  });

  describe("updateBusinessSignatureAction & removeBusinessSignatureAction", () => {
    it("blocks signature uploads on the Free tier with PLAN_LIMIT_REACHED", async () => {
      mockGetBusinessPlanTier.mockResolvedValueOnce("free");
      const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
      ]);
      const fd = new FormData();
      fd.set(
        "signature",
        new File([pngBytes.buffer as ArrayBuffer], "sign.png", {
          type: "image/png",
        }),
      );

      const res = await updateBusinessSignatureAction(fd);
      expect(res.success).toBe(false);
      expect(res.code).toBe("PLAN_LIMIT_REACHED");
      expect(mockStorageUpload).not.toHaveBeenCalled();
    });

    it("uploads PNG signature for Pro workspaces and persists signature_url", async () => {
      mockGetBusinessPlanTier.mockResolvedValueOnce("pro");
      mockStorageGetPublicUrl.mockReturnValueOnce({
        data: {
          publicUrl:
            "https://example.supabase.co/storage/v1/object/public/business-logos/user-999/signature.png",
        },
      });
      const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
      ]);
      const fd = new FormData();
      fd.set(
        "signature",
        new File([pngBytes.buffer as ArrayBuffer], "sign.png", {
          type: "image/png",
        }),
      );

      const res = await updateBusinessSignatureAction(fd);
      expect(res.success).toBe(true);
      expect(res.signatureUrl).toContain("user-999/signature.png");
      expect(mockStorageUpload).toHaveBeenCalledWith(
        "user-999/signature.png",
        expect.any(ArrayBuffer),
        { contentType: "image/png", upsert: true },
      );
      expect(mockSettingsUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          business_id: BUSINESS.id,
          invoice_preferences: expect.objectContaining({
            signature_url: expect.stringContaining("user-999/signature.png"),
          }),
        }),
        { onConflict: "business_id" },
      );
    });

    it("clears signature_url and deletes storage files on removeBusinessSignatureAction", async () => {
      mockSettingsMaybeSingle.mockResolvedValueOnce({
        data: {
          invoice_preferences: {
            default_due_days: 15,
            signature_url: "https://example.supabase.co/user-999/signature.png",
          },
        },
        error: null,
      });

      const res = await removeBusinessSignatureAction();
      expect(res.success).toBe(true);
      expect(res.signatureUrl).toBeNull();
      expect(mockStorageRemove).toHaveBeenCalledWith([
        "user-999/signature.png",
        "user-999/signature.jpg",
        "user-999/signature.webp",
      ]);
    });
  });

  describe("getBusinessSettings", () => {
    it("returns normalized defaults when business_settings row is absent", async () => {
      const settings = await getBusinessSettings(BUSINESS.id);

      expect(settings.business_id).toBe(BUSINESS.id);
      expect(settings.tax_preferences).toEqual(DEFAULT_TAX_PREFERENCES);
      expect(settings.invoice_preferences).toEqual(DEFAULT_INVOICE_PREFERENCES);
      expect(settings.payment_information).toEqual({
        upi_id: "",
        upi_name: "",
        bank_name: "",
        account_holder: "",
        account_number: "",
        ifsc_code: "",
        branch: "",
      });
    });
  });
});
