import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

import {
  computeDashboardData,
  getDashboardData,
  type DashboardCustomerSource,
  type DashboardInvoiceSource,
  type DashboardPaymentSource,
} from "@/lib/queries/dashboard";

function makeInvoice(
  overrides: Partial<DashboardInvoiceSource> = {},
): DashboardInvoiceSource {
  return {
    id: "inv-1",
    invoice_number: "INV-2026-0001",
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
    total_paise: 118000,
    amount_paid_paise: 0,
    outstanding_paise: 118000,
    status: "sent",
    created_at: "2026-11-20T10:00:00Z",
    ...overrides,
  };
}

describe("computeDashboardData", () => {
  it("returns zeroed KPIs, 6 monthly buckets, and empty lists for a new business", () => {
    const result = computeDashboardData({
      invoices: [],
      payments: [],
      customers: [],
      todayIst: "2026-11-26",
    });

    expect(result.todayIst).toBe("2026-11-26");
    expect(result.kpis).toEqual({
      totalInvoicedPaise: 0,
      totalCollectedPaise: 0,
      outstandingPaise: 0,
      overduePaise: 0,
      overdueCount: 0,
      totalInvoices: 0,
      totalCustomers: 0,
    });
    expect(result.monthlySeries).toHaveLength(6);
    expect(result.monthlySeries.map((point) => point.monthKey)).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(
      result.monthlySeries.every(
        (point) => point.revenuePaise === 0 && point.collectionPaise === 0,
      ),
    ).toBe(true);
    expect(result.recentInvoices).toEqual([]);
    expect(result.upcomingPayments).toEqual([]);
    expect(result.overdueInvoices).toEqual([]);
  });

  it("computes revenue, collections, outstanding, overdue, and upcoming payments accurately", () => {
    const customers: DashboardCustomerSource[] = [
      { id: "cust-1", name: "Rajesh Sharma", business_name: "Sharma Traders", archived_at: null },
      { id: "cust-2", name: "Anita Verma", business_name: null, archived_at: null },
      { id: "cust-3", name: "Old Client", business_name: "Old Co", archived_at: "2026-10-01T00:00:00Z" },
    ];

    const invoices: DashboardInvoiceSource[] = [
      // Overdue invoice (due yesterday)
      makeInvoice({
        id: "inv-overdue",
        invoice_number: "INV-2026-0001",
        invoice_date: "2026-10-15",
        due_date: "2026-11-25",
        total_paise: 500000,
        amount_paid_paise: 200000,
        outstanding_paise: 300000,
        status: "partially_paid",
        created_at: "2026-10-15T09:00:00Z",
      }),
      // Upcoming due today
      makeInvoice({
        id: "inv-due-today",
        invoice_number: "INV-2026-0002",
        customer_id: "cust-2",
        customer_snapshot: null,
        invoice_date: "2026-11-11",
        due_date: "2026-11-26",
        total_paise: 250000,
        amount_paid_paise: 0,
        outstanding_paise: 250000,
        status: "sent",
        created_at: "2026-11-11T09:00:00Z",
      }),
      // Upcoming due in exactly 7 days (boundary inclusive)
      makeInvoice({
        id: "inv-due-7d",
        invoice_number: "INV-2026-0003",
        invoice_date: "2026-11-18",
        due_date: "2026-12-03",
        total_paise: 150000,
        amount_paid_paise: 50000,
        outstanding_paise: 100000,
        status: "partially_paid",
        created_at: "2026-11-18T09:00:00Z",
      }),
      // Due in 8 days (outside 7-day upcoming window, still outstanding)
      makeInvoice({
        id: "inv-due-8d",
        invoice_number: "INV-2026-0004",
        invoice_date: "2026-11-22",
        due_date: "2026-12-04",
        total_paise: 100000,
        amount_paid_paise: 0,
        outstanding_paise: 100000,
        status: "sent",
        created_at: "2026-11-22T09:00:00Z",
      }),
      // Paid invoice
      makeInvoice({
        id: "inv-paid",
        invoice_number: "INV-2026-0005",
        invoice_date: "2026-09-10",
        due_date: "2026-09-25",
        total_paise: 300000,
        amount_paid_paise: 300000,
        outstanding_paise: 0,
        status: "paid",
        created_at: "2026-09-10T09:00:00Z",
      }),
      // Draft invoice (excluded from revenue/outstanding/overdue/upcoming)
      makeInvoice({
        id: "inv-draft",
        invoice_number: null,
        customer_id: "cust-3",
        customer_snapshot: null,
        invoice_date: "2026-11-26",
        due_date: "2026-11-20",
        total_paise: 999900,
        amount_paid_paise: 0,
        outstanding_paise: 999900,
        status: "draft",
        created_at: "2026-11-26T08:00:00Z",
      }),
      // Cancelled invoice (excluded from revenue/outstanding/overdue/upcoming)
      makeInvoice({
        id: "inv-cancelled",
        invoice_number: "INV-2026-0006",
        invoice_date: "2026-11-24",
        due_date: "2026-11-25",
        total_paise: 777700,
        amount_paid_paise: 0,
        outstanding_paise: 777700,
        status: "cancelled",
        created_at: "2026-11-24T08:00:00Z",
      }),
    ];

    const payments: DashboardPaymentSource[] = [
      { id: "pay-1", amount_paise: 300000, payment_date: "2026-09-15", status: "valid" },
      { id: "pay-2", amount_paise: 200000, payment_date: "2026-10-20", status: "valid" },
      { id: "pay-3", amount_paise: 50000, payment_date: "2026-11-19", status: "valid" },
      // Reversed payment must be excluded
      { id: "pay-4", amount_paise: 99000, payment_date: "2026-11-20", status: "reversed" },
    ];

    const result = computeDashboardData({
      invoices,
      payments,
      customers,
      todayIst: "2026-11-26",
    });

    // Finalized non-cancelled invoices: 500000 + 250000 + 150000 + 100000 + 300000 = 1300000
    expect(result.kpis.totalInvoicedPaise).toBe(1300000);
    // Valid payments: 300000 + 200000 + 50000 = 550000
    expect(result.kpis.totalCollectedPaise).toBe(550000);
    // Outstanding on finalized non-cancelled: 300000 + 250000 + 100000 + 100000 + 0 = 750000
    expect(result.kpis.outstandingPaise).toBe(750000);
    // Overdue: inv-overdue = 300000
    expect(result.kpis.overduePaise).toBe(300000);
    expect(result.kpis.overdueCount).toBe(1);
    // Total invoices includes all 7 rows
    expect(result.kpis.totalInvoices).toBe(7);
    // Active (non-archived) customers = 2
    expect(result.kpis.totalCustomers).toBe(2);

    // Monthly series checks
    const sep = result.monthlySeries.find((m) => m.monthKey === "2026-09");
    const oct = result.monthlySeries.find((m) => m.monthKey === "2026-10");
    const nov = result.monthlySeries.find((m) => m.monthKey === "2026-11");
    expect(sep?.revenuePaise).toBe(300000);
    expect(sep?.collectionPaise).toBe(300000);
    expect(oct?.revenuePaise).toBe(500000);
    expect(oct?.collectionPaise).toBe(200000);
    expect(nov?.revenuePaise).toBe(500000); // 250000 + 150000 + 100000
    expect(nov?.collectionPaise).toBe(50000);

    // Upcoming payments sorted by due_date ASC
    expect(result.upcomingPayments.map((i) => i.id)).toEqual([
      "inv-due-today",
      "inv-due-7d",
    ]);
    expect(result.upcomingPayments[0].customer_name).toBe("Anita Verma");

    // Overdue invoices
    expect(result.overdueInvoices.map((i) => i.id)).toEqual(["inv-overdue"]);
    expect(result.overdueInvoices[0].effective_status).toBe("overdue");

    // Recent invoices (latest 5 by invoice_date DESC)
    expect(result.recentInvoices).toHaveLength(5);
    expect(result.recentInvoices[0].id).toBe("inv-draft");
    expect(result.recentInvoices[0].customer_name).toBe("Old Co");
    expect(result.recentInvoices[0].effective_status).toBe("draft");
  });
});

