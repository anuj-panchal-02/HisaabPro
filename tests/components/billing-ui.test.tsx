import type { AnchorHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { BusinessBillingContext } from "@/lib/queries/billing";
import type { ReportsData } from "@/lib/queries/reports";
import type { ResolvedBusinessSettings } from "@/lib/queries/settings";
import type { Business, SubscriptionRow } from "@/types/database";

const mockRouterPush = vi.fn();
const mockRouterRefresh = vi.fn();
let mockSearchParamsValue = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockRouterPush,
    refresh: mockRouterRefresh,
    replace: vi.fn(),
  }),
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(mockSearchParamsValue),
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

import { BillingSettingsTab } from "@/components/billing/billing-settings-tab";
import { PricingCards } from "@/components/billing/pricing-cards";
import { ReportsClient } from "@/components/reports/reports-client";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import {
  requestStripeCheckout,
  requestStripePortal,
} from "@/lib/billing/client-api";

const SAMPLE_BUSINESS: Business = {
  id: "biz-1",
  owner_id: "user-1",
  business_name: "Sharma Traders",
  owner_name: "Rajesh Sharma",
  email: "owner@sharma.in",
  phone: "919876543210",
  address: "Mumbai",
  state: "Maharashtra",
  pincode: "400001",
  gstin: "27AABCS1429B1ZS",
  logo_url: null,
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 1,
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

const SAMPLE_SETTINGS: ResolvedBusinessSettings = {
  id: "settings-1",
  business_id: "biz-1",
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
  tax_preferences: {
    gst_enabled: true,
    default_tax_rate_bps: 1800,
    default_tax_type: "cgst_sgst",
  },
  invoice_preferences: {
    default_due_days: 15,
    default_notes: "",
    default_terms: "",
    signature_url: null,
  },
  payment_information: {
    upi_id: "",
    upi_name: "",
    bank_name: "",
    account_holder: "",
    account_number: "",
    ifsc_code: "",
    branch: "",
  },
};

function makeSubscription(
  overrides: Partial<SubscriptionRow> = {},
): SubscriptionRow {
  return {
    id: "sub-1",
    business_id: "biz-1",
    stripe_customer_id: "cus_123",
    stripe_subscription_id: "sub_stripe_123",
    stripe_price_id: "price_pro_month",
    plan_tier: "pro",
    billing_interval: "month",
    status: "active",
    cancel_at_period_end: false,
    current_period_start: "2026-11-01T00:00:00.000Z",
    current_period_end: "2026-12-01T00:00:00.000Z",
    created_at: "2026-11-01T00:00:00.000Z",
    updated_at: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

const SAMPLE_REPORTS_DATA: ReportsData = {
  range: { from: "2026-11-01", to: "2026-11-30" },
  todayIst: "2026-11-26",
  revenue: {
    totalInvoicedPaise: 100000,
    totalCollectedPaise: 50000,
    outstandingPaise: 50000,
    totalTaxPaise: 15254,
    monthlyTrends: [],
  },
  invoiceReport: {
    totalInvoices: 1,
    paidInvoices: 0,
    unpaidInvoices: 1,
    overdueInvoices: 0,
    draftInvoices: 0,
    cancelledInvoices: 0,
    rows: [],
  },
  customerReport: {
    rows: [],
  },
};

function renderHtml(node: ReactNode): string {
  return renderToStaticMarkup(node);
}

describe("PricingCards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders Free and Pro plans with INR pricing, comparison table, and register redirect for visitors", () => {
    const html = renderHtml(
      <PricingCards isAuthenticated={false} effectiveTier="free" />,
    );

    expect(html).toContain("₹0");
    expect(html).toContain("₹499");
    expect(html).toContain("₹4,990");
    expect(html).toContain("Save 2 months");
    expect(html).toContain('href="/register?redirectTo=/pricing"');
    expect(html).toContain("Finalized invoices per IST month");
    expect(html).toContain("10 / month");
    expect(html).toContain("Unlimited");
    expect(html).not.toContain("Manage Billing in Stripe");
  });

  it("renders Upgrade to Pro button for signed-in Free workspace", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="free"
        hasActiveOrPastDueSubscription={false}
      />,
    );

    expect(html).toContain("Current Plan");
    expect(html).toContain("Upgrade to Pro");
    expect(html).not.toContain('href="/register?redirectTo=/pricing"');
    expect(html).not.toContain("Manage Billing in Stripe");
  });

  it("renders Current Plan and Manage Billing in Stripe for signed-in Pro workspace", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="pro"
        hasActiveOrPastDueSubscription={true}
        hasStripeCustomer={true}
        currentBillingInterval="year"
      />,
    );

    expect(html).toContain("Current Plan");
    expect(html).toContain("Manage Billing in Stripe");
    expect(html).not.toContain("Upgrade to Pro</button>");
  });

  it("renders past-due warning state and Manage Billing in Stripe when subscription is past_due", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="pro"
        isWarningPastDue={true}
        hasActiveOrPastDueSubscription={true}
        hasStripeCustomer={true}
      />,
    );

    expect(html).toContain("Payment Past Due");
    expect(html).toContain("Manage Billing in Stripe");
  });

  it("renders a calm cancelled checkout notice when checkoutCancelled is true", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="free"
        checkoutCancelled={true}
      />,
    );

    expect(html).toContain("Checkout was cancelled");
  });

  it("links CTAs to /onboarding?redirectTo=/pricing for signed-in users without a workspace", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        onboardingRequired={true}
        effectiveTier="free"
      />,
    );

    expect(html).toContain('href="/onboarding?redirectTo=/pricing"');
    expect(html).toContain("Finish Setup");
    expect(html).toContain("Finish Setup to Upgrade");
    expect(html).not.toContain('href="/register?redirectTo=/pricing"');
    expect(html).not.toContain('href="/dashboard"');
    expect(html).not.toContain("Upgrade to Pro</button>");
    expect(html).not.toContain("Manage Billing in Stripe");
  });

  it("derives yearly monthly-equivalent pricing from PLANS.pro.yearlyPriceInr", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="pro"
        hasActiveOrPastDueSubscription={true}
        currentBillingInterval="year"
      />,
    );

    expect(html).toContain("₹416/mo equivalent");
  });
});

