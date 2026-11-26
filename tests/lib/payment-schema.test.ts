import { describe, expect, it } from "vitest";
import {
  PAYMENT_METHODS,
  parsePaymentRupeesToPaise,
  recordPaymentSchema,
  reversePaymentSchema,
} from "@/lib/schemas/payment";

const VALID_INVOICE_ID = "33333333-3333-4333-8333-333333333333";
const VALID_PAYMENT_ID = "44444444-4444-4444-8444-444444444444";

describe("recordPaymentSchema", () => {
  it("accepts a valid payment payload across all supported methods", () => {
    for (const method of PAYMENT_METHODS) {
      const result = recordPaymentSchema.safeParse({
        invoice_id: VALID_INVOICE_ID,
        amount_paise: 125_050,
        payment_method: method,
        payment_date: "2026-11-26",
        transaction_reference: "  UTR123456789  ",
        notes: "  Received via NEFT  ",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.transaction_reference).toBe("UTR123456789");
        expect(result.data.notes).toBe("Received via NEFT");
      }
    }
  });

  it("rejects non-UUID invoice_id", () => {
    const result = recordPaymentSchema.safeParse({
      invoice_id: "not-a-uuid",
      amount_paise: 10_000,
      payment_method: "upi",
      payment_date: "2026-11-26",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.invoice_id?.[0]).toBeTruthy();
    }
  });

  it("rejects zero, negative, and non-integer paise amounts", () => {
    for (const amount of [0, -100, 100.5]) {
      const result = recordPaymentSchema.safeParse({
        invoice_id: VALID_INVOICE_ID,
        amount_paise: amount,
        payment_method: "cash",
        payment_date: "2026-11-26",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.amount_paise?.[0]).toBeTruthy();
      }
    }
  });

  it("rejects unsupported payment methods", () => {
    const result = recordPaymentSchema.safeParse({
      invoice_id: VALID_INVOICE_ID,
      amount_paise: 50_000,
      payment_method: "crypto",
      payment_date: "2026-11-26",
    });

    expect(result.success).toBe(false);
  });

  it("rejects malformed or impossible calendar dates", () => {
    for (const date of ["26-11-2026", "2026-02-30", "2026-13-01"]) {
      const result = recordPaymentSchema.safeParse({
        invoice_id: VALID_INVOICE_ID,
        amount_paise: 50_000,
        payment_method: "upi",
        payment_date: date,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.payment_date?.[0]).toBeTruthy();
      }
    }
  });
});

describe("reversePaymentSchema", () => {
  it("accepts a valid payment_id and trimmed reversal reason", () => {
    const result = reversePaymentSchema.safeParse({
      payment_id: VALID_PAYMENT_ID,
      reason: "  Cheque bounced due to insufficient funds  ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.reason).toBe("Cheque bounced due to insufficient funds");
    }
  });

  it("rejects invalid payment_id", () => {
    const result = reversePaymentSchema.safeParse({
      payment_id: "invalid-id",
      reason: "Duplicate entry",
    });

    expect(result.success).toBe(false);
  });

  it("rejects empty, whitespace-only, or too-short reversal reasons", () => {
    for (const reason of ["", "   ", "ab", "  x  "]) {
      const result = reversePaymentSchema.safeParse({
        payment_id: VALID_PAYMENT_ID,
        reason,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.reason?.[0]).toMatch(
          /at least 3 characters/i,
        );
      }
    }
  });
});

describe("parsePaymentRupeesToPaise", () => {
  it("parses formatted Indian rupee strings into exact integer paise", () => {
    expect(parsePaymentRupeesToPaise("1,234.50")).toBe(123_450);
    expect(parsePaymentRupeesToPaise("₹500")).toBe(50_000);
    expect(parsePaymentRupeesToPaise("0.01")).toBe(1);
  });

  it("returns null for empty or invalid rupee strings", () => {
    expect(parsePaymentRupeesToPaise("")).toBeNull();
    expect(parsePaymentRupeesToPaise("   ")).toBeNull();
    expect(parsePaymentRupeesToPaise("abc")).toBeNull();
  });
});
