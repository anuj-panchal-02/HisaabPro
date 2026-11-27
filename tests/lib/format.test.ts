import { describe, expect, it } from "vitest";
import {
  formatINR,
  formatINRWords,
  normalizeDisplayAddress,
  normalizeIndianPhone,
  paiseToRupeesInput,
  rupeesToPaise,
} from "@/lib/format";

describe("formatINR", () => {
  it("formats thousands with Indian grouping", () => {
    expect(formatINR(1500000)).toBe("₹15,000.00");
  });

  it("formats lakhs with Indian 2-2-3 grouping", () => {
    expect(formatINR(12345678)).toBe("₹1,23,456.78");
  });

  it("formats crores with Indian grouping", () => {
    expect(formatINR(1000000000)).toBe("₹1,00,00,000.00");
  });

  it("formats zero paise", () => {
    expect(formatINR(0)).toBe("₹0.00");
  });

  it("formats negative paise with minus before rupee symbol", () => {
    expect(formatINR(-50000)).toBe("-₹500.00");
  });

  it("formats sub-rupee paise amounts", () => {
    expect(formatINR(5)).toBe("₹0.05");
  });
});

describe("rupeesToPaise", () => {
  it("converts decimal string rupees to integer paise without float error", () => {
    expect(rupeesToPaise("149.99")).toBe(14999);
    expect(rupeesToPaise("19.99")).toBe(1999);
    expect(rupeesToPaise("1.005")).toBe(101);
  });

  it("converts numeric rupees to integer paise", () => {
    expect(rupeesToPaise(15000)).toBe(1500000);
    expect(rupeesToPaise(0)).toBe(0);
  });

  it("handles formatted strings with rupee symbol, commas, and whitespace", () => {
    expect(rupeesToPaise(" ₹1,23,456.78 ")).toBe(12345678);
  });

  it("handles single decimal digit and negative values", () => {
    expect(rupeesToPaise("149.9")).toBe(14990);
    expect(rupeesToPaise("-500.5")).toBe(-50050);
  });

  it("throws on invalid rupee input", () => {
    expect(() => rupeesToPaise("")).toThrow();
    expect(() => rupeesToPaise("abc")).toThrow();
    expect(() => rupeesToPaise(Number.NaN)).toThrow();
  });
});

describe("paiseToRupeesInput", () => {
  it("converts integer paise to plain two-decimal rupee string", () => {
    expect(paiseToRupeesInput(14999)).toBe("149.99");
    expect(paiseToRupeesInput(1500000)).toBe("15000.00");
    expect(paiseToRupeesInput(0)).toBe("0.00");
    expect(paiseToRupeesInput(-50000)).toBe("-500.00");
    expect(paiseToRupeesInput(5)).toBe("0.05");
  });
});

describe("normalizeIndianPhone", () => {
  it("normalizes +91 formatted phone numbers", () => {
    expect(normalizeIndianPhone("+91 98765-43210")).toBe("919876543210");
  });

  it("normalizes 10-digit Indian phone numbers", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("919876543210");
  });

  it("normalizes leading-zero 11-digit Indian phone numbers", () => {
    expect(normalizeIndianPhone("09876543210")).toBe("919876543210");
  });

  it("normalizes 12-digit 91-prefixed numbers", () => {
    expect(normalizeIndianPhone("919876543210")).toBe("919876543210");
  });

  it("preserves explicit non-Indian international country codes", () => {
    expect(normalizeIndianPhone("+1 415 555 1234")).toBe("14155551234");
    expect(normalizeIndianPhone("+65 9123 4567")).toBe("6591234567");
  });

  it("returns null for invalid or short phone numbers", () => {
    expect(normalizeIndianPhone("123")).toBeNull();
    expect(normalizeIndianPhone("")).toBeNull();
    expect(normalizeIndianPhone("not-a-phone")).toBeNull();
    expect(normalizeIndianPhone("123456789012")).toBeNull();
    expect(normalizeIndianPhone("+91 98765432")).toBeNull();
  });
});

describe("formatINRWords", () => {
  it("formats zero, rupees, paise, lakhs, and crores in Indian English words", () => {
    expect(formatINRWords(0)).toBe("Rupees Zero Only");
    expect(formatINRWords(2360000)).toBe(
      "Rupees Twenty Three Thousand Six Hundred Only",
    );
    expect(formatINRWords(12550)).toBe(
      "Rupees One Hundred Twenty Five and Fifty Paise Only",
    );
    expect(formatINRWords(12345600)).toBe(
      "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six Only",
    );
    expect(formatINRWords(1000000000)).toBe("Rupees One Crore Only");
  });
});

describe("normalizeDisplayAddress", () => {
  it("collapses whitespace before commas and periods and trims extra spacing", () => {
    expect(normalizeDisplayAddress("Marol Naka , Andheri East")).toBe(
      "Marol Naka, Andheri East",
    );
    expect(
      normalizeDisplayAddress("Plot 12 ,  MIDC Phase 2 .  Andheri East ,  Mumbai "),
    ).toBe("Plot 12, MIDC Phase 2. Andheri East, Mumbai");
  });

  it("preserves intentional line breaks while normalizing each line", () => {
    expect(
      normalizeDisplayAddress("  Suite 402 ,  Tower B \n  Marol Naka , Andheri East  "),
    ).toBe("Suite 402, Tower B\nMarol Naka, Andheri East");
  });

  it("returns null for empty, whitespace-only, or nullish inputs", () => {
    expect(normalizeDisplayAddress("   ")).toBeNull();
    expect(normalizeDisplayAddress("\n \t ")).toBeNull();
    expect(normalizeDisplayAddress(null)).toBeNull();
    expect(normalizeDisplayAddress(undefined)).toBeNull();
  });
});
