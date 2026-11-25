import { describe, expect, it } from "vitest";
import {
  DEFAULT_INVOICE_PREFIX,
  INDIAN_STATES,
  LOCKED_CURRENCY,
  LOGO_MAX_BYTES,
  detectImageMimeFromBytes,
  onboardingSchema,
  validateLogoFileMeta,
  validateLogoUpload,
} from "@/lib/schemas/business";

function makePngBytes(): Uint8Array {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
}

function makeJpegBytes(): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
}

function makeWebpBytes(): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
}

describe("business onboarding schema", () => {
  it("contains all 36 Indian states and union territories", () => {
    expect(INDIAN_STATES).toHaveLength(36);
    expect(new Set(INDIAN_STATES).size).toBe(36);
    expect(INDIAN_STATES).toContain("Maharashtra");
    expect(INDIAN_STATES).toContain("Delhi");
    expect(INDIAN_STATES).toContain("Ladakh");
  });

  it("accepts valid required-only onboarding input", () => {
    const result = onboardingSchema.safeParse({
      business_name: "Sharma Traders",
      owner_name: "Rajesh Sharma",
      phone: "9876543210",
      state: "Maharashtra",
    });

    expect(result.success).toBe(true);
  });

  it("accepts full valid onboarding input with GSTIN, PIN, email, and custom prefix", () => {
    const result = onboardingSchema.safeParse({
      business_name: "Sharma Traders Pvt Ltd",
      owner_name: "Rajesh Sharma",
      phone: "+91 98765 43210",
      state: "Karnataka",
      email: "billing@sharma.in",
      address: "12 MG Road, Bengaluru",
      pincode: "560001",
      gstin: "29aabcu9603r1zm",
      invoice_prefix: DEFAULT_INVOICE_PREFIX,
      currency: LOCKED_CURRENCY,
    });

    expect(result.success).toBe(true);
  });

  it("rejects missing required fields, invalid phone, invalid state, invalid PIN, invalid GSTIN, and non-INR currency", () => {
    expect(
      onboardingSchema.safeParse({
        business_name: "",
        owner_name: "Rajesh",
        phone: "9876543210",
        state: "Maharashtra",
      }).success,
    ).toBe(false);

    expect(
      onboardingSchema.safeParse({
        business_name: "Sharma Traders",
        owner_name: "Rajesh",
        phone: "12345",
        state: "Maharashtra",
      }).success,
    ).toBe(false);

    expect(
      onboardingSchema.safeParse({
        business_name: "Sharma Traders",
        owner_name: "Rajesh",
        phone: "9876543210",
        state: "Atlantis",
      }).success,
    ).toBe(false);

    expect(
      onboardingSchema.safeParse({
        business_name: "Sharma Traders",
        owner_name: "Rajesh",
        phone: "9876543210",
        state: "Maharashtra",
        pincode: "012345",
      }).success,
    ).toBe(false);

    expect(
      onboardingSchema.safeParse({
        business_name: "Sharma Traders",
        owner_name: "Rajesh",
        phone: "9876543210",
        state: "Maharashtra",
        gstin: "INVALIDGSTIN",
      }).success,
    ).toBe(false);

    expect(
      onboardingSchema.safeParse({
        business_name: "Sharma Traders",
        owner_name: "Rajesh",
        phone: "9876543210",
        state: "Maharashtra",
        currency: "USD",
      }).success,
    ).toBe(false);
  });
});

describe("business logo validation", () => {
  it("validates file metadata size and MIME type", () => {
    expect(validateLogoFileMeta({ size: 1024, type: "image/png" })).toBeNull();
    expect(validateLogoFileMeta({ size: LOGO_MAX_BYTES, type: "image/webp" })).toBeNull();
    expect(validateLogoFileMeta({ size: LOGO_MAX_BYTES + 1, type: "image/png" })).toMatch(
      /2 MB/i,
    );
    expect(validateLogoFileMeta({ size: 1024, type: "image/svg+xml" })).toMatch(
      /PNG, JPG, or WebP/i,
    );
    expect(validateLogoFileMeta({ size: 0, type: "image/png" })).toMatch(/empty/i);
  });

  it("detects PNG, JPEG, and WebP magic bytes and rejects unknown bytes", () => {
    expect(detectImageMimeFromBytes(makePngBytes())).toBe("image/png");
    expect(detectImageMimeFromBytes(makeJpegBytes())).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(makeWebpBytes())).toBe("image/webp");
    expect(detectImageMimeFromBytes(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });

  it("rejects MIME-spoofed files and accepts valid binary logos", async () => {
    const validPng = new File([makePngBytes().buffer as ArrayBuffer], "logo.png", {
      type: "image/png",
    });
    const validResult = await validateLogoUpload(validPng);
    expect(validResult.ok).toBe(true);
    if (validResult.ok) {
      expect(validResult.ext).toBe("png");
      expect(validResult.mimeType).toBe("image/png");
    }

    const spoofedPng = new File(["<svg><script>alert(1)</script></svg>"], "evil.png", {
      type: "image/png",
    });
    const spoofedResult = await validateLogoUpload(spoofedPng);
    expect(spoofedResult.ok).toBe(false);
  });
});
