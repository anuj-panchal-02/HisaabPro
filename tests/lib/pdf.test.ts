import { renderToBuffer } from "@react-pdf/renderer";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockGetBusinessPlanTier = vi.fn();
const mockGetPublicInvoiceByToken = vi.fn();

vi.mock("@/lib/queries/public-invoice", () => ({
  getPublicInvoiceByToken: (token: string) =>
    mockGetPublicInvoiceByToken(token),
}));

vi.mock("@/lib/queries/billing", () => ({
  getBusinessPlanTier: (businessId: string) =>
    mockGetBusinessPlanTier(businessId),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

vi.mock("@/lib/pdf/invoice-pdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/pdf/invoice-pdf")>();
  return {
    ...actual,
    InvoicePdfDocument: vi.fn((props) => actual.InvoicePdfDocument(props)),
  };
});

import { GET } from "@/app/api/invoices/[id]/pdf/route";
import { GET as publicPdfGET } from "@/app/api/public-invoices/[token]/pdf/route";
import {
  InvoicePdfDocument,
  resolveSafeLogoDataUri,
} from "@/lib/pdf/invoice-pdf";
import { getPublicInvoiceByToken } from "@/lib/queries/public-invoice";
import { getInvoiceDetail } from "@/lib/queries/invoices";
import type {
  Business,
  BusinessSnapshot,
  CustomerSnapshot,
  InvoiceItemRow,
  InvoiceRow,
  PaymentInformation,
} from "@/types/database";

// Valid 1x1 transparent PNG data URI for logo rendering verification.
const SAMPLE_PNG_DATA_URI =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";
const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_PAYMENT_INFO: PaymentInformation = {
  upi_id: "mehtadigital@icici",
  upi_name: "Mehta Digital Studio",
  bank_name: "ICICI Bank",
  account_holder: "Mehta Digital Studio LLP",
  account_number: "000105012345",
  ifsc_code: "ICIC0000001",
  branch: "Nariman Point, Mumbai",
};

const SAMPLE_BUSINESS_SNAPSHOT: BusinessSnapshot = {
  id: BUSINESS_ID,
  business_name: "Mehta Digital Studio",
  owner_name: "Aarav Mehta",
  email: "billing@mehtadigital.in",
  phone: "919876543210",
  address: "402 Maker Chambers V, Nariman Point",
  state: "Maharashtra",
  pincode: "400021",
  gstin: "27AABCU9603R1ZM",
  logo_url: SAMPLE_PNG_DATA_URI,
  currency: "INR",
  payment_information: SAMPLE_PAYMENT_INFO,
};

const SAMPLE_CUSTOMER_SNAPSHOT: CustomerSnapshot = {
  id: CUSTOMER_ID,
  name: "Priya Sharma",
  business_name: "Kiran Retail Pvt Ltd",
  email: "accounts@kiranretail.in",
  phone: "919811223344",
  billing_address: "18 MG Road, Indiranagar",
  state: "Karnataka",
  pincode: "560038",
  gstin: "29AABCK1234F1Z5",
};

const SAMPLE_BUSINESS_ROW: Business = {
  id: BUSINESS_ID,
  owner_id: "user-1",
  business_name: "Live Business Name (Should Not Override Snapshot)",
  owner_name: "Aarav Mehta",
  email: "live@mehtadigital.in",
  phone: "919876543210",
  address: "Live Address",
  state: "Maharashtra",
  pincode: "400001",
  gstin: "27AABCU9603R1ZM",
  logo_url: null,
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 43,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

function makeItem(index: number): InvoiceItemRow {
  return {
    id: `44444444-4444-4444-8444-${String(index).padStart(12, "0")}`,
    invoice_id: INVOICE_ID,
    sort_order: index,
    name: `Design & Engineering Retainer #${index + 1}`,
    description: "Monthly product design, frontend architecture, and QA support",
    quantity: 2,
    unit_price_paise: 150_000,
    discount_paise: 10_000,
    taxable_paise: 290_000,
    tax_rate_bps: 1800,
    tax_paise: 52_200,
    line_total_paise: 342_200,
    created_at: "2026-11-26T00:00:00Z",
    updated_at: "2026-11-26T00:00:00Z",
  };
}

const SAMPLE_INVOICE: InvoiceRow = {
  id: INVOICE_ID,
  business_id: BUSINESS_ID,
  customer_id: CUSTOMER_ID,
  invoice_number: "INV-2026-0042",
  reference_number: "PO-2026-88",
  invoice_date: "2026-11-26",
  due_date: "2026-12-11",
  tax_type: "cgst_sgst",
  subtotal_paise: 870_000,
  discount_paise: 20_000,
  additional_charges_paise: 15_000,
  tax_paise: 156_600,
  cgst_paise: 78_300,
  sgst_paise: 78_300,
  igst_paise: 0,
  total_paise: 1_021_600,
  amount_paid_paise: 500_000,
  outstanding_paise: 521_600,
  notes: "Thank you for your continued business.",
  terms: "Payment due within 15 days of invoice date.",
  status: "partially_paid",
  share_token: "share-token-123",
  business_snapshot: SAMPLE_BUSINESS_SNAPSHOT,
  customer_snapshot: SAMPLE_CUSTOMER_SNAPSHOT,
  finalized_at: "2026-11-26T10:00:00Z",
  cancelled_at: null,
  created_at: "2026-11-26T09:00:00Z",
  updated_at: "2026-11-26T10:00:00Z",
};

describe("PDF invoice generation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders a valid %PDF- buffer for a multi-item GST invoice", async () => {
    const items = [makeItem(0), makeItem(1), makeItem(2)];
    const buffer = await renderToBuffer(
      InvoicePdfDocument({
        invoice: SAMPLE_INVOICE,
        items,
        business: SAMPLE_BUSINESS_SNAPSHOT,
        customer: SAMPLE_CUSTOMER_SNAPSHOT,
        paymentInformation: SAMPLE_PAYMENT_INFO,
        effectiveStatus: "partially_paid",
      }),
    );

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(2000);
  });

  it("supports multi-page invoices with many line items cleanly", async () => {
    const manyItems = Array.from({ length: 28 }, (_, idx) => makeItem(idx));
    const buffer = await renderToBuffer(
      InvoicePdfDocument({
        invoice: SAMPLE_INVOICE,
        items: manyItems,
        business: SAMPLE_BUSINESS_SNAPSHOT,
        customer: SAMPLE_CUSTOMER_SNAPSHOT,
        effectiveStatus: "sent",
      }),
    );

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const pdfText = buffer.toString("latin1");
    const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? [];
    expect(pageMatches.length).toBeGreaterThan(1);
  });

  it("handles draft/no-tax invoices and unsupported WebP logo URLs without crashing", async () => {
    const draftNoTaxInvoice: InvoiceRow = {
      ...SAMPLE_INVOICE,
      invoice_number: null,
      reference_number: null,
      tax_type: "none",
      tax_paise: 0,
      cgst_paise: 0,
      sgst_paise: 0,
      igst_paise: 0,
      discount_paise: 0,
      additional_charges_paise: 0,
      amount_paid_paise: 0,
      outstanding_paise: 580_000,
      total_paise: 580_000,
      status: "draft",
      business_snapshot: null,
      customer_snapshot: null,
      finalized_at: null,
    };

    const buffer = await renderToBuffer(
      InvoicePdfDocument({
        invoice: draftNoTaxInvoice,
        items: [makeItem(0)],
        business: {
          ...SAMPLE_BUSINESS_ROW,
          logo_url: "https://example.com/logo.webp",
        },
        customer: null,
        effectiveStatus: "draft",
      }),
    );

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("resolveSafeLogoDataUri keeps PNG/JPEG data URIs and rejects invalid URLs", async () => {
    await expect(resolveSafeLogoDataUri(null)).resolves.toBeNull();
    await expect(resolveSafeLogoDataUri("not-a-url")).resolves.toBeNull();
    await expect(
      resolveSafeLogoDataUri("data:image/webp;base64,UklGRh4AAABXRUJQVlA4"),
    ).resolves.toBeNull();
    await expect(
      resolveSafeLogoDataUri(SAMPLE_PNG_DATA_URI),
    ).resolves.toBe(SAMPLE_PNG_DATA_URI);
  });

  it("resolveSafeLogoDataUri fetches valid HTTP PNG and JPEG logos as base64 data URIs", async () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
    ]);
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(pngBytes, {
          status: 200,
          headers: { "content-length": String(pngBytes.byteLength) },
        }),
      )
      .mockResolvedValueOnce(
        new Response(jpegBytes, {
          status: 200,
          headers: { "content-length": String(jpegBytes.byteLength) },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const pngUri = await resolveSafeLogoDataUri("https://cdn.example.com/logo.png");
    expect(pngUri).toBe(
      `data:image/png;base64,${Buffer.from(pngBytes).toString("base64")}`,
    );

    const jpegUri = await resolveSafeLogoDataUri("https://cdn.example.com/logo.jpg");
    expect(jpegUri).toBe(
      `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString("base64")}`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("resolveSafeLogoDataUri rejects HTTP WebP logos and payloads exceeding 2MB", async () => {
    const webpBytes = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ", "latin1");
    const overLimitBytes = new Uint8Array(2 * 1024 * 1024 + 1);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(webpBytes, { status: 200 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x89, 0x50]), {
          status: 200,
          headers: { "content-length": String(2 * 1024 * 1024 + 1) },
        }),
      )
      .mockResolvedValueOnce(new Response(overLimitBytes, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      resolveSafeLogoDataUri("https://cdn.example.com/logo.webp"),
    ).resolves.toBeNull();
    await expect(
      resolveSafeLogoDataUri("https://cdn.example.com/huge-header.png"),
    ).resolves.toBeNull();
    await expect(
      resolveSafeLogoDataUri("https://cdn.example.com/huge-body.png"),
    ).resolves.toBeNull();
  });

  it("resolveSafeLogoDataUri returns null on HTTP error, timeout, or network failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockRejectedValueOnce(new DOMException("The operation was aborted", "AbortError"))
      .mockRejectedValueOnce(new Error("ECONNRESET"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      resolveSafeLogoDataUri("https://cdn.example.com/missing.png"),
    ).resolves.toBeNull();
    await expect(
      resolveSafeLogoDataUri("https://cdn.example.com/slow.png"),
    ).resolves.toBeNull();
    await expect(
      resolveSafeLogoDataUri("https://cdn.example.com/offline.png"),
    ).resolves.toBeNull();
  });
});

describe("getInvoiceDetail UUID guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null immediately on invalid UUID without hitting Supabase", async () => {
    const result = await getInvoiceDetail(BUSINESS_ID, "not-a-valid-uuid");
    expect(result).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("GET /api/invoices/[id]/pdf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetBusinessPlanTier.mockResolvedValue("free");
  });

  it("returns 401 when the request is unauthenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const request = new NextRequest(
      `http://localhost:3000/api/invoices/${INVOICE_ID}/pdf`,
    );
    const response = await GET(request, {
      params: Promise.resolve({ id: INVOICE_ID }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 404 when invoiceId is invalid or belongs to another business", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "aarav@mehta.in" } },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: SAMPLE_BUSINESS_ROW,
                error: null,
              }),
            }),
          }),
        };
      }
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

    const invalidUuidRes = await GET(
      new NextRequest("http://localhost:3000/api/invoices/bad-id/pdf"),
      { params: Promise.resolve({ id: "bad-id" }) },
    );
    expect(invalidUuidRes.status).toBe(404);

    const otherTenantRes = await GET(
      new NextRequest(`http://localhost:3000/api/invoices/${INVOICE_ID}/pdf`),
      { params: Promise.resolve({ id: INVOICE_ID }) },
    );
    expect(otherTenantRes.status).toBe(404);
  });

  it("streams application/pdf with attachment and inline dispositions", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "aarav@mehta.in" } },
      error: null,
    });

    const items = [makeItem(0), makeItem(1)];

    mockFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: SAMPLE_BUSINESS_ROW,
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: SAMPLE_INVOICE,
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
              order: async () => ({ data: items, error: null }),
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
                order: async () => ({ data: [], error: null }),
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
      if (table === "customers") {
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

    const attachmentRes = await GET(
      new NextRequest(`http://localhost:3000/api/invoices/${INVOICE_ID}/pdf`),
      { params: Promise.resolve({ id: INVOICE_ID }) },
    );

    expect(attachmentRes.status).toBe(200);
    expect(attachmentRes.headers.get("Content-Type")).toBe("application/pdf");
    expect(attachmentRes.headers.get("Content-Disposition")).toBe(
      'attachment; filename="INV-2026-0042.pdf"',
    );
    const bytes = Buffer.from(await attachmentRes.arrayBuffer());
    expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const inlineRes = await GET(
      new NextRequest(
        `http://localhost:3000/api/invoices/${INVOICE_ID}/pdf?disposition=inline`,
      ),
      { params: Promise.resolve({ id: INVOICE_ID }) },
    );
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers.get("Content-Disposition")).toBe(
      'inline; filename="INV-2026-0042.pdf"',
    );
  });

  it("uses frozen business/customer/payment snapshots instead of live records for finalized invoices", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "aarav@mehta.in" } },
      error: null,
    });

    const liveCustomer = {
      id: CUSTOMER_ID,
      business_id: BUSINESS_ID,
      name: "Live Customer (Should Not Override Snapshot)",
      business_name: "Live Retail Co",
      email: "live@customer.in",
      phone: "919999999999",
      billing_address: "Live Customer Address",
      state: "Delhi",
      pincode: "110001",
      gstin: null,
      is_archived: false,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    };

    const liveSettings = {
      id: "55555555-5555-4555-8555-555555555555",
      business_id: BUSINESS_ID,
      default_tax_type: "cgst_sgst",
      default_tax_rate_bps: 1800,
      default_due_days: 15,
      default_notes: null,
      default_terms: null,
      payment_information: {
        upi_id: "live-override@upi",
      },
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: SAMPLE_BUSINESS_ROW,
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: SAMPLE_INVOICE,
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
              order: async () => ({ data: [makeItem(0)], error: null }),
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
                order: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "business_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: liveSettings, error: null }),
            }),
          }),
        };
      }
      if (table === "customers") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: liveCustomer, error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const response = await GET(
      new NextRequest(`http://localhost:3000/api/invoices/${INVOICE_ID}/pdf`),
      { params: Promise.resolve({ id: INVOICE_ID }) },
    );

    expect(response.status).toBe(200);
    expect(InvoicePdfDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        business: SAMPLE_BUSINESS_SNAPSHOT,
        customer: SAMPLE_CUSTOMER_SNAPSHOT,
        paymentInformation: SAMPLE_PAYMENT_INFO,
        logoSource: SAMPLE_PNG_DATA_URI,
        showBranding: true,
      }),
    );

    vi.mocked(InvoicePdfDocument).mockClear();
    mockGetBusinessPlanTier.mockResolvedValueOnce("pro");

    const proResponse = await GET(
      new NextRequest(`http://localhost:3000/api/invoices/${INVOICE_ID}/pdf`),
      { params: Promise.resolve({ id: INVOICE_ID }) },
    );

    expect(proResponse.status).toBe(200);
    expect(InvoicePdfDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        showBranding: false,
      }),
    );
  });

  it("public PDF route returns 404 for invalid tokens and streams %PDF- for valid public tokens", async () => {
    mockGetPublicInvoiceByToken.mockResolvedValueOnce(null);
    const missingRes = await publicPdfGET(
      new NextRequest("http://localhost:3000/api/public-invoices/bad/pdf"),
      { params: Promise.resolve({ token: "bad" }) },
    );
    expect(missingRes.status).toBe(404);

    vi.mocked(InvoicePdfDocument).mockClear();
    mockGetPublicInvoiceByToken.mockResolvedValueOnce({
      id: INVOICE_ID,
      invoice_number: "INV-2026-0042",
      invoice_date: "2026-11-26",
      due_date: "2026-12-11",
      tax_type: "cgst_sgst",
      subtotal_paise: 870_000,
      discount_paise: 20_000,
      additional_charges_paise: 15_000,
      tax_paise: 156_600,
      cgst_paise: 78_300,
      sgst_paise: 78_300,
      igst_paise: 0,
      total_paise: 1_021_600,
      amount_paid_paise: 500_000,
      outstanding_paise: 521_600,
      notes: "Thank you!",
      terms: "Due in 15 days.",
      effective_status: "partially_paid",
      show_branding: false,
      business_snapshot: SAMPLE_BUSINESS_SNAPSHOT,
      customer_snapshot: SAMPLE_CUSTOMER_SNAPSHOT,
      items: [makeItem(0)],
    });

    const okRes = await publicPdfGET(
      new NextRequest("http://localhost:3000/api/public-invoices/tok_123/pdf"),
      { params: Promise.resolve({ token: "tok_123" }) },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Content-Type")).toBe("application/pdf");
    expect(okRes.headers.get("Content-Disposition")).toBe(
      'attachment; filename="INV-2026-0042.pdf"',
    );
    const pdfBytes = Buffer.from(await okRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(getPublicInvoiceByToken).toBeDefined();
    expect(InvoicePdfDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        showBranding: false,
      }),
    );
  });

  it("renders signature image cleanly in InvoicePdfDocument for Pro invoices without branding", async () => {
    const buffer = await renderToBuffer(
      InvoicePdfDocument({
        invoice: SAMPLE_INVOICE,
        items: [makeItem(0)],
        business: SAMPLE_BUSINESS_SNAPSHOT,
        customer: SAMPLE_CUSTOMER_SNAPSHOT,
        paymentInformation: SAMPLE_PAYMENT_INFO,
        effectiveStatus: "paid",
        logoSource: SAMPLE_PNG_DATA_URI,
        signatureSource: SAMPLE_PNG_DATA_URI,
        showBranding: false,
      }),
    );

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
