import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  createRazorpayCheckoutSession,
  launchRazorpaySubscriptionCheckout,
  loadRazorpayCheckoutScript,
  manageRazorpaySubscription,
  verifyRazorpayPayment,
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
    razorpay_customer_id: "cust_rzp_123",
    razorpay_subscription_id: "sub_rzp_123",
    razorpay_plan_id: "plan_pro_month",
    short_url: "https://rzp.io/i/sub_rzp_123",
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
    expect(html).not.toContain("Manage Billing &amp; Subscription");
    expect(html).not.toMatch(/stripe/i);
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
    expect(html).not.toContain("Manage Billing &amp; Subscription");
    expect(html).not.toContain("View billing details in Settings");
    expect(html).not.toMatch(/stripe/i);
  });

  it("renders View billing details in Settings link for downgraded Free workspace with existing billing profile", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="free"
        hasActiveOrPastDueSubscription={false}
        hasBillingProfile={true}
      />,
    );

    expect(html).toContain("Upgrade to Pro");
    expect(html).toContain("View billing details in Settings");
    expect(html).toContain('href="/settings?tab=billing"');
    expect(html).not.toMatch(/stripe/i);
  });

  it("renders Current Plan and Manage Billing & Subscription link for signed-in Pro workspace", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="pro"
        hasActiveOrPastDueSubscription={true}
        hasBillingProfile={true}
        currentBillingInterval="year"
      />,
    );

    expect(html).toContain("Current Plan");
    expect(html).toContain("Manage Billing &amp; Subscription");
    expect(html).toContain('href="/settings?tab=billing"');
    expect(html).not.toContain("Upgrade to Pro</button>");
    expect(html).not.toMatch(/stripe/i);
  });

  it("renders past-due warning state and Retry Payment button when subscription is past_due", () => {
    const html = renderHtml(
      <PricingCards
        isAuthenticated={true}
        effectiveTier="pro"
        isWarningPastDue={true}
        hasActiveOrPastDueSubscription={true}
        hasBillingProfile={true}
      />,
    );

    expect(html).toContain("Payment Past Due");
    expect(html).toContain(
      "Complete your overdue Razorpay payment to keep Pro active.",
    );
    expect(html).toContain("Retry Payment");
    expect(html).toContain("Manage Billing &amp; Subscription");
    expect(html).not.toMatch(/stripe/i);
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
    expect(html).not.toMatch(/stripe/i);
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
    expect(html).not.toContain("Manage Billing &amp; Subscription");
    expect(html).not.toMatch(/stripe/i);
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
    expect(html).not.toMatch(/stripe/i);
  });
});

