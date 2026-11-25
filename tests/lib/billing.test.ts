import { describe, expect, it } from "vitest";
import {
  calculateInvoiceTotals,
  calculateLineItem,
} from "@/lib/billing/calculations";
import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";

describe("calculateLineItem", () => {
  it("calculates taxable, tax, and line total in paise for standard 18% GST", () => {
    const result = calculateLineItem(
      {
        quantity: 2,
        unitPricePaise: 10000,
        discountPaise: 1000,
        taxRateBps: 1800,
      },
      "cgst_sgst"
    );

    expect(result).toEqual({
      subtotalPaise: 20000,
      discountPaise: 1000,
      taxablePaise: 19000,
      taxRateBps: 1800,
      taxPaise: 3420,
      lineTotalPaise: 22420,
    });
  });

  it("handles fractional quantities up to 3 decimals without floating-point drift", () => {
    const result = calculateLineItem(
      {
        quantity: 1.5,
        unitPricePaise: 333,
        discountPaise: 0,
        taxRateBps: 1800,
      },
      "igst"
    );

    // 1.5 * 333 = 499.5 -> 500 half-up
    // 500 * 1800 / 10000 = 90
    expect(result.subtotalPaise).toBe(500);
    expect(result.taxablePaise).toBe(500);
    expect(result.taxPaise).toBe(90);
    expect(result.lineTotalPaise).toBe(590);

    const milliResult = calculateLineItem(
      {
        quantity: 1.005,
        unitPricePaise: 10000,
        discountPaise: 0,
        taxRateBps: 500,
      },
      "cgst_sgst"
    );

    // 1.005 * 10000 = 10050; 5% of 10050 = 502.5 -> 503 half-up
    expect(milliResult.subtotalPaise).toBe(10050);
    expect(milliResult.taxPaise).toBe(503);
    expect(milliResult.lineTotalPaise).toBe(10553);
  });

  it("rounds half-up on exact 0.5 paise tax boundary", () => {
    const result = calculateLineItem(
      {
        quantity: 1,
        unitPricePaise: 100,
        discountPaise: 0,
        taxRateBps: 50,
      },
      "cgst_sgst"
    );

    // 100 * 50 / 10000 = 0.5 -> 1
    expect(result.taxPaise).toBe(1);
    expect(result.lineTotalPaise).toBe(101);
  });

  it("returns zero tax when taxType is none", () => {
    const result = calculateLineItem(
      {
        quantity: 3,
        unitPricePaise: 5000,
        discountPaise: 500,
        taxRateBps: 1800,
      },
      "none"
    );

    expect(result).toEqual({
      subtotalPaise: 15000,
      discountPaise: 500,
      taxablePaise: 14500,
      taxRateBps: 1800,
      taxPaise: 0,
      lineTotalPaise: 14500,
    });
  });

  it("allows zero quantity and zero unit price", () => {
    const result = calculateLineItem(
      {
        quantity: 0,
        unitPricePaise: 10000,
        discountPaise: 0,
        taxRateBps: 1800,
      },
      "cgst_sgst"
    );

    expect(result.subtotalPaise).toBe(0);
    expect(result.taxablePaise).toBe(0);
    expect(result.taxPaise).toBe(0);
    expect(result.lineTotalPaise).toBe(0);
  });

  it("rejects negative or invalid quantities, unit prices, discounts, and tax rates", () => {
    expect(() =>
      calculateLineItem(
        { quantity: -1, unitPricePaise: 1000, discountPaise: 0, taxRateBps: 0 },
        "none"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        {
          quantity: Number.NaN,
          unitPricePaise: 1000,
          discountPaise: 0,
          taxRateBps: 0,
        },
        "none"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        { quantity: 1, unitPricePaise: -100, discountPaise: 0, taxRateBps: 0 },
        "none"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        { quantity: 1, unitPricePaise: 100.5, discountPaise: 0, taxRateBps: 0 },
        "none"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        { quantity: 1, unitPricePaise: 1000, discountPaise: -1, taxRateBps: 0 },
        "none"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        { quantity: 1, unitPricePaise: 1000, discountPaise: 1001, taxRateBps: 0 },
        "none"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        { quantity: 1, unitPricePaise: 1000, discountPaise: 0, taxRateBps: -5 },
        "cgst_sgst"
      )
    ).toThrow();

    expect(() =>
      calculateLineItem(
        {
          quantity: 1,
          unitPricePaise: 1000,
          discountPaise: 0,
          taxRateBps: 10001,
        },
        "cgst_sgst"
      )
    ).toThrow();
  });
});

