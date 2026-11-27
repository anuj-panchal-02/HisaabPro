import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const mockGetUser = vi.fn();
const mockServerFrom = vi.fn();
const mockAdminFrom = vi.fn();
const mockCreateAdminClient = vi.fn(() => ({
  from: mockAdminFrom,
}));

const mockCustomersCreate = vi.fn();
const mockCheckoutSessionsCreate = vi.fn();
const mockBillingPortalSessionsCreate = vi.fn();
const mockSubscriptionsRetrieve = vi.fn();
const mockWebhooksConstructEvent = vi.fn();

const mockSyncStripeSubscriptionRecord = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockServerFrom,
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/stripe/client", () => ({
  getStripeClient: vi.fn(() => ({
    customers: {
      create: mockCustomersCreate,
    },
    checkout: {
      sessions: {
        create: mockCheckoutSessionsCreate,
      },
    },
    billingPortal: {
      sessions: {
        create: mockBillingPortalSessionsCreate,
      },
    },
    subscriptions: {
      retrieve: mockSubscriptionsRetrieve,
    },
    webhooks: {
      constructEvent: mockWebhooksConstructEvent,
    },
  })),
  getPriceIdForInterval: vi.fn((interval: "month" | "year") =>
    interval === "month" ? "price_pro_monthly_test" : "price_pro_yearly_test",
  ),
}));

vi.mock("@/lib/stripe/sync", () => ({
  syncStripeSubscriptionRecord: (...args: unknown[]) =>
    mockSyncStripeSubscriptionRecord(...args),
}));

import { POST as checkoutPost } from "@/app/api/stripe/checkout/route";
import { POST as portalPost } from "@/app/api/stripe/portal/route";
import { POST as webhookPost } from "@/app/api/webhooks/stripe/route";

const ORIGINAL_ENV = { ...process.env };

function setTestEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.hisaabpro.in/";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
  process.env.STRIPE_SECRET_KEY = "sk_test_123";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
  process.env.STRIPE_PRICE_PRO_MONTHLY = "price_pro_monthly_test";
  process.env.STRIPE_PRICE_PRO_YEARLY = "price_pro_yearly_test";
}

function makeStripeSubscription(
  overrides: Partial<Stripe.Subscription> = {},
): Stripe.Subscription {
  return {
    id: "sub_test_123",
    object: "subscription",
    customer: "cus_test_123",
    status: "active",
    cancel_at_period_end: false,
    metadata: {
      business_id: "biz-1",
    },
    items: {
      object: "list",
      data: [
        {
          id: "si_1",
          object: "subscription_item",
          current_period_start: 1793491200,
          current_period_end: 1796083200,
          price: { id: "price_pro_monthly_test" } as Stripe.Price,
        } as unknown as Stripe.SubscriptionItem,
      ],
      has_more: false,
      url: "/v1/subscription_items",
    },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

function mockAuthenticatedBusiness(
  business: { id: string; business_name: string; email: string | null } | null,
  subscription: Record<string, unknown> | null = null,
) {
  mockGetUser.mockResolvedValue({
    data: { user: { id: "user-1", email: "owner@example.com" } },
    error: null,
  });

  mockServerFrom.mockImplementation((table: string) => {
    if (table === "businesses") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: business,
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === "subscriptions") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: subscription,
              error: null,
            }),
          }),
        }),
      };
    }

    throw new Error(`Unexpected table query: ${table}`);
  });
}