describe("BillingSettingsTab", () => {
  it("renders Free plan badge, usage meters, and upgrade CTAs", () => {
    const billing: BusinessBillingContext = {
      subscription: null,
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 4,
      activeCustomersCount: 7,
    };

    const html = renderHtml(<BillingSettingsTab billing={billing} />);

    expect(html).toContain(">Free<");
    expect(html).toContain("Finalized invoices this IST month");
    expect(html).toContain("4 / 10");
    expect(html).toContain("Active customers");
    expect(html).toContain("7 / 20");
    expect(html).toContain("width:40%");
    expect(html).toContain("width:35%");
    expect(html).toContain('href="/pricing"');
    expect(html).toContain("₹499/mo");
    expect(html).toContain("₹4,990/yr");
    expect(html).toContain("whitespace-normal");
    expect(html).toContain(
      "Choose a Pro billing plan when you&#x27;re ready for unlimited invoicing and watermark-free PDFs.",
    );
    expect(html).not.toContain("Manage Billing in Stripe");
    expect(html).not.toContain("Stripe payment methods");
  });

  it("caps visual progress bar width at 100% when usage exceeds Free limit after downgrade", () => {
    const billing: BusinessBillingContext = {
      subscription: makeSubscription({
        plan_tier: "free",
        status: "canceled",
      }),
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 14,
      activeCustomersCount: 25,
    };

    const html = renderHtml(<BillingSettingsTab billing={billing} />);

    expect(html).toContain("14 / 10");
    expect(html).toContain("25 / 20");
    expect(html).toContain("width:100%");
    expect(html).not.toContain("width:140%");
    expect(html).not.toContain("width:125%");
    expect(html).toContain("existing");
    expect(html).toContain("Manage Billing in Stripe");
  });

  it("renders Pro plan badge, billing cycle, renewal date, and Manage Billing in Stripe", () => {
    const billing: BusinessBillingContext = {
      subscription: makeSubscription({
        billing_interval: "year",
        current_period_end: "2027-11-26T00:00:00.000Z",
      }),
      effectiveTier: "pro",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 18,
      activeCustomersCount: 42,
    };

    const html = renderHtml(<BillingSettingsTab billing={billing} />);

    expect(html).toContain(">Pro<");
    expect(html).toContain("Yearly");
    expect(html).toContain("Renews on");
    expect(html).toContain("Nov 2027");
    expect(html).toContain("Unlimited on Pro");
    expect(html).toContain("Manage Billing in Stripe");
    expect(html).toContain(
      "h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5",
    );
  });

  it("renders cancel_at_period_end notice and past_due alert when applicable", () => {
    const billing: BusinessBillingContext = {
      subscription: makeSubscription({
        status: "past_due",
        cancel_at_period_end: true,
        current_period_end: "2026-12-25T00:00:00.000Z",
      }),
      effectiveTier: "pro",
      isWarningPastDue: true,
      finalizedInvoicesThisMonth: 5,
      activeCustomersCount: 8,
    };

    const html = renderHtml(<BillingSettingsTab billing={billing} />);

    expect(html).toContain('role="alert"');
    expect(html).toContain("past due");
    expect(html).toContain("Cancels on");
    expect(html).toContain("Dec 2026");
    expect(html).toContain("Update Payment Method in Stripe");
    expect(html).toContain(
      "h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2 sm:w-auto sm:min-h-8 sm:py-1.5",
    );
  });

  it("renders ?checkout=success sync banner without granting client-side Pro when webhook is still pending", () => {
    const pendingBilling: BusinessBillingContext = {
      subscription: null,
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 2,
      activeCustomersCount: 3,
    };

    const pendingHtml = renderHtml(
      <BillingSettingsTab billing={pendingBilling} checkoutStatus="success" />,
    );
    expect(pendingHtml).toContain("webhook");
    expect(pendingHtml).toContain("Refresh status");
    expect(pendingHtml).toContain(">Free<");

    const syncedBilling: BusinessBillingContext = {
      subscription: makeSubscription(),
      effectiveTier: "pro",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 2,
      activeCustomersCount: 3,
    };
    const syncedHtml = renderHtml(
      <BillingSettingsTab billing={syncedBilling} checkoutStatus="success" />,
    );
    expect(syncedHtml).toContain("Pro subscription is active");
    expect(syncedHtml).toContain(">Pro<");
  });
});

