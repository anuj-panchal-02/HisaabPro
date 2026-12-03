import type { AnchorHTMLAttributes } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mockGetPublicInvoiceByToken = vi.fn();
const mockNotFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  notFound: () => mockNotFound(),
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock("@/lib/queries/public-invoice", () => ({
  getPublicInvoiceByToken: (token: string) =>
    mockGetPublicInvoiceByToken(token),
}));

vi.mock("@/actions/invoices", () => ({
  cancelInvoiceAction: vi.fn(),
  deleteDraftInvoiceAction: vi.fn(),
  duplicateInvoiceAction: vi.fn(),
  finalizeDraftByIdAction: vi.fn(),
  regenerateShareTokenAction: vi.fn(),
}));

vi.mock("@/actions/reminders", () => ({
  logReminderInitiatedAction: vi.fn(),
}));

import PublicInvoiceNotFound from "@/app/i/[token]/not-found";
import PublicInvoicePage from "@/app/i/[token]/page";
import { InvoiceDetailActions } from "@/components/invoices/invoice-detail-actions";
import { InvoicePreview } from "@/components/invoices/invoice-preview";
import { PublicInvoiceView } from "@/components/invoices/public-invoice-view";
import { WhatsAppActions } from "@/components/invoices/whatsapp-actions";

function makePublicInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    invoice_number: "INV-2026-042",
    invoice_date: "2026-11-20",
    due_date: "2026-11-27",
    tax_type: "cgst_sgst",
    subtotal_paise: 2000000,
    tax_paise: 360000,
    cgst_paise: 180000,
    sgst_paise: 180000,
    igst_paise: 0,
    discount_paise: 0,
    additional_charges_paise: 0,
    total_paise: 2360000,
    amount_paid_paise: 0,
    outstanding_paise: 2360000,
    effective_status: "sent",
    notes: null,
    terms: null,
    show_branding: true,
    business_snapshot: {
      id: "biz-1",
      business_name: "Kaveri Design Studio",
      owner_name: "Ananya Rao",
      phone: "9876543210",
      email: "billing@kaveri.in",
      address: "Bengaluru",
      state: "Karnataka",
      pincode: "560038",
      gstin: "29AABCK8910M1Z2",
      logo_url: null,
      currency: "INR",
      payment_information: {
        upi_id: "kaveri@okicici",
        bank_name: "ICICI Bank",
        account_number: "1234567890",
        ifsc_code: "ICIC0000001",
      },
    },
    customer_snapshot: {
      id: "cust-1",
      name: "Aarav Mehta",
      business_name: "Mehta Electronics Pvt Ltd",
      phone: "9820012345",
      email: "accounts@mehta.in",
      gstin: "27AAACM4129B1Z5",
      billing_address: "Mumbai",
      state: "Maharashtra",
      pincode: "400021",
    },
    items: [],
    ...overrides,
  };
}