describe("calculateInvoiceTotals", () => {
  it("aggregates mixed tax rates (5% + 18%) and splits odd CGST/SGST paise deterministically", () => {
    // Item 1: 1 * 1020 = 1020 @ 5% -> 51 paise tax
    // Item 2: 1 * 278 = 278 @ 18% -> 50.04 -> 50 paise tax
    // Total tax = 101 paise -> cgst = 50, sgst = 51
    const totals = calculateInvoiceTotals(
      [
        {
          quantity: 1,
          unitPricePaise: 1020,
          discountPaise: 0,
          taxRateBps: 500,
        },
        {
          quantity: 1,
          unitPricePaise: 278,
          discountPaise: 0,
          taxRateBps: 1800,
        },
      ],
      "cgst_sgst",
      0,
      0
    );

    expect(totals.subtotalPaise).toBe(1298);
    expect(totals.taxPaise).toBe(101);
    expect(totals.cgstPaise).toBe(50);
    expect(totals.sgstPaise).toBe(51);
    expect(totals.cgstPaise + totals.sgstPaise).toBe(totals.taxPaise);
    expect(totals.igstPaise).toBe(0);
    expect(totals.totalPaise).toBe(1399);
  });

  it("splits even CGST/SGST paise equally", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          quantity: 1,
          unitPricePaise: 2000,
          discountPaise: 0,
          taxRateBps: 500,
        },
      ],
      "cgst_sgst",
      0,
      0
    );

    expect(totals.taxPaise).toBe(100);
    expect(totals.cgstPaise).toBe(50);
    expect(totals.sgstPaise).toBe(50);
    expect(totals.igstPaise).toBe(0);
    expect(totals.totalPaise).toBe(2100);
  });

  it("assigns full tax to IGST in igst mode", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          quantity: 1,
          unitPricePaise: 1020,
          discountPaise: 0,
          taxRateBps: 500,
        },
        {
          quantity: 1,
          unitPricePaise: 278,
          discountPaise: 0,
          taxRateBps: 1800,
        },
      ],
      "igst",
      0,
      0
    );

    expect(totals.taxPaise).toBe(101);
    expect(totals.cgstPaise).toBe(0);
    expect(totals.sgstPaise).toBe(0);
    expect(totals.igstPaise).toBe(101);
    expect(totals.totalPaise).toBe(1399);
  });

  it("zeros all tax fields in none mode", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          quantity: 2,
          unitPricePaise: 10000,
          discountPaise: 1000,
          taxRateBps: 1800,
        },
      ],
      "none",
      0,
      0
    );

    expect(totals.subtotalPaise).toBe(19000);
    expect(totals.taxPaise).toBe(0);
    expect(totals.cgstPaise).toBe(0);
    expect(totals.sgstPaise).toBe(0);
    expect(totals.igstPaise).toBe(0);
    expect(totals.totalPaise).toBe(19000);
  });

  it("applies post-tax overall discount and additional charges", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          quantity: 2,
          unitPricePaise: 10000,
          discountPaise: 1000,
          taxRateBps: 1800,
        },
        {
          quantity: 1,
          unitPricePaise: 5000,
          discountPaise: 0,
          taxRateBps: 500,
        },
      ],
      "cgst_sgst",
      1500,
      800
    );

    // Item 1: taxable 19000, tax 3420
    // Item 2: taxable 5000, tax 250
    // subtotal = 24000, tax = 3670 (cgst 1835, sgst 1835)
    // total = 24000 + 3670 - 1500 + 800 = 26970
    expect(totals.subtotalPaise).toBe(24000);
    expect(totals.taxPaise).toBe(3670);
    expect(totals.cgstPaise).toBe(1835);
    expect(totals.sgstPaise).toBe(1835);
    expect(totals.discountPaise).toBe(1500);
    expect(totals.additionalChargesPaise).toBe(800);
    expect(totals.totalPaise).toBe(26970);
  });

  it("allows overallDiscountPaise equal to subtotalPaise + taxPaise", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          quantity: 1,
          unitPricePaise: 10000,
          discountPaise: 0,
          taxRateBps: 1800,
        },
      ],
      "igst",
      11800,
      500
    );

    expect(totals.totalPaise).toBe(500);
  });

  it("rejects negative overall discount, over-discount, and negative additional charges", () => {
    const items = [
      {
        quantity: 1,
        unitPricePaise: 10000,
        discountPaise: 0,
        taxRateBps: 1800,
      },
    ];

    expect(() => calculateInvoiceTotals(items, "cgst_sgst", -1, 0)).toThrow();
    expect(() =>
      calculateInvoiceTotals(items, "cgst_sgst", 11801, 0)
    ).toThrow();
    expect(() => calculateInvoiceTotals(items, "cgst_sgst", 0, -1)).toThrow();
    expect(() =>
      calculateInvoiceTotals(items, "cgst_sgst", 10.5, 0)
    ).toThrow();
    expect(() =>
      calculateInvoiceTotals(items, "cgst_sgst", 0, 10.5)
    ).toThrow();
  });
});