describe("getDashboardData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("queries invoices, valid payments, and customers scoped to businessId", async () => {
    const invRange = vi.fn().mockResolvedValue({ data: [], error: null });
    const invOrderId = vi.fn(() => ({ range: invRange }));
    const invOrderCreated = vi.fn(() => ({ order: invOrderId }));
    const invOrderDate = vi.fn(() => ({ order: invOrderCreated }));
    const eqInvoices = vi.fn(() => ({ order: invOrderDate }));

    const payRange = vi.fn().mockResolvedValue({ data: [], error: null });
    const payOrderId = vi.fn(() => ({ range: payRange }));
    const payOrderDate = vi.fn(() => ({ order: payOrderId }));
    const eqPaymentsStatus = vi.fn(() => ({ order: payOrderDate }));
    const eqPaymentsBiz = vi.fn(() => ({ eq: eqPaymentsStatus }));

    const custRange = vi.fn().mockResolvedValue({ data: [], error: null });
    const custOrderId = vi.fn(() => ({ range: custRange }));
    const eqCustomers = vi.fn(() => ({ order: custOrderId }));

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

    const data = await getDashboardData("biz-123", new Date("2026-11-26T10:00:00Z"));

    expect(eqInvoices).toHaveBeenCalledWith("business_id", "biz-123");
    expect(eqPaymentsBiz).toHaveBeenCalledWith("business_id", "biz-123");
    expect(eqPaymentsStatus).toHaveBeenCalledWith("status", "valid");
    expect(eqCustomers).toHaveBeenCalledWith("business_id", "biz-123");
    expect(invRange).toHaveBeenCalledWith(0, 999);
    expect(payRange).toHaveBeenCalledWith(0, 999);
    expect(custRange).toHaveBeenCalledWith(0, 999);
    expect(data.todayIst).toBe("2026-11-26");
    expect(data.kpis.totalInvoices).toBe(0);
  });

  it("throws when a database query fails instead of returning fake zeroes", async () => {
    const makeEmptyPagedChain = () => ({
      order: vi.fn(() => ({
        order: vi.fn(() => ({
          range: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      })),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: vi.fn(() => ({
              order: vi.fn(() => ({
                order: vi.fn(() => ({
                  order: vi.fn(() => ({
                    range: vi.fn().mockResolvedValue({
                      data: null,
                      error: { message: "permission denied" },
                    }),
                  })),
                })),
              })),
            })),
          }),
        };
      }
      if (table === "payments") {
        return {
          select: () => ({
            eq: vi.fn(() => ({
              eq: vi.fn(makeEmptyPagedChain),
            })),
          }),
        };
      }
      return {
        select: () => ({
          eq: vi.fn(makeEmptyPagedChain),
        }),
      };
    });

    await expect(getDashboardData("biz-123")).rejects.toThrow(
      "Failed to load dashboard invoices: permission denied",
    );
  });
});
