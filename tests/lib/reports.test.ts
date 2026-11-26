import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockGetBusinessBillingContext = vi.fn();

vi.mock("@/lib/queries/billing", () => ({
  getBusinessBillingContext: (businessId: string) =>
    mockGetBusinessBillingContext(businessId),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

import { GET as exportReportsGet } from "@/app/api/reports/export/route";
import {
  buildReportCsv,
  computeReportsData,
  getReportsData,
  resolveDateRange,
  type ReportCustomerSource,
  type ReportInvoiceSource,
  type ReportPaymentSource,
} from "@/lib/queries/reports";

function makeInvoice(
  overrides: Partial<ReportInvoiceSource> = {},
): ReportInvoiceSource {
  return {
    id: "inv-1",
    invoice_number: "INV-2026-0001",
    reference_number: null,
    customer_id: "cust-1",
    customer_snapshot: {
      id: "cust-1",
      name: "Rajesh Sharma",
      business_name: "Sharma Traders",
      email: null,
      phone: "919876543210",
      billing_address: null,
      state: "Maharashtra",
      pincode: null,
      gstin: null,
    },
    invoice_date: "2026-11-20",
    due_date: "2026-11-30",
    subtotal_paise: 100000,
    tax_paise: 18000,
    total_paise: 118000,
    amount_paid_paise: 0,
    outstanding_paise: 118000,
    status: "sent",
    created_at: "2026-11-20T10:00:00Z",
    ...overrides,
  };
}

describe("resolveDateRange", () => {
  // 2026-11-26 is Thursday
  const todayIst = "2026-11-26";

  it("resolves today preset", () => {
    expect(resolveDateRange("today", todayIst)).toEqual({
      from: "2026-11-26",
      to: "2026-11-26",
    });
  });

  it("resolves this_week starting on Monday", () => {
    expect(resolveDateRange("this_week", todayIst)).toEqual({
      from: "2026-11-23",
      to: "2026-11-26",
    });

    // Sunday 2026-11-29 should start on Monday 2026-11-23
    expect(resolveDateRange("this_week", "2026-11-29")).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
    });

    // Monday 2026-11-23 should start on itself
    expect(resolveDateRange("this_week", "2026-11-23")).toEqual({
      from: "2026-11-23",
      to: "2026-11-23",
    });
  });

  it("resolves this_month preset", () => {
    expect(resolveDateRange("this_month", todayIst)).toEqual({
      from: "2026-11-01",
      to: "2026-11-26",
    });
  });

  it("resolves last_month preset including January year wrap", () => {
    expect(resolveDateRange("last_month", todayIst)).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
    });

    expect(resolveDateRange("last_month", "2026-01-15")).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });

    // Leap year February
    expect(resolveDateRange("last_month", "2024-03-05")).toEqual({
      from: "2024-02-01",
      to: "2024-02-29",
    });
  });

  it("resolves this_year preset", () => {
    expect(resolveDateRange("this_year", todayIst)).toEqual({
      from: "2026-01-01",
      to: "2026-11-26",
    });
  });

  it("resolves custom preset and validates dates", () => {
    expect(
      resolveDateRange("custom", todayIst, "2026-10-05", "2026-11-10"),
    ).toEqual({
      from: "2026-10-05",
      to: "2026-11-10",
    });

    expect(() =>
      resolveDateRange("custom", todayIst, "2026-11-20", "2026-11-10"),
    ).toThrow();
    expect(() =>
      resolveDateRange("custom", todayIst, "2026-02-30", "2026-03-01"),
    ).toThrow();
    expect(() =>
      resolveDateRange("custom", todayIst, undefined, "2026-11-10"),
    ).toThrow();
  });
});