describe("Phase 5A PublicInvoiceView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders How to Pay UPI/Bank card and HisaabPro footer when free & unpaid", async () => {
    mockGetPublicInvoiceByToken.mockResolvedValue(makePublicInvoice());

    const el = await PublicInvoiceView({
      params: Promise.resolve({ token: "valid-token" }),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain("INV-2026-042");
    expect(html).toContain("Download PDF");
    expect(html).toContain('href="/api/public-invoices/valid-token/pdf"');
    expect(html).toContain("How to Pay");
    expect(html).toContain("kaveri@okicici");
    expect(html).toContain("HisaabPro");
    expect(html).toContain("Read-only invoice shared via HisaabPro");
  });

  it("prints Pro signature and hides watermark when show_branding is false", async () => {
    mockGetPublicInvoiceByToken.mockResolvedValue(
      makePublicInvoice({
        show_branding: false,
        business_snapshot: {
          ...makePublicInvoice().business_snapshot,
          signature_url: "https://example.supabase.co/user-1/signature.png",
        },
      }),
    );

    const el = await PublicInvoiceView({
      params: Promise.resolve({ token: "pro-signed-token" }),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain("https://example.supabase.co/user-1/signature.png");
    expect(html).toContain("Authorised Signatory");
    expect(html).not.toContain("Generated with HisaabPro");
  });

  it("renders Balance Due ₹0.00 for cancelled invoices in InvoicePreview", () => {
    const sample = makePublicInvoice({
      effective_status: "cancelled",
      amount_paid_paise: 100000,
      outstanding_paise: 2360000,
    });
    const html = renderToStaticMarkup(
      <InvoicePreview
        business={sample.business_snapshot}
        customer={sample.customer_snapshot}
        invoiceNumber={sample.invoice_number}
        invoiceDate={sample.invoice_date}
        dueDate={sample.due_date}
        status="cancelled"
        taxType="cgst_sgst"
        items={[]}
        subtotalPaise={2000000}
        taxPaise={360000}
        cgstPaise={180000}
        sgstPaise={180000}
        igstPaise={0}
        discountPaise={0}
        additionalChargesPaise={0}
        totalPaise={2360000}
        amountPaidPaise={100000}
        outstandingPaise={2360000}
      />,
    );

    expect(html).toContain("Balance Due");
    expect(html).toContain("₹0.00");
    expect(html).toContain("In words:");
  });

  it("normalizes spacing before punctuation in business and customer addresses in InvoicePreview", () => {
    const sample = makePublicInvoice({
      business_snapshot: {
        ...makePublicInvoice().business_snapshot,
        address: "18 MG Road ,  Indiranagar ,  Bengaluru",
      },
      customer_snapshot: {
        ...makePublicInvoice().customer_snapshot,
        billing_address: "Marol Naka , Andheri East",
      },
    });
    const html = renderToStaticMarkup(
      <InvoicePreview
        business={sample.business_snapshot}
        customer={sample.customer_snapshot}
        invoiceNumber={sample.invoice_number}
        invoiceDate={sample.invoice_date}
        dueDate={sample.due_date}
        status="sent"
        taxType="cgst_sgst"
        items={[]}
        subtotalPaise={2000000}
        taxPaise={360000}
        cgstPaise={180000}
        sgstPaise={180000}
        igstPaise={0}
        discountPaise={0}
        additionalChargesPaise={0}
        totalPaise={2360000}
      />,
    );

    expect(html).toContain("18 MG Road, Indiranagar, Bengaluru");
    expect(html).toContain("Marol Naka, Andheri East");
    expect(html).not.toContain("Marol Naka , Andheri East");
    expect(html).toContain("whitespace-pre-line");
    expect(html).toContain('class="whitespace-nowrap">Issued ');
    expect(html).toContain('class="whitespace-nowrap">Due ');
  });

  it("omits footer branding on Pro (show_branding: false) and hides How to Pay when paid", async () => {
    mockGetPublicInvoiceByToken.mockResolvedValue(
      makePublicInvoice({
        effective_status: "paid",
        amount_paid_paise: 2360000,
        outstanding_paise: 0,
        show_branding: false,
      }),
    );

    const el = await PublicInvoiceView({
      params: Promise.resolve({ token: "pro-token" }),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain("Paid in full. Thank you!");
    expect(html).not.toContain("How to Pay");
    expect(html).not.toContain("Read-only invoice shared via HisaabPro");
  });

  it("renders unavailable notice with home and sign-in actions for missing tokens", async () => {
    mockGetPublicInvoiceByToken.mockResolvedValue(null);

    const el = await PublicInvoiceView({
      params: Promise.resolve({ token: "missing" }),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain("Invoice link invalid or unavailable");
    expect(html).toContain('href="/"');
    expect(html).toContain("Go to HisaabPro");
    expect(html).toContain('href="/login"');
    expect(html).toContain("Sign in");
  });

  it("triggers notFound() on /i/[token] page when token resolves null and renders branded not-found UI", async () => {
    mockGetPublicInvoiceByToken.mockResolvedValue(null);

    await expect(
      PublicInvoicePage({ params: Promise.resolve({ token: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockNotFound).toHaveBeenCalledTimes(1);

    const notFoundHtml = renderToStaticMarkup(<PublicInvoiceNotFound />);
    expect(notFoundHtml).toContain("Invoice link invalid or unavailable");
    expect(notFoundHtml).toContain('href="/"');
    expect(notFoundHtml).toContain("Go to HisaabPro");
    expect(notFoundHtml).toContain('href="/login"');
    expect(notFoundHtml).toContain("Sign in to workspace");
  });
});

describe("Phase 5A InvoiceDetailActions & WhatsAppActions", () => {
  it("renders primary actions alongside a More actions dropdown trigger on finalized unpaid invoices", () => {
    const html = renderToStaticMarkup(
      <InvoiceDetailActions
        invoiceId="inv-1"
        invoiceNumber="INV-2026-042"
        status="sent"
        amountPaidPaise={0}
        hasCustomer={true}
        shareToken="tok-123"
      />,
    );

    expect(html).toContain("Record Payment");
    expect(html).toContain("Share WhatsApp");
    expect(html).toContain("Download PDF");
    expect(html).toContain("Copy Link");
    expect(html).toContain("More actions");
    expect(html).toContain('data-slot="dropdown-menu-trigger"');
    expect(html).toContain("h-10 sm:h-9");
    expect(html).toContain('title="Payment recording is unavailable for this invoice"');
    expect(html).toContain('title="WhatsApp sharing is unavailable for this invoice"');
    expect(html).not.toContain("Phase 3");
    expect(html).not.toContain("Phase 4");
    // Secondary & destructive actions live inside the More actions menu instead of cluttering the top bar
    expect(html).not.toContain(">Print<");
    expect(html).not.toContain(">Public View<");
    expect(html).not.toContain(">Duplicate<");
    expect(html).not.toContain(">Regenerate Link<");
    expect(html).not.toContain(">Cancel Invoice<");
    expect(html).not.toContain(">Delete Draft<");
  });

  it("hides disabled Record Payment on paid and cancelled invoices while preserving primary actions", () => {
    const paidHtml = renderToStaticMarkup(
      <InvoiceDetailActions
        invoiceId="inv-1"
        invoiceNumber="INV-2026-042"
        status="paid"
        amountPaidPaise={2360000}
        hasCustomer={true}
        shareToken="tok-123"
      />,
    );

    expect(paidHtml).not.toContain("Record Payment");
    expect(paidHtml).toContain("Download PDF");
    expect(paidHtml).toContain("Copy Link");
    expect(paidHtml).toContain("More actions");

    const cancelledHtml = renderToStaticMarkup(
      <InvoiceDetailActions
        invoiceId="inv-1"
        invoiceNumber="INV-2026-042"
        status="cancelled"
        amountPaidPaise={0}
        hasCustomer={true}
        shareToken="tok-123"
      />,
    );

    expect(cancelledHtml).not.toContain("Record Payment");
    expect(cancelledHtml).not.toContain("Share WhatsApp");
    expect(cancelledHtml).toContain("Download PDF");
    expect(cancelledHtml).toContain("Copy Link");
    expect(cancelledHtml).toContain("More actions");
  });

  it("renders Edit Draft, Finalize & Issue, and More actions on drafts without top-level Delete Draft", () => {
    const draftHtml = renderToStaticMarkup(
      <InvoiceDetailActions
        invoiceId="inv-draft"
        invoiceNumber={null}
        status="draft"
        amountPaidPaise={0}
        hasCustomer={true}
        shareToken={null}
      />,
    );

    expect(draftHtml).toContain("Edit Draft");
    expect(draftHtml).toContain("Finalize &amp; Issue");
    expect(draftHtml).toContain("More actions");
    expect(draftHtml).not.toContain(">Delete Draft<");
    expect(draftHtml).not.toContain(">Duplicate<");
  });

  it("hides Send Reminder in WhatsAppActions when invoice is paid", () => {
    const unpaidHtml = renderToStaticMarkup(
      <WhatsAppActions
        invoiceId="inv-1"
        invoiceNumber="INV-2026-042"
        status="sent"
        businessName="Kaveri Design Studio"
        customerName="Aarav Mehta"
        customerPhone="9820012345"
        totalPaise={2360000}
        outstandingPaise={2360000}
        dueDateLabel="27 Nov 2026"
        shareToken="tok-123"
        appUrl="https://hisaabpro.in"
      />,
    );
    expect(unpaidHtml).toContain("Share on WhatsApp");
    expect(unpaidHtml).toContain("Send Reminder");

    const paidHtml = renderToStaticMarkup(
      <WhatsAppActions
        invoiceId="inv-1"
        invoiceNumber="INV-2026-042"
        status="paid"
        businessName="Kaveri Design Studio"
        customerName="Aarav Mehta"
        customerPhone="9820012345"
        totalPaise={2360000}
        outstandingPaise={0}
        dueDateLabel="27 Nov 2026"
        shareToken="tok-123"
        appUrl="https://hisaabpro.in"
      />,
    );
    expect(paidHtml).toContain("Share on WhatsApp");
    expect(paidHtml).not.toContain("Send Reminder");
  });
});