describe("BillingSettingsTab", () => {
  it("renders Free plan badge, usage meters, and Razorpay upgrade CTAs", () => {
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
    expect(html).toContain("Upgrade Pro Monthly (₹499/mo)");
    expect(html).toContain("Upgrade Pro Yearly (₹4,990/yr · Save 2 months)");
    expect(html).toContain("whitespace-normal");
    expect(html).toContain(
      "Choose a Pro billing plan when you&#x27;re ready for unlimited invoicing and watermark-free PDFs.",
    );
    expect(html).not.toContain("Cancel at Period End");
    expect(html).not.toContain("Retry Payment");
    expect(html).not.toMatch(/stripe/i);
  });

  it("caps visual progress bar width at 100% and renders upgrade CTAs when downgraded after cancellation", () => {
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
    expect(html).toContain("Upgrade Pro Monthly (₹499/mo)");
    expect(html).toContain("Upgrade Pro Yearly (₹4,990/yr · Save 2 months)");
    expect(html).not.toContain("Cancel at Period End");
    expect(html).not.toContain("Switch to");
    expect(html).not.toMatch(/stripe/i);
  });

  it("renders Resume pending checkout button alongside upgrade CTAs when subscription is incomplete with short_url", () => {
    const billing: BusinessBillingContext = {
      subscription: makeSubscription({
        plan_tier: "free",
        status: "incomplete",
        short_url: "https://rzp.io/i/pending123",
      }),
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 2,
      activeCustomersCount: 3,
    };

    const html = renderHtml(<BillingSettingsTab billing={billing} />);

    expect(html).toContain("Upgrade Pro Monthly (₹499/mo)");
    expect(html).toContain("Upgrade Pro Yearly (₹4,990/yr · Save 2 months)");
    expect(html).toContain("Resume pending checkout");
    expect(html).not.toMatch(/stripe/i);
  });

  it("renders Pro plan badge, billing cycle, renewal date, interval switch, and Cancel at Period End when active", () => {
    const billing: BusinessBillingContext = {
      subscription: makeSubscription({
        billing_interval: "year",
        cancel_at_period_end: false,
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
    expect(html).toContain("Switch to Monthly (at renewal)");
    expect(html).toContain("Cancel at Period End");
    expect(html).not.toContain("Retry Payment");
    expect(html).toContain(
      "h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5",
    );
    expect(html).not.toMatch(/stripe/i);
  });

  it("renders Switch to Yearly (at renewal) for active monthly Pro and hides Cancel at Period End when already cancelling", () => {
    const monthlyActiveHtml = renderHtml(
      <BillingSettingsTab
        billing={{
          subscription: makeSubscription({
            billing_interval: "month",
            cancel_at_period_end: false,
          }),
          effectiveTier: "pro",
          isWarningPastDue: false,
          finalizedInvoicesThisMonth: 3,
          activeCustomersCount: 5,
        }}
      />,
    );

    expect(monthlyActiveHtml).toContain("Switch to Yearly (at renewal)");
    expect(monthlyActiveHtml).toContain("Cancel at Period End");
    expect(monthlyActiveHtml).not.toMatch(/stripe/i);

    const cancellingHtml = renderHtml(
      <BillingSettingsTab
        billing={{
          subscription: makeSubscription({
            billing_interval: "month",
            cancel_at_period_end: true,
            current_period_end: "2026-12-25T00:00:00.000Z",
          }),
          effectiveTier: "pro",
          isWarningPastDue: false,
          finalizedInvoicesThisMonth: 3,
          activeCustomersCount: 5,
        }}
      />,
    );

    expect(cancellingHtml).toContain("Cancellation Scheduled");
    expect(cancellingHtml).toContain("Cancels on");
    expect(cancellingHtml).toContain("Dec 2026");
    expect(cancellingHtml).not.toContain("Switch to");
    expect(cancellingHtml).not.toContain("Cancel at Period End");
    expect(cancellingHtml).not.toMatch(/stripe/i);
  });

  it("renders cancel_at_period_end notice and past_due Retry Payment alert when applicable", () => {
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
    expect(html).toContain(
      "Please retry your overdue Razorpay payment to avoid falling back to Free.",
    );
    expect(html).toContain("Cancels on");
    expect(html).toContain("Dec 2026");
    expect(html).toContain("Retry Payment");
    expect(html).not.toContain("Switch to");
    expect(html).not.toContain("Cancel at Period End");
    expect(html).toContain(
      "h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2 sm:w-auto sm:min-h-8 sm:py-1.5",
    );
    expect(html).not.toMatch(/stripe/i);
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
    expect(pendingHtml).toContain(
      "Payment received! Waiting for Razorpay webhook confirmation...",
    );
    expect(pendingHtml).toContain("Refresh status");
    expect(pendingHtml).toContain(">Free<");
    expect(pendingHtml).not.toMatch(/stripe/i);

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
    expect(syncedHtml).not.toMatch(/stripe/i);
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

describe("Razorpay client API helpers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("createRazorpayCheckoutSession returns normalized session on 200 and flags manageRecommended on 409", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            keyId: "rzp_test_123",
            subscriptionId: "sub_rzp_123",
            shortUrl: "https://rzp.io/i/sub_rzp_123",
            businessName: "Sharma Traders",
            interval: "month",
            prefill: {
              name: "Rajesh Sharma",
              email: "owner@sharma.in",
              contact: "919876543210",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Already subscribed",
            manageRecommended: true,
          }),
          { status: 409 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const okResult = await createRazorpayCheckoutSession("month");
    expect(okResult).toEqual({
      ok: true,
      data: {
        keyId: "rzp_test_123",
        subscriptionId: "sub_rzp_123",
        shortUrl: "https://rzp.io/i/sub_rzp_123",
        businessName: "Sharma Traders",
        interval: "month",
        prefill: {
          name: "Rajesh Sharma",
          email: "owner@sharma.in",
          contact: "919876543210",
        },
      },
    });

    const conflictResult = await createRazorpayCheckoutSession("year");
    expect(conflictResult).toEqual({
      ok: false,
      manageRecommended: true,
      error: "Already subscribed",
    });
  });

  it("verifyRazorpayPayment returns subscriptionId on 200 and error message on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ subscriptionId: "sub_rzp_123" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Invalid payment signature" }), {
          status: 400,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const payload = {
      razorpay_payment_id: "pay_123",
      razorpay_subscription_id: "sub_rzp_123",
      razorpay_signature: "sig_123",
    };

    const okResult = await verifyRazorpayPayment(payload);
    expect(okResult).toEqual({
      ok: true,
      subscriptionId: "sub_rzp_123",
    });

    const errResult = await verifyRazorpayPayment(payload);
    expect(errResult).toEqual({
      ok: false,
      error: "Invalid payment signature",
    });
  });

  it("manageRazorpaySubscription handles cancel, switch_interval, retry_payment, and error responses", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            action: "switch_interval",
            message: "Billing interval change scheduled.",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            action: "cancel",
            message: "Subscription will cancel at period end.",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            action: "retry_payment",
            keyId: "rzp_test_123",
            subscriptionId: "sub_rzp_123",
            shortUrl: "https://rzp.io/i/retry_123",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "No active Razorpay subscription" }), {
          status: 400,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const switchResult = await manageRazorpaySubscription({
      action: "switch_interval",
      targetInterval: "year",
    });
    expect(switchResult).toEqual({
      ok: true,
      action: "switch_interval",
      message: "Billing interval change scheduled.",
    });

    const cancelResult = await manageRazorpaySubscription({ action: "cancel" });
    expect(cancelResult).toEqual({
      ok: true,
      action: "cancel",
      message: "Subscription will cancel at period end.",
    });

    const retryResult = await manageRazorpaySubscription({
      action: "retry_payment",
    });
    expect(retryResult).toEqual({
      ok: true,
      action: "retry_payment",
      keyId: "rzp_test_123",
      subscriptionId: "sub_rzp_123",
      shortUrl: "https://rzp.io/i/retry_123",
    });

    const errResult = await manageRazorpaySubscription({ action: "cancel" });
    expect(errResult).toEqual({
      ok: false,
      error: "No active Razorpay subscription",
    });
  });
});