describe("computeReportsData", () => {
  const customers: ReportCustomerSource[] = [
    {
      id: "cust-1",
      name: "Rajesh Sharma",
      business_name: "Sharma Traders",
      email: "rajesh@sharma.in",
      phone: "919876543210",
      gstin: "27AAAAA0000A1Z5",
      archived_at: null,
    },
    {
      id: "cust-2",
      name: "Anita Verma",
      business_name: null,
      email: "anita@example.com",
      phone: "919811112222",
      gstin: null,
      archived_at: null,
    },
  ];

  it("computes revenue, invoice counts, and customer totals while excluding drafts, cancelled, and reversed payments", () => {
    const invoices: ReportInvoiceSource[] = [
      // Paid invoice in Oct
      makeInvoice({
        id: "inv-paid",
        invoice_number: "INV-2026-0001",
        customer_id: "cust-1",
        invoice_date: "2026-10-10",
        due_date: "2026-10-20",
        subtotal_paise: 200000,
        tax_paise: 36000,
        total_paise: 236000,
        amount_paid_paise: 236000,
        outstanding_paise: 0,
        status: "paid",
        created_at: "2026-10-10T10:00:00Z",
      }),
      // Overdue partially paid invoice in Nov (due yesterday)
      makeInvoice({
        id: "inv-overdue",
        invoice_number: "INV-2026-0002",
        customer_id: "cust-1",
        invoice_date: "2026-11-05",
        due_date: "2026-11-25",
        subtotal_paise: 100000,
        tax_paise: 18000,
        total_paise: 118000,
        amount_paid_paise: 50000,
        outstanding_paise: 68000,
        status: "partially_paid",
        created_at: "2026-11-05T10:00:00Z",
      }),
      // Sent unpaid invoice in Nov (due in future)
      makeInvoice({
        id: "inv-sent",
        invoice_number: "INV-2026-0003",
        customer_id: "cust-2",
        customer_snapshot: null,
        invoice_date: "2026-11-20",
        due_date: "2026-12-05",
        subtotal_paise: 50000,
        tax_paise: 9000,
        total_paise: 59000,
        amount_paid_paise: 0,
        outstanding_paise: 59000,
        status: "sent",
        created_at: "2026-11-20T10:00:00Z",
      }),
      // Draft invoice in Nov (excluded from revenue/customer totals, counted in draftInvoices)
      makeInvoice({
        id: "inv-draft",
        invoice_number: null,
        customer_id: "cust-2",
        customer_snapshot: null,
        invoice_date: "2026-11-22",
        due_date: "2026-11-23",
        subtotal_paise: 900000,
        tax_paise: 0,
        total_paise: 900000,
        amount_paid_paise: 0,
        outstanding_paise: 900000,
        status: "draft",
        created_at: "2026-11-22T10:00:00Z",
      }),
      // Cancelled invoice in Nov (excluded from revenue/customer totals, counted in cancelledInvoices)
      makeInvoice({
        id: "inv-cancelled",
        invoice_number: "INV-2026-0004",
        customer_id: "cust-1",
        invoice_date: "2026-11-23",
        due_date: "2026-11-24",
        subtotal_paise: 400000,
        tax_paise: 72000,
        total_paise: 472000,
        amount_paid_paise: 0,
        outstanding_paise: 472000,
        status: "cancelled",
        created_at: "2026-11-23T10:00:00Z",
      }),
      // Out-of-range invoice in Sep (excluded completely)
      makeInvoice({
        id: "inv-sep",
        invoice_number: "INV-2026-0000",
        customer_id: "cust-1",
        invoice_date: "2026-09-30",
        due_date: "2026-10-10",
        total_paise: 100000,
        amount_paid_paise: 100000,
        outstanding_paise: 0,
        status: "paid",
      }),
    ];

    const payments: ReportPaymentSource[] = [
      {
        id: "pay-1",
        invoice_id: "inv-paid",
        amount_paise: 236000,
        payment_method: "upi",
        payment_date: "2026-10-12",
        transaction_reference: "UPI-101",
        status: "valid",
        created_at: "2026-10-12T10:00:00Z",
      },
      {
        id: "pay-2",
        invoice_id: "inv-overdue",
        amount_paise: 50000,
        payment_method: "bank_transfer",
        payment_date: "2026-11-10",
        transaction_reference: "NEFT-202",
        status: "valid",
        created_at: "2026-11-10T10:00:00Z",
      },
      // Reversed payment (must be excluded)
      {
        id: "pay-reversed",
        invoice_id: "inv-overdue",
        amount_paise: 68000,
        payment_method: "cash",
        payment_date: "2026-11-15",
        transaction_reference: null,
        status: "reversed",
        created_at: "2026-11-15T10:00:00Z",
      },
      // Out-of-range payment in Sep (must be excluded)
      {
        id: "pay-sep",
        invoice_id: "inv-sep",
        amount_paise: 100000,
        payment_method: "upi",
        payment_date: "2026-09-30",
        transaction_reference: "UPI-000",
        status: "valid",
        created_at: "2026-09-30T10:00:00Z",
      },
    ];

    const result = computeReportsData({
      invoices,
      payments,
      customers,
      range: { from: "2026-10-01", to: "2026-11-26" },
      todayIst: "2026-11-26",
    });

    // Revenue checks: 236000 + 118000 + 59000 = 413000
    expect(result.revenue.totalInvoicedPaise).toBe(413000);
    // Tax: 36000 + 18000 + 9000 = 63000
    expect(result.revenue.totalTaxPaise).toBe(63000);
    // Collected: 236000 + 50000 = 286000
    expect(result.revenue.totalCollectedPaise).toBe(286000);
    // Outstanding: 0 + 68000 + 59000 = 127000
    expect(result.revenue.outstandingPaise).toBe(127000);

    // Monthly trends cover Oct and Nov 2026
    expect(result.revenue.monthlyTrends).toEqual([
      {
        monthKey: "2026-10",
        monthLabel: "Oct 26",
        revenuePaise: 236000,
        collectionPaise: 236000,
      },
      {
        monthKey: "2026-11",
        monthLabel: "Nov 26",
        revenuePaise: 177000, // 118000 + 59000
        collectionPaise: 50000,
      },
    ]);

    // Invoice report counts (5 in-range invoices)
    expect(result.invoiceReport.totalInvoices).toBe(5);
    expect(result.invoiceReport.paidInvoices).toBe(1);
    expect(result.invoiceReport.unpaidInvoices).toBe(2); // inv-overdue + inv-sent
    expect(result.invoiceReport.overdueInvoices).toBe(1); // inv-overdue
    expect(result.invoiceReport.cancelledInvoices).toBe(1);
    expect(result.invoiceReport.draftInvoices).toBe(1);
    expect(result.invoiceReport.rows.map((r) => r.id)).toEqual([
      "inv-cancelled",
      "inv-draft",
      "inv-sent",
      "inv-overdue",
      "inv-paid",
    ]);

    // Customer report
    expect(result.customerReport.rows).toHaveLength(2);
    const sharma = result.customerReport.rows[0];
    expect(sharma.customerId).toBe("cust-1");
    expect(sharma.customerName).toBe("Sharma Traders");
    expect(sharma.invoiceCount).toBe(2); // inv-paid + inv-overdue (excludes cancelled)
    expect(sharma.invoicedPaise).toBe(354000);
    expect(sharma.collectedPaise).toBe(286000);
    expect(sharma.outstandingPaise).toBe(68000);
    expect(sharma.recentPayments.map((p) => p.id)).toEqual(["pay-2", "pay-1"]);

    const anita = result.customerReport.rows[1];
    expect(anita.customerId).toBe("cust-2");
    expect(anita.customerName).toBe("Anita Verma");
    expect(anita.invoiceCount).toBe(1); // excludes draft
    expect(anita.invoicedPaise).toBe(59000);
    expect(anita.collectedPaise).toBe(0);
    expect(anita.outstandingPaise).toBe(59000);
    expect(anita.recentPayments).toEqual([]);
  });
  it("caps monthlyTrends at 120 months for multi-decade custom ranges", () => {
    const result = computeReportsData({
      invoices: [],
      payments: [],
      customers: [],
      range: { from: "2000-01-01", to: "2026-11-26" },
      todayIst: "2026-11-26",
    });

    expect(result.revenue.monthlyTrends).toHaveLength(120);
    expect(result.revenue.monthlyTrends[0].monthKey).toBe("2000-01");
    expect(result.revenue.monthlyTrends[119].monthKey).toBe("2009-12");
  });
});

