import type { AnchorHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  PayableInvoiceOption,
  PaymentLedgerItem,
} from "@/lib/payments/ledger";
import type { ReportsData } from "@/lib/queries/reports";
import type { ResolvedBusinessSettings } from "@/lib/queries/settings";
import type { Business } from "@/types/database";

const mockRouterRefresh = vi.fn();
const mockRouterPush = vi.fn();
const mockRouterReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockRouterPush,
    refresh: mockRouterRefresh,
    replace: mockRouterReplace,
  }),
  usePathname: () => "/payments",
  useSearchParams: () => new URLSearchParams(""),
}));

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

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  }),
}));

vi.mock("@/components/dashboard/revenue-chart", () => ({
  RevenueChart: () => <div data-testid="revenue-chart" />,
}));

vi.mock("@/actions/auth", () => ({
  signOut: vi.fn(),
  updatePassword: vi.fn(),
}));

vi.mock("@/actions/business", () => ({
  removeBusinessLogoAction: vi.fn(),
  removeBusinessSignatureAction: vi.fn(),
  updateBusinessProfileAction: vi.fn(),
  updateBusinessSignatureAction: vi.fn(),
  updateInvoicePreferencesAction: vi.fn(),
  updatePaymentInfoAction: vi.fn(),
  updateTaxSettingsAction: vi.fn(),
}));

vi.mock("@/actions/payments", () => ({
  recordPaymentAction: vi.fn(),
  reversePaymentAction: vi.fn(),
}));

import { PaymentsLedgerClient } from "@/components/payments/payments-ledger-client";
import { ReportsClient } from "@/components/reports/reports-client";
import { SettingsTabs } from "@/components/settings/settings-tabs";