describe("Razorpay Checkout script loader & modal launcher", () => {
  type ScriptListener = () => void;

  interface MockScriptElement {
    src: string;
    async: boolean;
    addEventListener: (event: string, listener: ScriptListener) => void;
    removeEventListener: (event: string, listener: ScriptListener) => void;
    dispatch: (event: string) => void;
    remove: ReturnType<typeof vi.fn>;
  }

  function setupMockCheckoutDom() {
    const appendedScripts: MockScriptElement[] = [];
    let onAppendChild: ((script: MockScriptElement) => void) | null = null;

    const mockWindow: { Razorpay?: unknown } = {};

    const createMockScript = (): MockScriptElement => {
      const listeners: Record<string, Set<ScriptListener>> = {};
      const script: MockScriptElement = {
        src: "",
        async: false,
        addEventListener: (event, listener) => {
          listeners[event] ??= new Set();
          listeners[event].add(listener);
        },
        removeEventListener: (event, listener) => {
          listeners[event]?.delete(listener);
        },
        dispatch: (event) => {
          for (const listener of [...(listeners[event] ?? [])]) {
            listener();
          }
        },
        remove: vi.fn(() => {
          const idx = appendedScripts.indexOf(script);
          if (idx !== -1) {
            appendedScripts.splice(idx, 1);
          }
        }),
      };
      return script;
    };

    const mockDocument = {
      querySelector: vi.fn((selector: string) => {
        return (
          appendedScripts.find(
            (script) =>
              script.src.length > 0 && selector.includes(script.src),
          ) ?? null
        );
      }),
      createElement: vi.fn(() => createMockScript()),
      head: {
        appendChild: vi.fn((script: MockScriptElement) => {
          appendedScripts.push(script);
          onAppendChild?.(script);
          return script;
        }),
      },
    };

    vi.stubGlobal("window", mockWindow);
    vi.stubGlobal("document", mockDocument);

    return {
      mockWindow,
      mockDocument,
      appendedScripts,
      setOnAppendChild: (fn: ((script: MockScriptElement) => void) | null) => {
        onAppendChild = fn;
      },
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("appends only one checkout script for concurrent loadRazorpayCheckoutScript calls and resolves true on load", async () => {
    const { mockWindow, mockDocument, appendedScripts } = setupMockCheckoutDom();

    const firstCall = loadRazorpayCheckoutScript();
    const secondCall = loadRazorpayCheckoutScript();

    expect(mockDocument.createElement).toHaveBeenCalledTimes(1);
    expect(mockDocument.head.appendChild).toHaveBeenCalledTimes(1);
    expect(appendedScripts).toHaveLength(1);
    expect(appendedScripts[0]?.src).toBe(
      "https://checkout.razorpay.com/v1/checkout.js",
    );
    expect(appendedScripts[0]?.async).toBe(true);

    mockWindow.Razorpay = vi.fn();
    appendedScripts[0]?.dispatch("load");

    await expect(Promise.all([firstCall, secondCall])).resolves.toEqual([
      true,
      true,
    ]);
  });

  it("removes failed script on synchronous error dispatch, resolves false, and allows a clean retry", async () => {
    const { mockWindow, appendedScripts, setOnAppendChild } =
      setupMockCheckoutDom();

    setOnAppendChild((script) => {
      script.dispatch("error");
    });

    const failedResult = await loadRazorpayCheckoutScript();
    expect(failedResult).toBe(false);
    expect(appendedScripts).toHaveLength(0);

    setOnAppendChild(null);
    const retryPromise = loadRazorpayCheckoutScript();

    expect(appendedScripts).toHaveLength(1);
    mockWindow.Razorpay = vi.fn();
    appendedScripts[0]?.dispatch("load");

    await expect(retryPromise).resolves.toBe(true);
  });

  it("calls onScriptUnavailable when launchRazorpaySubscriptionCheckout cannot load the checkout script", async () => {
    const { setOnAppendChild } = setupMockCheckoutDom();
    setOnAppendChild((script) => {
      script.dispatch("error");
    });

    const onSuccess = vi.fn();
    const onDismiss = vi.fn();
    const onScriptUnavailable = vi.fn();

    await launchRazorpaySubscriptionCheckout({
      session: {
        keyId: "rzp_test_123",
        subscriptionId: "sub_rzp_123",
        shortUrl: "https://rzp.io/i/sub_rzp_123",
        businessName: "Sharma Traders",
        interval: "month",
        prefill: {
          name: "Rajesh Sharma",
          email: "owner@sharma.in",
          contact: "919876543210",
        },
      },
      description: "HisaabPro Pro Monthly Subscription",
      onSuccess,
      onDismiss,
      onScriptUnavailable,
    });

    expect(onScriptUnavailable).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("instantiates window.Razorpay, opens modal, and wires handler and modal.ondismiss callbacks", async () => {
    const { mockWindow, appendedScripts } = setupMockCheckoutDom();

    const openMock = vi.fn();
    let capturedOptions: {
      key: string;
      subscription_id: string;
      name: string;
      description: string;
      handler: (resp: {
        razorpay_payment_id: string;
        razorpay_subscription_id: string;
        razorpay_signature: string;
      }) => void;
      modal: { ondismiss: () => void };
    } | null = null;

    const RazorpayMock = vi.fn(function (
      this: unknown,
      options: NonNullable<typeof capturedOptions>,
    ) {
      capturedOptions = options;
      return { open: openMock };
    });

    const onSuccess = vi.fn();
    const onDismiss = vi.fn();
    const onScriptUnavailable = vi.fn();

    const launchPromise = launchRazorpaySubscriptionCheckout({
      session: {
        keyId: "rzp_test_key_123",
        subscriptionId: "sub_rzp_live_456",
        shortUrl: "https://rzp.io/i/sub_rzp_live_456",
        businessName: "Sharma Traders",
        interval: "year",
        prefill: {
          name: "Rajesh Sharma",
          email: "owner@sharma.in",
          contact: "919876543210",
        },
      },
      description: "HisaabPro Pro Yearly Subscription",
      onSuccess,
      onDismiss,
      onScriptUnavailable,
    });

    expect(appendedScripts).toHaveLength(1);
    mockWindow.Razorpay = RazorpayMock;
    appendedScripts[0]?.dispatch("load");
    await launchPromise;

    expect(onScriptUnavailable).not.toHaveBeenCalled();
    expect(RazorpayMock).toHaveBeenCalledTimes(1);
    expect(RazorpayMock).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "rzp_test_key_123",
        subscription_id: "sub_rzp_live_456",
        description: "HisaabPro Pro Yearly Subscription",
        handler: expect.any(Function),
        modal: { ondismiss: expect.any(Function) },
      }),
    );
    expect(openMock).toHaveBeenCalledTimes(1);

    const callbackPayload = {
      razorpay_payment_id: "pay_789",
      razorpay_subscription_id: "sub_rzp_live_456",
      razorpay_signature: "sig_789",
    };
    capturedOptions!.handler(callbackPayload);
    expect(onSuccess).toHaveBeenCalledWith(callbackPayload);

    capturedOptions!.modal.ondismiss();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