describe("getReportsData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("queries invoices, valid payments, and customers scoped to businessId and date range", async () => {
    const rangeInvoices = vi.fn().mockResolvedValue({ data: [], error: null });
    const lteInvoices = vi.fn(() => ({
      order: vi.fn(() => ({
        order: vi.fn(() => ({
          order: vi.fn(() => ({ range: rangeInvoices })),
        })),
      })),
    }));
    const gteInvoices = vi.fn(() => ({ lte: lteInvoices }));
    const eqInvoices = vi.fn(() => ({ gte: gteInvoices }));

    const rangePayments = vi.fn().mockResolvedValue({ data: [], error: null });
    const ltePayments = vi.fn(() => ({
      order: vi.fn(() => ({
        order: vi.fn(() => ({
          order: vi.fn(() => ({ range: rangePayments })),
        })),
      })),
    }));
    const gtePayments = vi.fn(() => ({ lte: ltePayments }));
    const eqPaymentsStatus = vi.fn(() => ({ gte: gtePayments }));
    const eqPaymentsBiz = vi.fn(() => ({ eq: eqPaymentsStatus }));

    const rangeCustomers = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqCustomers = vi.fn(() => ({
      order: vi.fn(() => ({ range: rangeCustomers })),
    }));

    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return { select: () => ({ eq: eqInvoices }) };
      }
      if (table === "payments") {
        return { select: () => ({ eq: eqPaymentsBiz }) };
      }
      if (table === "customers") {
        return { select: () => ({ eq: eqCustomers }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const data = await getReportsData("biz-123", {
      from: "2026-11-01",
      to: "2026-11-26",
    });

    expect(eqInvoices).toHaveBeenCalledWith("business_id", "biz-123");
    expect(gteInvoices).toHaveBeenCalledWith("invoice_date", "2026-11-01");
    expect(lteInvoices).toHaveBeenCalledWith("invoice_date", "2026-11-26");
    expect(rangeInvoices).toHaveBeenCalledWith(0, 999);

    expect(eqPaymentsBiz).toHaveBeenCalledWith("business_id", "biz-123");
    expect(eqPaymentsStatus).toHaveBeenCalledWith("status", "valid");
    expect(gtePayments).toHaveBeenCalledWith("payment_date", "2026-11-01");
    expect(ltePayments).toHaveBeenCalledWith("payment_date", "2026-11-26");
    expect(rangePayments).toHaveBeenCalledWith(0, 999);

    expect(eqCustomers).toHaveBeenCalledWith("business_id", "biz-123");
    expect(rangeCustomers).toHaveBeenCalledWith(0, 999);
    expect(data.revenue.totalInvoicedPaise).toBe(0);
    expect(data.revenue.monthlyTrends).toHaveLength(1);
  });
});

