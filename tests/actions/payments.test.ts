import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBusiness = vi.fn();
const mockRevalidatePath = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mockRevalidatePath(path),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: mockRpc,
  })),
}));

import {
  recordPaymentAction,
  reversePaymentAction,
} from "@/actions/payments";
import {
  computePaymentSummary,
  filterPayments,
  type PaymentLedgerItem,
} from "@/lib/queries/payments";
import type { Business, PaymentRow } from "@/types/database";

const BUSINESS: Business = {
  id: "11111111-1111-4111-8111-111111111111",
  owner_id: "user-1",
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

const INVOICE_ID = "33333333-3333-4333-8333-333333333333";
const PAYMENT_ID = "44444444-4444-4444-8444-444444444444";

const SAMPLE_PAYMENT: PaymentRow = {
  id: PAYMENT_ID,
  business_id: BUSINESS.id,
  invoice_id: INVOICE_ID,
  amount_paise: 59_000,
  payment_method: "upi",
  payment_date: "2026-11-26",
  transaction_reference: "UPI123456",
  notes: "Part payment",
  status: "valid",
  reversal_reason: null,
  reversed_at: null,
  created_at: "2026-11-26T10:00:00Z",
  updated_at: "2026-11-26T10:00:00Z",
};

describe("payment server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue(BUSINESS);
  });

  it("recordPaymentAction calls record_payment RPC with validated integer paise and revalidates paths", async () => {
    mockRpc.mockResolvedValue({ data: SAMPLE_PAYMENT, error: null });

    const result = await recordPaymentAction({
      invoice_id: INVOICE_ID,
      amount_paise: 59_000,
      payment_method: "upi",
      payment_date: "2026-11-26",
      transaction_reference: "  UPI123456  ",
      notes: "   ",
    });

    expect(result.success).toBe(true);
    expect(result.payment).toEqual(SAMPLE_PAYMENT);
    expect(mockRequireBusiness).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("record_payment", {
      p_invoice_id: INVOICE_ID,
      p_amount_paise: 59_000,
      p_payment_method: "upi",
      p_payment_date: "2026-11-26",
      p_transaction_reference: "UPI123456",
      p_notes: null,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/invoices");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/invoices/${INVOICE_ID}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/payments");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/customers");
  });

  it("recordPaymentAction rejects invalid client input before calling RPC", async () => {
    const result = await recordPaymentAction({
      invoice_id: INVOICE_ID,
      amount_paise: 0,
      payment_method: "upi",
      payment_date: "2026-11-26",
    });

    expect(result.success).toBe(false);
    expect(result.fieldErrors?.amount_paise?.[0]).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("recordPaymentAction maps overpayment database error to a friendly message", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "Payment amount exceeds outstanding balance" },
    });

    const result = await recordPaymentAction({
      invoice_id: INVOICE_ID,
      amount_paise: 200_000,
      payment_method: "bank_transfer",
      payment_date: "2026-11-26",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/exceeds|outstanding balance/i);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("recordPaymentAction maps draft, paid, and cancelled invoice errors cleanly", async () => {
    const statusExpectations: Array<{ status: string; pattern: RegExp }> = [
      { status: "draft", pattern: /draft.*finalized/i },
      { status: "paid", pattern: /already.*paid/i },
      { status: "cancelled", pattern: /cancelled/i },
    ];

    for (const { status, pattern } of statusExpectations) {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          message: `Cannot record payment for invoice with status ${status}`,
        },
      });

      const result = await recordPaymentAction({
        invoice_id: INVOICE_ID,
        amount_paise: 10_000,
        payment_method: "cash",
        payment_date: "2026-11-26",
      });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(pattern);
    }
  });

  it("reversePaymentAction rejects empty or whitespace-only reversal reasons without calling RPC", async () => {
    const result = await reversePaymentAction({
      payment_id: PAYMENT_ID,
      reason: "   ",
    });

    expect(result.success).toBe(false);
    expect(result.fieldErrors?.reason?.[0]).toMatch(/at least 3 characters/i);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("reversePaymentAction calls reverse_payment RPC and revalidates all ledger paths", async () => {
    const reversedPayment: PaymentRow = {
      ...SAMPLE_PAYMENT,
      status: "reversed",
      reversal_reason: "Cheque bounced",
      reversed_at: "2026-11-26T12:00:00Z",
    };
    mockRpc.mockResolvedValue({ data: reversedPayment, error: null });

    const result = await reversePaymentAction({
      payment_id: PAYMENT_ID,
      reason: "  Cheque bounced  ",
    });

    expect(result.success).toBe(true);
    expect(result.payment).toEqual(reversedPayment);
    expect(mockRpc).toHaveBeenCalledWith("reverse_payment", {
      p_payment_id: PAYMENT_ID,
      p_reason: "Cheque bounced",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/invoices");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/invoices/${INVOICE_ID}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/payments");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/customers");
  });

  it("reversePaymentAction maps already-reversed database errors cleanly", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "Only valid payments can be reversed" },
    });

    const result = await reversePaymentAction({
      payment_id: PAYMENT_ID,
      reason: "Duplicate entry",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already.*reversed/i);
  });
});