describe("POST /api/stripe/checkout", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setTestEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "month" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("returns 404 when the authenticated user has no business workspace", async () => {
    mockAuthenticatedBusiness(null);

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "month" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(404);
  });

  it("returns 400 for invalid or missing billing interval", async () => {
    mockAuthenticatedBusiness({
      id: "biz-1",
      business_name: "Acme Traders",
      email: "billing@acme.in",
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "week" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(400);
    expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed JSON body", async () => {
    mockAuthenticatedBusiness({
      id: "biz-1",
      business_name: "Acme Traders",
      email: "billing@acme.in",
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: "{not-json",
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(400);
    expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
  });

  it.each(["active", "trialing", "past_due"] as const)(
    "returns 409 with portalRecommended when subscription is %s",
    async (status) => {
      mockAuthenticatedBusiness(
        {
          id: "biz-1",
          business_name: "Acme Traders",
          email: "billing@acme.in",
        },
        {
          stripe_customer_id: "cus_existing",
          stripe_subscription_id: "sub_existing",
          plan_tier: "pro",
          status,
        },
      );

      const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
        method: "POST",
        body: JSON.stringify({ interval: "month" }),
        headers: { "content-type": "application/json" },
      });

      const res = await checkoutPost(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.portalRecommended).toBe(true);
      expect(typeof body.error).toBe("string");
      expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
    },
  );

  it("creates a Stripe customer, upserts subscriptions row via admin client, and creates Checkout session", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        email: "billing@acme.in",
      },
      null,
    );

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({ upsert: upsertMock });

    mockCustomersCreate.mockResolvedValue({ id: "cus_new_123" });
    mockCheckoutSessionsCreate.mockResolvedValue({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "year" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });

    expect(mockCustomersCreate).toHaveBeenCalledWith({
      email: "billing@acme.in",
      name: "Acme Traders",
      metadata: {
        business_id: "biz-1",
        owner_id: "user-1",
      },
    });

    expect(mockAdminFrom).toHaveBeenCalledWith("subscriptions");
    expect(upsertMock).toHaveBeenCalledWith(
      {
        business_id: "biz-1",
        stripe_customer_id: "cus_new_123",
        plan_tier: "free",
        status: "active",
      },
      { onConflict: "business_id" },
    );

    expect(mockCheckoutSessionsCreate).toHaveBeenCalledWith({
      mode: "subscription",
      customer: "cus_new_123",
      line_items: [{ price: "price_pro_yearly_test", quantity: 1 }],
      success_url: "https://app.hisaabpro.in/settings?tab=billing&checkout=success",
      cancel_url: "https://app.hisaabpro.in/pricing?checkout=cancelled",
      client_reference_id: "biz-1",
      metadata: {
        business_id: "biz-1",
        tier: "pro",
        interval: "year",
      },
      subscription_data: {
        metadata: {
          business_id: "biz-1",
        },
      },
      allow_promotion_codes: true,
    });
  });

  it("reuses existing stripe_customer_id when subscription is canceled", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        email: null,
      },
      {
        stripe_customer_id: "cus_existing_456",
        stripe_subscription_id: "sub_old_456",
        plan_tier: "free",
        status: "canceled",
      },
    );

    mockCheckoutSessionsCreate.mockResolvedValue({
      id: "cs_test_456",
      url: "https://checkout.stripe.com/c/pay/cs_test_456",
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "month" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: "https://checkout.stripe.com/c/pay/cs_test_456",
    });
    expect(mockCustomersCreate).not.toHaveBeenCalled();
    expect(mockAdminFrom).not.toHaveBeenCalled();
    expect(mockCheckoutSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "cus_existing_456",
        line_items: [{ price: "price_pro_monthly_test", quantity: 1 }],
        client_reference_id: "biz-1",
      }),
    );
  });

  it("returns an actionable error when Stripe has no active INR payment methods configured", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        email: "billing@acme.in",
      },
      {
        stripe_customer_id: "cus_existing_456",
        stripe_subscription_id: null,
        plan_tier: "free",
        status: "active",
      },
    );

    mockCheckoutSessionsCreate.mockRejectedValueOnce(
      new Error(
        "No valid payment method types for this Checkout Session. Please ensure that you have activated payment methods compatible with your chosen currency in your dashboard",
      ),
    );

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "month" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("Settings -> Payment methods");
  });

  it("falls back to trimmed user email when business email is whitespace-only", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        email: "   ",
      },
      null,
    );

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({ upsert: upsertMock });
    mockCustomersCreate.mockResolvedValue({ id: "cus_trimmed_123" });
    mockCheckoutSessionsCreate.mockResolvedValue({
      id: "cs_trimmed_123",
      url: "https://checkout.stripe.com/c/pay/cs_trimmed_123",
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "month" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    expect(mockCustomersCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "owner@example.com",
      }),
    );
  });

  it("ignores client-supplied priceId or plan_tier overrides and uses server price mapping", async () => {
    mockAuthenticatedBusiness(
      { id: "biz-1", business_name: "Acme Traders", email: "billing@acme.in" },
      { stripe_customer_id: "cus_existing_456" },
    );
    mockCheckoutSessionsCreate.mockResolvedValue({
      id: "cs_safe_1",
      url: "https://checkout.stripe.com/c/pay/cs_safe_1",
    });

    const req = new NextRequest("http://localhost:3000/api/stripe/checkout", {
      method: "POST",
      body: JSON.stringify({
        interval: "year",
        priceId: "price_tampered_free",
        plan_tier: "free",
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    expect(mockCheckoutSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_pro_yearly_test", quantity: 1 }],
      }),
    );
  });
});