describe("buildReportCsv", () => {
  it("exports revenue, invoices, and customers CSVs with INR decimal amounts and formula safety", () => {
    const data = computeReportsData({
      invoices: [
        makeInvoice({
          id: "inv-1",
          invoice_number: "INV-2026-0001",
          reference_number: "=CMD()",
          customer_id: "cust-1",
          customer_snapshot: {
            id: "cust-1",
            name: "Evil",
            business_name: "=SUM(1,2)",
            email: null,
            phone: null,
            billing_address: null,
            state: null,
            pincode: null,
            gstin: null,
          },
          invoice_date: "2026-11-10",
          due_date: "2026-11-20",
          subtotal_paise: 100000,
          tax_paise: 18000,
          total_paise: 118000,
          amount_paid_paise: 50000,
          outstanding_paise: 68000,
          status: "partially_paid",
        }),
      ],
      payments: [
        {
          id: "pay-1",
          invoice_id: "inv-1",
          amount_paise: 50000,
          payment_method: "upi",
          payment_date: "2026-11-12",
          transaction_reference: null,
          status: "valid",
          created_at: "2026-11-12T10:00:00Z",
        },
      ],
      customers: [],
      range: { from: "2026-11-01", to: "2026-11-26" },
      todayIst: "2026-11-26",
    });

    const revenueCsv = buildReportCsv("revenue", data);
    expect(revenueCsv).toContain("Month,Month Key,Invoiced (INR),Collected (INR)");
    expect(revenueCsv).toContain("Nov 26,2026-11,1180.00,500.00");

    const invoicesCsv = buildReportCsv("invoices", data);
    expect(invoicesCsv).toContain("INV-2026-0001,'=CMD(),\"'=SUM(1,2)\"");
    expect(invoicesCsv).toContain("1000.00,180.00,1180.00,500.00,680.00");

    const customersCsv = buildReportCsv("customers", data);
    expect(customersCsv).toContain("\"'=SUM(1,2)\",,,,1,1180.00,500.00,680.00");
  });
});

describe("GET /api/reports/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetBusinessBillingContext.mockResolvedValue({
      subscription: null,
      effectiveTier: "pro",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 0,
      activeCustomersCount: 0,
    });
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const req = new NextRequest(
      "http://localhost:3000/api/reports/export?type=revenue&preset=this_month",
    );
    const res = await exportReportsGet(req);
    expect(res.status).toBe(401);
  });

  it("returns 404 when user has no business workspace", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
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
    expect(res.status).toBe(404);
  });

  it("returns 400 on invalid type or custom range", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi
                .fn()
                .mockResolvedValue({ data: { id: "biz-1" }, error: null }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const badTypeReq = new NextRequest(
      "http://localhost:3000/api/reports/export?type=unknown&preset=this_month",
    );
    expect((await exportReportsGet(badTypeReq)).status).toBe(400);

    const badRangeReq = new NextRequest(
      "http://localhost:3000/api/reports/export?type=invoices&preset=custom&from=2026-11-20&to=2026-11-10",
    );
    expect((await exportReportsGet(badRangeReq)).status).toBe(400);
  });

  it("streams text/csv with attachment disposition for valid request", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi
                .fn()
                .mockResolvedValue({ data: { id: "biz-1" }, error: null }),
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
                        range: vi.fn().mockResolvedValue({ data: [], error: null }),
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
                          range: vi.fn().mockResolvedValue({ data: [], error: null }),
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
                range: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const req = new NextRequest(
      "http://localhost:3000/api/reports/export?type=customers&preset=custom&from=2026-11-01&to=2026-11-26",
    );
    const res = await exportReportsGet(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="hisaabpro-customers-report-2026-11-01-to-2026-11-26.csv"',
    );
    const body = await res.text();
    expect(body).toContain(
      "Customer,Email,Phone,GSTIN,Finalized Invoices,Invoiced (INR),Collected (INR),Outstanding (INR)",
    );
  });
});
