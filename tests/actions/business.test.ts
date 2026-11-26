import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockExistingMaybeSingle = vi.fn();
const mockBusinessInsertSingle = vi.fn();
const mockBusinessDeleteEq2 = vi.fn();
const mockSettingsInsert = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageGetPublicUrl = vi.fn();
const mockStorageRemove = vi.fn();

const mockFrom = vi.fn((table: string) => {
  if (table === "businesses") {
    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: mockExistingMaybeSingle,
        })),
      })),
      insert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: mockBusinessInsertSingle,
        })),
      })),
      delete: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: mockBusinessDeleteEq2,
        })),
      })),
    };
  }

  if (table === "business_settings") {
    return {
      insert: mockSettingsInsert,
    };
  }

  throw new Error(`Unexpected table: ${table}`);
});

const mockStorageFrom = vi.fn(() => ({
  upload: mockStorageUpload,
  getPublicUrl: mockStorageGetPublicUrl,
  remove: mockStorageRemove,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    storage: { from: mockStorageFrom },
  })),
}));

const mockRedirect = vi.fn((path: string): never => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});

vi.mock("next/navigation", () => ({
  redirect: (path: string) => mockRedirect(path),
}));

import { completeOnboarding } from "@/actions/business";

function buildValidFormData(): FormData {
  const formData = new FormData();
  formData.set("business_name", "Sharma Traders");
  formData.set("owner_name", "Rajesh Sharma");
  formData.set("phone", "9876543210");
  formData.set("state", "Maharashtra");
  formData.set("email", "billing@sharma.in");
  formData.set("gstin", "27aabcu9603r1zm");
  formData.set("invoice_prefix", "");
  formData.set("currency", "INR");
  return formData;
}

describe("completeOnboarding server action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-123" } }, error: null });
    mockExistingMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockBusinessInsertSingle.mockResolvedValue({ data: { id: "biz-123" }, error: null });
    mockSettingsInsert.mockResolvedValue({ error: null });
    mockBusinessDeleteEq2.mockResolvedValue({ error: null });
    mockStorageUpload.mockResolvedValue({ error: null });
    mockStorageGetPublicUrl.mockReturnValue({
      data: { publicUrl: "https://example.supabase.co/storage/v1/object/public/business-logos/user-123/logo.png" },
    });
    mockStorageRemove.mockResolvedValue({ error: null });
  });

  it("redirects unauthenticated users to /login", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(completeOnboarding(buildValidFormData())).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("redirects to /dashboard if user already has a business", async () => {
    mockExistingMaybeSingle.mockResolvedValue({ data: { id: "biz-existing" }, error: null });

    await expect(completeOnboarding(buildValidFormData())).rejects.toThrow(
      "NEXT_REDIRECT:/dashboard",
    );
  });

  it("returns fieldErrors when required fields are invalid", async () => {
    const formData = buildValidFormData();
    formData.set("business_name", "");
    formData.set("phone", "123");

    const result = await completeOnboarding(formData);
    expect(result.success).toBe(false);
    expect(result.fieldErrors?.business_name).toBeDefined();
    expect(result.fieldErrors?.phone).toBeDefined();
  });

  it("creates business and business_settings with optional logo and redirects to /dashboard", async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const formData = buildValidFormData();
    formData.set(
      "logo",
      new File([pngBytes.buffer as ArrayBuffer], "my-logo.png", { type: "image/png" }),
    );

    await expect(completeOnboarding(formData)).rejects.toThrow("NEXT_REDIRECT:/dashboard");

    expect(mockStorageFrom).toHaveBeenCalledWith("business-logos");
    expect(mockStorageUpload).toHaveBeenCalledWith(
      "user-123/logo.png",
      expect.any(ArrayBuffer),
      { contentType: "image/png", upsert: true },
    );
    expect(mockSettingsInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-123",
        tax_preferences: expect.objectContaining({
          gst_enabled: true,
          default_tax_type: "cgst_sgst",
          default_tax_rate_bps: 1800,
        }),
      }),
    );
  });

  it("rolls back created business and uploaded logo if business_settings insert fails", async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const formData = buildValidFormData();
    formData.set(
      "logo",
      new File([pngBytes.buffer as ArrayBuffer], "my-logo.png", { type: "image/png" }),
    );
    mockSettingsInsert.mockResolvedValue({ error: { message: "settings write failed" } });

    const result = await completeOnboarding(formData);
    expect(result.success).toBe(false);
    expect(mockBusinessDeleteEq2).toHaveBeenCalledWith("owner_id", "user-123");
    expect(mockStorageRemove).toHaveBeenCalledWith(["user-123/logo.png"]);
  });

  it("redirects to sanitized redirect_to after completing onboarding and rejects external URLs", async () => {
    const pricingFormData = buildValidFormData();
    pricingFormData.set("redirect_to", "/pricing");

    await expect(completeOnboarding(pricingFormData)).rejects.toThrow(
      "NEXT_REDIRECT:/pricing",
    );

    const unsafeFormData = buildValidFormData();
    unsafeFormData.set("redirect_to", "https://evil.example/steal");

    await expect(completeOnboarding(unsafeFormData)).rejects.toThrow(
      "NEXT_REDIRECT:/dashboard",
    );
  });
});