describe("POST /api/stripe/portal", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setTestEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const res = await portalPost();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("returns 404 when the authenticated user has no business workspace", async () => {
    mockAuthenticatedBusiness(null);

    const res = await portalPost();
    expect(res.status).toBe(404);
    expect(mockBillingPortalSessionsCreate).not.toHaveBeenCalled();
  });

  it("returns 400 when workspace has no stripe_customer_id", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        email: "billing@acme.in",
      },
      null,
    );

    const res = await portalPost();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "No Stripe billing profile found. Upgrade to Pro first.",
    });
    expect(mockBillingPortalSessionsCreate).not.toHaveBeenCalled();
  });

  it("returns 200 { url } for a workspace with stripe_customer_id", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        email: "billing@acme.in",
      },
      {
        stripe_customer_id: "cus_portal_123",
      },
    );

    mockBillingPortalSessionsCreate.mockResolvedValue({
      url: "https://billing.stripe.com/p/session/test_123",
    });

    const res = await portalPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: "https://billing.stripe.com/p/session/test_123",
    });
    expect(mockBillingPortalSessionsCreate).toHaveBeenCalledWith({
      customer: "cus_portal_123",
      return_url: "https://app.hisaabpro.in/settings?tab=billing",
    });
  });
});

describe("POST /api/webhooks/stripe", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setTestEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  function setupWebhookEventsTable(options: {
    insertError?: { code?: string; message?: string } | null;
    deleteError?: { code?: string; message?: string } | null;
  } = {}) {
    const insertMock = vi.fn().mockResolvedValue({
      error: options.insertError ?? null,
    });
    const deleteEqMock = vi.fn().mockResolvedValue({
      error: options.deleteError ?? null,
    });
    const deleteMock = vi.fn(() => ({ eq: deleteEqMock }));

    mockAdminFrom.mockImplementation((table: string) => {
      if (table === "stripe_webhook_events") {
        return {
          insert: insertMock,
          delete: deleteMock,
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    });

    return { insertMock, deleteMock, deleteEqMock };
  }

  it("returns 400 when stripe-signature header is missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "{}",
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(400);
    expect(mockWebhooksConstructEvent).not.toHaveBeenCalled();
  });

  it("returns 400 when webhook signature verification fails", async () => {
    mockWebhooksConstructEvent.mockImplementation(() => {
      throw new Error("Webhook signature verification failed");
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: '{"id":"evt_bad"}',
      headers: { "stripe-signature": "t=123,v1=bad" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(400);
    expect(mockAdminFrom).not.toHaveBeenCalled();
  });

  it("returns 200 { received: true, duplicate: true } on 23505 duplicate event", async () => {
    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_dup_1",
      type: "customer.subscription.updated",
      data: { object: makeStripeSubscription() },
    } as unknown as Stripe.Event);

    setupWebhookEventsTable({
      insertError: { code: "23505", message: "duplicate key value" },
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-payload",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, duplicate: true });
    expect(mockSyncStripeSubscriptionRecord).not.toHaveBeenCalled();
  });

  it("syncs subscription on checkout.session.completed using client_reference_id fallback", async () => {
    const sub = makeStripeSubscription({ metadata: {} });
    mockSubscriptionsRetrieve.mockResolvedValue(sub);
    mockSyncStripeSubscriptionRecord.mockResolvedValue(undefined);

    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_checkout_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_1",
          subscription: "sub_test_123",
          client_reference_id: "biz-checkout-1",
          metadata: { business_id: "biz-meta-1" },
        },
      },
    } as unknown as Stripe.Event);

    const { insertMock } = setupWebhookEventsTable();

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-checkout-payload",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockWebhooksConstructEvent).toHaveBeenCalledWith(
      "raw-checkout-payload",
      "t=123,v1=valid",
      "whsec_test_123",
    );
    expect(insertMock).toHaveBeenCalledWith({
      event_id: "evt_checkout_1",
      event_type: "checkout.session.completed",
    });
    expect(mockSubscriptionsRetrieve).toHaveBeenCalledWith("sub_test_123");
    expect(mockSyncStripeSubscriptionRecord).toHaveBeenCalledWith(
      sub,
      "biz-checkout-1",
    );
  });

  it.each([
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
  ] as const)("syncs subscription on %s", async (eventType) => {
    const sub = makeStripeSubscription({
      status: eventType === "customer.subscription.deleted" ? "canceled" : "active",
    });
    mockSyncStripeSubscriptionRecord.mockResolvedValue(undefined);
    mockWebhooksConstructEvent.mockReturnValue({
      id: `evt_${eventType}`,
      type: eventType,
      data: { object: sub },
    } as unknown as Stripe.Event);

    setupWebhookEventsTable();

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-sub-payload",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockSyncStripeSubscriptionRecord).toHaveBeenCalledWith(sub);
  });

  it("retrieves and syncs subscription on invoice.paid via parent.subscription_details.subscription", async () => {
    const sub = makeStripeSubscription({ status: "active" });
    mockSubscriptionsRetrieve.mockResolvedValue(sub);
    mockSyncStripeSubscriptionRecord.mockResolvedValue(undefined);

    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_inv_paid",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_1",
          parent: {
            type: "subscription_details",
            subscription_details: {
              subscription: "sub_from_parent",
              metadata: { business_id: "biz-1" },
            },
          },
        },
      },
    } as unknown as Stripe.Event);

    setupWebhookEventsTable();

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-inv-paid",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockSubscriptionsRetrieve).toHaveBeenCalledWith("sub_from_parent");
    expect(mockSyncStripeSubscriptionRecord).toHaveBeenCalledWith(sub, "biz-1");
  });

  it("retrieves and syncs subscription on invoice.payment_failed via legacy subscription field", async () => {
    const sub = makeStripeSubscription({ status: "past_due" });
    mockSubscriptionsRetrieve.mockResolvedValue(sub);
    mockSyncStripeSubscriptionRecord.mockResolvedValue(undefined);

    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_inv_failed",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_2",
          parent: null,
          subscription: "sub_legacy_123",
        },
      },
    } as unknown as Stripe.Event);

    setupWebhookEventsTable();

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-inv-failed",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockSubscriptionsRetrieve).toHaveBeenCalledWith("sub_legacy_123");
    expect(mockSyncStripeSubscriptionRecord).toHaveBeenCalledWith(sub, undefined);
  });

  it("deletes stripe_webhook_events receipt and returns 500 when processing throws", async () => {
    const sub = makeStripeSubscription();
    mockSyncStripeSubscriptionRecord.mockRejectedValue(
      new Error("DB write failed"),
    );

    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_fail_1",
      type: "customer.subscription.updated",
      data: { object: sub },
    } as unknown as Stripe.Event);

    const { deleteEqMock } = setupWebhookEventsTable();

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-fail-payload",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(deleteEqMock).toHaveBeenCalledWith("event_id", "evt_fail_1");
  });

  it("returns 500 JSON when createAdminClient throws due to missing configuration", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_admin_cfg_fail",
      type: "customer.subscription.updated",
      data: { object: makeStripeSubscription() },
    } as unknown as Stripe.Event);

    mockCreateAdminClient.mockImplementationOnce(() => {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-admin-cfg-fail",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Webhook server configuration error.",
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Stripe webhook Supabase admin configuration error",
      expect.objectContaining({
        eventId: "evt_admin_cfg_fail",
      }),
    );

    consoleErrorSpy.mockRestore();
  });

  it("logs cleanupError when webhook receipt rollback resolves with an error", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const sub = makeStripeSubscription();
    mockSyncStripeSubscriptionRecord.mockRejectedValue(
      new Error("DB write failed"),
    );

    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_rollback_err_1",
      type: "customer.subscription.updated",
      data: { object: sub },
    } as unknown as Stripe.Event);

    const { deleteEqMock } = setupWebhookEventsTable({
      deleteError: { code: "42501", message: "permission denied" },
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-rollback-err",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(deleteEqMock).toHaveBeenCalledWith("event_id", "evt_rollback_err_1");
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Failed to roll back Stripe webhook receipt",
      expect.objectContaining({
        eventId: "evt_rollback_err_1",
        code: "42501",
        message: "permission denied",
      }),
    );

    consoleErrorSpy.mockRestore();
  });

  it("returns 200 without syncing for unhandled event types", async () => {
    mockWebhooksConstructEvent.mockReturnValue({
      id: "evt_other_1",
      type: "customer.created",
      data: { object: { id: "cus_1" } },
    } as unknown as Stripe.Event);

    setupWebhookEventsTable();

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "raw-other",
      headers: { "stripe-signature": "t=123,v1=valid" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockSyncStripeSubscriptionRecord).not.toHaveBeenCalled();
    expect(mockSubscriptionsRetrieve).not.toHaveBeenCalled();
  });

  it("returns 500 JSON when Stripe webhook env secret is missing", async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: "{}",
      headers: { "stripe-signature": "t=123,v1=sig" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Stripe webhook handler is not configured",
    });
  });
});