describe("SettingsTabs billing integration", () => {
  beforeEach(() => {
    mockSearchParamsValue = "";
  });

  it("renders Billing tab item and panel when initialTab is billing", () => {
    const billing: BusinessBillingContext = {
      subscription: null,
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 1,
      activeCustomersCount: 2,
    };

    const html = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="owner@sharma.in"
        billingContext={billing}
        initialTab="billing"
      />,
    );

    expect(html).toContain("Billing");
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Finalized invoices this IST month");
    expect(html).toContain("1 / 10");
  });

  it("activates the tab matching initialTab prop (profile vs billing)", () => {
    const billing: BusinessBillingContext = {
      subscription: null,
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 1,
      activeCustomersCount: 2,
    };

    const profileHtml = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="owner@sharma.in"
        billingContext={billing}
        initialTab="profile"
      />,
    );
    expect(profileHtml).toMatch(
      /aria-selected="true"[^>]*>.*?Business Profile/,
    );
    expect(profileHtml).not.toContain("Finalized invoices this IST month");

    const billingHtml = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="owner@sharma.in"
        billingContext={billing}
        initialTab="billing"
      />,
    );
    expect(billingHtml).toMatch(/aria-selected="true"[^>]*>.*?Billing/);
    expect(billingHtml).toContain("Finalized invoices this IST month");

    mockSearchParamsValue = "tab=billing";
    const searchParamOverrideHtml = renderHtml(
      <SettingsTabs
        business={SAMPLE_BUSINESS}
        settings={SAMPLE_SETTINGS}
        userEmail="owner@sharma.in"
        billingContext={billing}
        initialTab="profile"
      />,
    );
    expect(searchParamOverrideHtml).toMatch(
      /aria-selected="true"[^>]*>.*?Billing/,
    );
    expect(searchParamOverrideHtml).toContain(
      "Finalized invoices this IST month",
    );
  });
});

describe("ReportsClient CSV export gating", () => {
  it("renders Pro · Export CSV upgrade CTA linking to /pricing when canExport is false", () => {
    const html = renderHtml(
      <ReportsClient
        businessName="Sharma Traders"
        preset="this_month"
        initialTab="revenue"
        data={SAMPLE_REPORTS_DATA}
        canExport={false}
      />,
    );

    expect(html).toContain("Pro · Export CSV");
    expect(html).toContain('href="/pricing"');
    expect(html).not.toContain("/api/reports/export");
  });

  it("renders /api/reports/export download link when canExport is true", () => {
    const html = renderHtml(
      <ReportsClient
        businessName="Sharma Traders"
        preset="this_month"
        initialTab="revenue"
        data={SAMPLE_REPORTS_DATA}
        canExport={true}
      />,
    );

    expect(html).toContain("/api/reports/export?type=revenue&amp;preset=this_month");
    expect(html).toContain("Export Revenue CSV");
    expect(html).not.toContain("Pro · Export CSV");
  });
});

describe("Stripe client API helpers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("requestStripeCheckout returns url on 200 and flags portalRecommended on 409", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ url: "https://checkout.stripe.com/s1" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Already subscribed",
            portalRecommended: true,
          }),
          { status: 409 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const okResult = await requestStripeCheckout("month");
    expect(okResult).toEqual({
      ok: true,
      url: "https://checkout.stripe.com/s1",
    });

    const conflictResult = await requestStripeCheckout("year");
    expect(conflictResult).toEqual({
      ok: false,
      portalRecommended: true,
      error: "Already subscribed",
    });
  });

  it("requestStripePortal returns url on 200 and error message on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ url: "https://billing.stripe.com/p1" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "No billing profile" }), {
          status: 400,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const okResult = await requestStripePortal();
    expect(okResult).toEqual({
      ok: true,
      url: "https://billing.stripe.com/p1",
    });

    const errResult = await requestStripePortal();
    expect(errResult).toEqual({
      ok: false,
      error: "No billing profile",
    });
  });
});