describe("getTodayIstDate", () => {
  it("formats current IST date as YYYY-MM-DD across UTC midnight boundary", () => {
    // 2026-03-15 18:29:59 UTC = 2026-03-15 23:59:59 IST
    expect(getTodayIstDate(new Date("2026-03-15T18:29:59.000Z"))).toBe(
      "2026-03-15"
    );

    // 2026-03-15 18:30:00 UTC = 2026-03-16 00:00:00 IST
    expect(getTodayIstDate(new Date("2026-03-15T18:30:00.000Z"))).toBe(
      "2026-03-16"
    );
  });
});

describe("deriveEffectiveStatus", () => {
  const todayIst = "2026-11-26";

  it("keeps draft as draft even past due date", () => {
    expect(
      deriveEffectiveStatus(
        { status: "draft", due_date: "2026-11-01", outstanding_paise: 10000 },
        todayIst
      )
    ).toBe("draft");

    expect(
      deriveEffectiveStatus(
        { status: "draft", due_date: "2026-11-01", outstanding_paise: 0 },
        todayIst
      )
    ).toBe("draft");
  });

  it("keeps cancelled as cancelled even past due date", () => {
    expect(
      deriveEffectiveStatus(
        { status: "cancelled", due_date: "2026-11-01", outstanding_paise: 10000 },
        todayIst
      )
    ).toBe("cancelled");
  });

  it("returns paid when status is paid or outstanding_paise <= 0", () => {
    expect(
      deriveEffectiveStatus(
        { status: "paid", due_date: "2026-11-01", outstanding_paise: 0 },
        todayIst
      )
    ).toBe("paid");

    expect(
      deriveEffectiveStatus(
        { status: "sent", due_date: "2026-11-01", outstanding_paise: 0 },
        todayIst
      )
    ).toBe("paid");
  });

  it("marks sent as overdue only when due_date < todayIst and outstanding_paise > 0", () => {
    expect(
      deriveEffectiveStatus(
        { status: "sent", due_date: "2026-11-25", outstanding_paise: 5000 },
        todayIst
      )
    ).toBe("overdue");

    expect(
      deriveEffectiveStatus(
        { status: "sent", due_date: "2026-11-26", outstanding_paise: 5000 },
        todayIst
      )
    ).toBe("sent");

    expect(
      deriveEffectiveStatus(
        { status: "sent", due_date: "2026-11-27", outstanding_paise: 5000 },
        todayIst
      )
    ).toBe("sent");
  });

  it("marks partially_paid as overdue when due_date < todayIst, else partially_paid", () => {
    expect(
      deriveEffectiveStatus(
        {
          status: "partially_paid",
          due_date: "2026-11-25",
          outstanding_paise: 2500,
        },
        todayIst
      )
    ).toBe("overdue");

    expect(
      deriveEffectiveStatus(
        {
          status: "partially_paid",
          due_date: "2026-11-26",
          outstanding_paise: 2500,
        },
        todayIst
      )
    ).toBe("partially_paid");

    expect(
      deriveEffectiveStatus(
        {
          status: "partially_paid",
          due_date: "2026-11-28",
          outstanding_paise: 2500,
        },
        todayIst
      )
    ).toBe("partially_paid");
  });

  it("re-evaluates overdue input status using due_date and todayIst", () => {
    expect(
      deriveEffectiveStatus(
        { status: "overdue", due_date: "2026-11-25", outstanding_paise: 1000 },
        todayIst
      )
    ).toBe("overdue");

    expect(
      deriveEffectiveStatus(
        { status: "overdue", due_date: "2026-11-26", outstanding_paise: 1000 },
        todayIst
      )
    ).toBe("sent");
  });
});