const SAMPLE_BUSINESS: Business = {
  id: "biz-1",
  owner_id: "user-1",
  business_name: "Kaveri Design Studio",
  owner_name: "Ananya Rao",
  email: "billing@kaveri.in",
  phone: "9876543210",
  address: "Indiranagar, Bengaluru",
  state: "Karnataka",
  pincode: "560038",
  gstin: "29AABCK8910M1Z2",
  logo_url: null,
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 43,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const SAMPLE_SETTINGS: ResolvedBusinessSettings = {
  id: "set-1",
  business_id: "biz-1",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  tax_preferences: {
    gst_enabled: true,
    default_tax_rate_bps: 1800,
    default_tax_type: "cgst_sgst",
  },
  invoice_preferences: {
    default_due_days: 15,
    default_notes: "Thank you!",
    default_terms: "Due in 15 days.",
    signature_url: null,
  },
  payment_information: {
    upi_id: "kaveri@okicici",
    upi_name: "Kaveri Design Studio",
    bank_name: "HDFC Bank",
    account_holder: "Kaveri Design Studio",
    account_number: "50200012345678",
    ifsc_code: "HDFC0001234",
    branch: "Indiranagar",
  },
};

const SAMPLE_PAYMENTS: PaymentLedgerItem[] = [
  {
    id: "pay-1",
    business_id: "biz-1",
    invoice_id: "inv-1",
    amount_paise: 1500000,
    payment_method: "upi",
    payment_date: "2026-11-20",
    transaction_reference: "UTR99887766",
    notes: "Advance tranche",
    status: "valid",
    reversal_reason: null,
    reversed_at: null,
    created_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    invoice_number: "INV-2026-042",
    customer_id: "cust-1",
    customer_name: "Aarav Mehta",
    customer_business_name: "Mehta Electronics Pvt Ltd",
  },
  {
    id: "pay-2",
    business_id: "biz-1",
    invoice_id: "inv-2",
    amount_paise: 500000,
    payment_method: "bank_transfer",
    payment_date: "2026-11-18",
    transaction_reference: "NEFT-4455",
    notes: null,
    status: "reversed",
    reversal_reason: "Duplicate NEFT entry",
    reversed_at: "2026-11-19T08:00:00Z",
    created_at: "2026-11-18T10:00:00Z",
    updated_at: "2026-11-19T08:00:00Z",
    invoice_number: "INV-2026-041",
    customer_id: "cust-2",
    customer_name: "Priya Nair",
    customer_business_name: null,
  },
];

const SAMPLE_PAYABLE: PayableInvoiceOption[] = [
  {
    id: "inv-1",
    invoice_number: "INV-2026-042",
    invoice_date: "2026-11-15",
    due_date: "2026-11-30",
    total_paise: 2360000,
    outstanding_paise: 860000,
    effective_status: "partially_paid",
    customer_name: "Mehta Electronics Pvt Ltd",
  },
];

const SAMPLE_REPORTS_DATA: ReportsData = {
  range: { from: "2026-11-01", to: "2026-11-30" },
  todayIst: "2026-11-26",
  revenue: {
    totalInvoicedPaise: 2360000,
    totalCollectedPaise: 1500000,
    outstandingPaise: 860000,
    totalTaxPaise: 360000,
    monthlyTrends: [
      {
        monthKey: "2026-11",
        monthLabel: "Nov 2026",
        revenuePaise: 2360000,
        collectionPaise: 1500000,
      },
    ],
  },
  invoiceReport: {
    totalInvoices: 1,
    paidInvoices: 0,
    unpaidInvoices: 1,
    overdueInvoices: 0,
    draftInvoices: 0,
    cancelledInvoices: 0,
    rows: [
      {
        id: "inv-1",
        invoice_number: "INV-2026-042",
        reference_number: null,
        customer_id: "cust-1",
        customer_name: "Mehta Electronics Pvt Ltd",
        invoice_date: "2026-11-15",
        due_date: "2026-11-30",
        subtotal_paise: 2000000,
        tax_paise: 360000,
        total_paise: 2360000,
        amount_paid_paise: 1500000,
        outstanding_paise: 860000,
        status: "partially_paid",
        effective_status: "partially_paid",
      },
    ],
  },
  customerReport: {
    rows: [
      {
        customerId: "cust-1",
        customerName: "Mehta Electronics Pvt Ltd",
        email: "accounts@mehta.in",
        phone: "9820012345",
        gstin: "27AAACM4129B1Z5",
        invoiceCount: 1,
        invoicedPaise: 2360000,
        collectedPaise: 1500000,
        outstandingPaise: 860000,
        recentPayments: [
          {
            id: "pay-1",
            invoice_id: "inv-1",
            invoice_number: "INV-2026-042",
            amount_paise: 1500000,
            payment_method: "upi",
            payment_date: "2026-11-20",
            transaction_reference: "UTR99887766",
          },
        ],
      },
    ],
  },
};

function renderHtml(node: ReactNode): string {
  return renderToStaticMarkup(node);
}

describe("Phase 5B PaymentsLedgerClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state link to /invoices when no payments or payable invoices exist", () => {
    const html = renderHtml(
      <PaymentsLedgerClient payments={[]} payableInvoices={[]} />,
    );

    expect(html).toContain("No payments recorded yet");
    expect(html).toContain('href="/invoices"');
    expect(html).toContain("Go to Invoices");
    expect(html).toContain("All finalized invoices are paid");
    expect(html).toContain('title="All finalized invoices are paid"');
    expect(html).not.toContain("bg-indigo-600");
  });

  it("renders DataTable, mobile payment cards, status tabs, method select, and reversal reason", () => {
    const html = renderHtml(
      <PaymentsLedgerClient
        payments={SAMPLE_PAYMENTS}
        payableInvoices={SAMPLE_PAYABLE}
      />,
    );

    expect(html).toContain("₹15,000.00");
    expect(html).toContain("₹5,000.00 reversed");
    expect(html).toContain('data-slot="data-table"');
    expect(html).toContain('data-slot="select"');
    expect(html).toContain("md:hidden");
    expect(html).toContain("INV-2026-042");
    expect(html).toContain("Duplicate NEFT entry");
    expect(html).toContain("Voided");
  });
});

