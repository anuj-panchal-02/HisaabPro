import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBusiness = vi.fn();
const mockRevalidatePath = vi.fn();
const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mockRevalidatePath(path),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

import { logReminderInitiatedAction } from "@/actions/reminders";
import { getInvoiceDetail } from "@/lib/queries/invoices";
import type { Business, ReminderLogRow } from "@/types/database";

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

const SAMPLE_LOG: ReminderLogRow = {
  id: "55555555-5555-4555-8555-555555555555",
  business_id: BUSINESS.id,
  invoice_id: INVOICE_ID,
  reminder_type: "gentle",
  channel: "whatsapp",
  message_preview: "Hi Rohan, gentle reminder for INV-2026-0042",
  initiated_at: "2026-11-26T10:30:00Z",
  initiated_by: "user-1",
  status: "initiated",
};

describe("logReminderInitiatedAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue(BUSINESS);
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
  });

  it("rejects invalid invoiceId or empty messagePreview without querying DB", async () => {
    const badIdResult = await logReminderInitiatedAction({
      invoiceId: "not-a-uuid",
      reminderType: "invoice_share",
      messagePreview: "Hello",
    });
    expect(badIdResult.success).toBe(false);
    expect(badIdResult.error).toMatch(/invalid/i);
    expect(mockFrom).not.toHaveBeenCalled();

    const emptyMsgResult = await logReminderInitiatedAction({
      invoiceId: INVOICE_ID,
      reminderType: "gentle",
      messagePreview: "   ",
    });
    expect(emptyMsgResult.success).toBe(false);
    expect(emptyMsgResult.error).toMatch(/message/i);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns unauthorized error when auth user is missing", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const result = await logReminderInitiatedAction({
      invoiceId: INVOICE_ID,
      reminderType: "invoice_share",
      messagePreview: "Invoice share message",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/signed in/i);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("rejects when invoice does not belong to current business", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const result = await logReminderInitiatedAction({
      invoiceId: INVOICE_ID,
      reminderType: "due_today",
      messagePreview: "Due today reminder",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects draft invoices before inserting reminder log", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: INVOICE_ID, status: "draft" },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const result = await logReminderInitiatedAction({
      invoiceId: INVOICE_ID,
      reminderType: "invoice_share",
      messagePreview: "Draft invoice share",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/draft|finalized/i);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("logs initiated WhatsApp reminder for finalized invoice and revalidates invoice detail", async () => {
    const insertPayloadSpy = vi.fn();

    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: INVOICE_ID, status: "sent" },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "reminder_logs") {
        return {
          insert: (payload: unknown) => {
            insertPayloadSpy(payload);
            return {
              select: () => ({
                single: async () => ({ data: SAMPLE_LOG, error: null }),
              }),
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const result = await logReminderInitiatedAction({
      invoiceId: INVOICE_ID,
      reminderType: "gentle",
      messagePreview: "  Hi Rohan, gentle reminder for INV-2026-0042  ",
    });

    expect(result.success).toBe(true);
    expect(result.reminderLog).toEqual(SAMPLE_LOG);
    expect(insertPayloadSpy).toHaveBeenCalledWith({
      business_id: BUSINESS.id,
      invoice_id: INVOICE_ID,
      reminder_type: "gentle",
      channel: "whatsapp",
      message_preview: "Hi Rohan, gentle reminder for INV-2026-0042",
      initiated_by: "user-1",
      status: "initiated",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/invoices/${INVOICE_ID}`);
  });

  it("handles reminder_logs insert errors gracefully", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: INVOICE_ID, status: "partially_paid" },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "reminder_logs") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { message: "DB write failed" },
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const result = await logReminderInitiatedAction({
      invoiceId: INVOICE_ID,
      reminderType: "overdue",
      messagePreview: "Overdue notice",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unable to log/i);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("getInvoiceDetail reminder_logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches reminder_logs ordered by initiated_at descending", async () => {
    const orderSpy = vi.fn().mockResolvedValue({
      data: [SAMPLE_LOG],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: INVOICE_ID,
                    business_id: BUSINESS.id,
                    customer_id: null,
                    invoice_number: "INV-2026-0042",
                    reference_number: null,
                    invoice_date: "2026-11-26",
                    due_date: "2026-12-10",
                    tax_type: "none",
                    subtotal_paise: 100_000,
                    discount_paise: 0,
                    additional_charges_paise: 0,
                    tax_paise: 0,
                    cgst_paise: 0,
                    sgst_paise: 0,
                    igst_paise: 0,
                    total_paise: 100_000,
                    amount_paid_paise: 0,
                    outstanding_paise: 100_000,
                    notes: null,
                    terms: null,
                    status: "sent",
                    share_token: "token123",
                    business_snapshot: null,
                    customer_snapshot: null,
                    finalized_at: "2026-11-26T00:00:00Z",
                    cancelled_at: null,
                    created_at: "2026-11-26T00:00:00Z",
                    updated_at: "2026-11-26T00:00:00Z",
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "invoice_items") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === "payments") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  order: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "reminder_logs") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: orderSpy,
              }),
            }),
          }),
        };
      }
      if (table === "business_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const detail = await getInvoiceDetail(BUSINESS.id, INVOICE_ID);

    expect(detail?.reminder_logs).toEqual([SAMPLE_LOG]);
    expect(orderSpy).toHaveBeenCalledWith("initiated_at", {
      ascending: false,
    });
  });
});