describe("payment ledger query helpers", () => {
  const LEDGER_ITEMS: PaymentLedgerItem[] = [
    {
      ...SAMPLE_PAYMENT,
      id: "44444444-4444-4444-8444-444444444441",
      amount_paise: 50_000,
      payment_method: "upi",
      status: "valid",
      transaction_reference: "UPI-1001",
      invoice_number: "INV-2026-0001",
      customer_id: "22222222-2222-4222-8222-222222222221",
      customer_name: "Rohan Sharma",
      customer_business_name: "Sharma Traders",
    },
    {
      ...SAMPLE_PAYMENT,
      id: "44444444-4444-4444-8444-444444444442",
      amount_paise: 75_000,
      payment_method: "bank_transfer",
      status: "valid",
      transaction_reference: "NEFT-2002",
      invoice_number: "INV-2026-0002",
      customer_id: "22222222-2222-4222-8222-222222222222",
      customer_name: "Priya Nair",
      customer_business_name: null,
    },
    {
      ...SAMPLE_PAYMENT,
      id: "44444444-4444-4444-8444-444444444443",
      amount_paise: 30_000,
      payment_method: "cheque",
      status: "reversed",
      reversal_reason: "Cheque dishonored",
      reversed_at: "2026-11-26T12:00:00Z",
      transaction_reference: "CHQ-3003",
      invoice_number: "INV-2026-0003",
      customer_id: "22222222-2222-4222-8222-222222222223",
      customer_name: "Kiran Patel",
      customer_business_name: "Patel Logistics",
    },
  ];

  it("computePaymentSummary excludes reversed payments from totalCollectedPaise", () => {
    const summary = computePaymentSummary(LEDGER_ITEMS);

    expect(summary).toEqual({
      totalCollectedPaise: 125_000,
      validCount: 2,
      reversedCount: 1,
      totalReversedPaise: 30_000,
    });
  });

  it("filterPayments filters by status, method, and search query", () => {
    expect(filterPayments(LEDGER_ITEMS, { status: "reversed" })).toHaveLength(
      1,
    );
    expect(
      filterPayments(LEDGER_ITEMS, { method: "bank_transfer" }),
    ).toHaveLength(1);
    expect(
      filterPayments(LEDGER_ITEMS, { search: "sharma" }),
    ).toHaveLength(1);
    expect(
      filterPayments(LEDGER_ITEMS, { search: "neft-2002" }),
    ).toHaveLength(1);
    expect(
      filterPayments(LEDGER_ITEMS, { status: "valid", search: "dishonored" }),
    ).toHaveLength(0);
  });
});
