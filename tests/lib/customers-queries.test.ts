import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

import {
  computeCustomerDetailData,
  computeCustomersWithMetrics,
  getCustomerDetail,
  getCustomersWithMetrics,
  type CustomerInvoiceMetricSource,
  type CustomerLedgerInvoiceSource,
} from "@/lib/queries/customers";
import type { Customer } from "@/types/database";

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: "cust-1",
    business_id: "biz-1",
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
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...overrides,
  };
}

describe("computeCustomersWithMetrics", () => {
  it("aggregates finalized non-cancelled invoiced, paid, and outstanding paise per customer", () => {
    const customers: Customer[] = [
      makeCustomer({ id: "cust-b", name: "Zara Khan", business_name: null }),
      makeCustomer({ id: "cust-a", name: "Anita Verma", archived_at: "2026-11-15T00:00:00Z" }),
    ];

    const invoices: CustomerInvoiceMetricSource[] = [
      {
        customer_id: "cust-a",
        status: "partially_paid",
        total_paise: 500000,
        amount_paid_paise: 200000,
        outstanding_paise: 300000,
      },
      {
        customer_id: "cust-a",
        status: "paid",
        total_paise: 250000,
        amount_paid_paise: 250000,
        outstanding_paise: 0,
      },
      // Draft and cancelled must not inflate invoiced/paid/outstanding totals
      {
        customer_id: "cust-a",
        status: "draft",
        total_paise: 999900,
        amount_paid_paise: 0,
        outstanding_paise: 999900,
      },
      {
        customer_id: "cust-a",
        status: "cancelled",
        total_paise: 888800,
        amount_paid_paise: 0,
        outstanding_paise: 888800,
      },
      {
        customer_id: null,
        status: "sent",
        total_paise: 100000,
        amount_paid_paise: 0,
        outstanding_paise: 100000,
      },
    ];

    const result = computeCustomersWithMetrics({ customers, invoices });

    // Sorted alphabetically by name
    expect(result.map((c) => c.id)).toEqual(["cust-a", "cust-b"]);
    expect(result[0].metrics).toEqual({
      invoiceCount: 4,
      totalInvoicedPaise: 750000,
      totalPaidPaise: 450000,
      outstandingPaise: 300000,
    });
    expect(result[1].metrics).toEqual({
      invoiceCount: 0,
      totalInvoicedPaise: 0,
      totalPaidPaise: 0,
      outstandingPaise: 0,
    });
  });
});

describe("computeCustomerDetailData", () => {
  it("computes customer ledger metrics, derives IST effective statuses, and sorts invoices newest first", () => {
    const customer = makeCustomer({ id: "cust-1" });
    const invoices: CustomerLedgerInvoiceSource[] = [
      {
        id: "inv-old-overdue",
        customer_id: "cust-1",
        invoice_number: "INV-2026-0001",
        reference_number: null,
        invoice_date: "2026-10-15",
        due_date: "2026-11-25",
        total_paise: 300000,
        amount_paid_paise: 100000,
        outstanding_paise: 200000,
        status: "partially_paid",
        created_at: "2026-10-15T10:00:00Z",
      },
      {
        id: "inv-draft",
        customer_id: "cust-1",
        invoice_number: null,
        reference_number: "PO-10",
        invoice_date: "2026-11-26",
        due_date: "2026-11-20",
        total_paise: 150000,
        amount_paid_paise: 0,
        outstanding_paise: 150000,
        status: "draft",
        created_at: "2026-11-26T09:00:00Z",
      },
      {
        id: "inv-sent",
        customer_id: "cust-1",
        invoice_number: "INV-2026-0002",
        reference_number: "PO-11",
        invoice_date: "2026-11-26",
        due_date: "2026-12-05",
        total_paise: 200000,
        amount_paid_paise: 0,
        outstanding_paise: 200000,
        status: "sent",
        created_at: "2026-11-26T11:00:00Z",
      },
    ];

    const detail = computeCustomerDetailData({
      customer,
      invoices,
      todayIst: "2026-11-26",
    });

    expect(detail.todayIst).toBe("2026-11-26");
    expect(detail.metrics).toEqual({
      invoiceCount: 3,
      totalInvoicedPaise: 500000,
      totalPaidPaise: 100000,
      outstandingPaise: 400000,
    });

    expect(detail.invoices.map((i) => i.id)).toEqual([
      "inv-sent",
      "inv-draft",
      "inv-old-overdue",
    ]);
    expect(detail.invoices[0].effective_status).toBe("sent");
    expect(detail.invoices[1].effective_status).toBe("draft");
    expect(detail.invoices[2].effective_status).toBe("overdue");
  });
});

describe("Supabase customer query functions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getCustomersWithMetrics scopes queries by business_id", async () => {
    const rangeCustomers = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqCustomers = vi.fn(() => ({
      order: vi.fn(() => ({ range: rangeCustomers })),
    }));
    const rangeInvoices = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqInvoices = vi.fn(() => ({
      order: vi.fn(() => ({ range: rangeInvoices })),
    }));

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return { select: () => ({ eq: eqCustomers }) };
      }
      if (table === "invoices") {
        return { select: () => ({ eq: eqInvoices }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const rows = await getCustomersWithMetrics("biz-1");

    expect(eqCustomers).toHaveBeenCalledWith("business_id", "biz-1");
    expect(eqInvoices).toHaveBeenCalledWith("business_id", "biz-1");
    expect(rangeCustomers).toHaveBeenCalledWith(0, 999);
    expect(rangeInvoices).toHaveBeenCalledWith(0, 999);
    expect(rows).toEqual([]);
  });

  it("getCustomersWithMetrics throws when a query fails", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return {
          select: () => ({
            eq: vi.fn(() => ({
              order: vi.fn(() => ({
                range: vi.fn().mockResolvedValue({
                  data: null,
                  error: { message: "db error" },
                }),
              })),
            })),
          }),
        };
      }
      return {
        select: () => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              range: vi.fn().mockResolvedValue({ data: [], error: null }),
            })),
          })),
        }),
      };
    });

    await expect(getCustomersWithMetrics("biz-1")).rejects.toThrow(
      "Failed to load customers: db error",
    );
  });

  it("getCustomerDetail returns null when customer does not belong to business", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eqCustBiz = vi.fn(() => ({ maybeSingle }));
    const eqCustId = vi.fn(() => ({ eq: eqCustBiz }));
    const rangeInvoices = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqInvCust = vi.fn(() => ({
      order: vi.fn(() => ({
        order: vi.fn(() => ({
          order: vi.fn(() => ({ range: rangeInvoices })),
        })),
      })),
    }));
    const eqInvBiz = vi.fn(() => ({ eq: eqInvCust }));

    mockFrom.mockImplementation((table: string) => {
      if (table === "customers") {
        return { select: () => ({ eq: eqCustId }) };
      }
      if (table === "invoices") {
        return { select: () => ({ eq: eqInvBiz }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const detail = await getCustomerDetail("biz-1", "cust-missing");
    expect(detail).toBeNull();
    expect(eqCustId).toHaveBeenCalledWith("id", "cust-missing");
    expect(eqCustBiz).toHaveBeenCalledWith("business_id", "biz-1");
  });
});