describe("Phase 5B ReportsClient", () => {
  it("renders DataTable rows across revenue, invoices, and customers report tabs", () => {
    const revenueHtml = renderHtml(
      <ReportsClient
        businessName="Kaveri Design Studio"
        preset="this_month"
        initialTab="revenue"
        data={SAMPLE_REPORTS_DATA}
        canExport={false}
      />,
    );
    expect(revenueHtml).toContain("Nov 2026");
    expect(revenueHtml).toContain('data-slot="data-table"');
    expect(revenueHtml).toContain('aria-pressed="true"');
    expect(revenueHtml).not.toContain("integer-paise");
    expect(revenueHtml).toContain("Monthly invoiced and collected totals.");
    expect(revenueHtml).toContain("flex-nowrap");
    expect(revenueHtml).toContain("overflow-x-auto");

    const invoicesHtml = renderHtml(
      <ReportsClient
        businessName="Kaveri Design Studio"
        preset="this_month"
        initialTab="invoices"
        data={SAMPLE_REPORTS_DATA}
        canExport={true}
      />,
    );
    expect(invoicesHtml).toContain("INV-2026-042");
    expect(invoicesHtml).toContain("Mehta Electronics Pvt Ltd");
    expect(invoicesHtml).toContain("Export Invoices CSV");

    const customersHtml = renderHtml(
      <ReportsClient
        businessName="Kaveri Design Studio"
        preset="this_month"
        initialTab="customers"
        data={SAMPLE_REPORTS_DATA}
        canExport={true}
      />,
    );
    expect(customersHtml).toContain("27AAACM4129B1Z5");
    expect(customersHtml).toContain("Mehta Electronics Pvt Ltd");
  });
});

describe("Phase 5B SettingsTabs", () => {
  it("renders Business Profile with Select primitive and currency badge", () => {
    const html = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="ananya@kaveri.in"
        initialTab="profile"
      />,
    );

    expect(html).toContain('id="settings-state"');
    expect(html).toContain('data-slot="select"');
    expect(html).toContain("INR (₹)");
    expect(html).toContain("Workspace currency");
    expect(html).not.toContain("locked for MVP");
    expect(html).toContain("Save Business Profile");
    expect(html).toContain("Authorised Signature");
    expect(html).toContain("Upgrade to Pro");
  });

  it("renders Account Settings tab without internal auth provider copy", () => {
    const html = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="ananya@kaveri.in"
        initialTab="account"
      />,
    );

    expect(html).toContain("Signed-in Account");
    expect(html).toContain("Your sign-in email and password security controls.");
    expect(html).not.toContain("Supabase authentication");
  });

  it("renders unlocked Authorised Signature controls on Pro tier", () => {
    const html = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={{
          ...SAMPLE_SETTINGS,
          invoice_preferences: {
            ...SAMPLE_SETTINGS.invoice_preferences,
            signature_url: "https://example.supabase.co/user-1/signature.png",
          },
        }}
        billingContext={{
          subscription: null,
          effectiveTier: "pro",
          isWarningPastDue: false,
          finalizedInvoicesThisMonth: 0,
          activeCustomersCount: 0,
        }}
        userEmail="ananya@kaveri.in"
        initialTab="profile"
      />,
    );

    expect(html).toContain("Authorised Signature");
    expect(html).toContain("Replace image");
    expect(html).toContain("Draw signature");
    expect(html).not.toContain("Unlock Digital Signature");
  });

  it("renders Tax Settings tab with default GST Select controls", () => {
    const html = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="ananya@kaveri.in"
        initialTab="tax"
      />,
    );

    expect(html).toContain('id="settings-default-tax-type"');
    expect(html).toContain('id="settings-default-tax-rate"');
    expect(html).toContain("Save Tax Settings");
  });
});
