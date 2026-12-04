import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RazorpaySubscriptionEntity } from "@/lib/razorpay/types";

const mockGetUser = vi.fn();
const mockServerFrom = vi.fn();
const mockAdminFrom = vi.fn();
const mockCreateAdminClient = vi.fn(() => ({
  from: mockAdminFrom,
}));

const mockSubscriptionsCreate = vi.fn();
const mockSubscriptionsFetch = vi.fn();
const mockSubscriptionsUpdate = vi.fn();
const mockSubscriptionsCancel = vi.fn();
const mockSyncRazorpaySubscriptionRecord = vi.fn();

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

vi.mock("@/lib/razorpay/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/razorpay/client")>(
    "@/lib/razorpay/client"
  );

  return {
    ...actual,
    getRazorpayClient: vi.fn(() => ({
      subscriptions: {
        create: mockSubscriptionsCreate,
        fetch: mockSubscriptionsFetch,
        update: mockSubscriptionsUpdate,
        cancel: mockSubscriptionsCancel,
      },
    })),
  };
});

vi.mock("@/lib/razorpay/sync", () => ({
  syncRazorpaySubscriptionRecord: (...args: unknown[]) =>
    mockSyncRazorpaySubscriptionRecord(...args),
}));

import { POST as checkoutPost } from "@/app/api/billing/checkout/route";
import { POST as managePost } from "@/app/api/billing/manage/route";
import { POST as verifyPost } from "@/app/api/billing/verify/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";

const ORIGINAL_ENV = { ...process.env };

function setTestEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.hisaabpro.in/";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
  process.env.RAZORPAY_KEY_ID = "rzp_test_key_123";
  process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret_123";
  process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_whsec_test_123";
  process.env.RAZORPAY_PLAN_PRO_MONTHLY = "plan_pro_monthly_test";
  process.env.RAZORPAY_PLAN_PRO_YEARLY = "plan_pro_yearly_test";
}

function signCheckoutCallback(paymentId: string, subscriptionId: string): string {
  return crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET ?? "rzp_test_secret_123")
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");
}

function signWebhookPayload(rawBody: string): string {
  return crypto
    .createHmac(
      "sha256",
      process.env.RAZORPAY_WEBHOOK_SECRET ?? "rzp_whsec_test_123"
    )
    .update(rawBody, "utf8")
    .digest("hex");
}

function makeRazorpaySubscription(
  overrides: Partial<RazorpaySubscriptionEntity> = {}
): RazorpaySubscriptionEntity {
  return {
    id: "sub_rzp_test_123",
    entity: "subscription",
    plan_id: "plan_pro_monthly_test",
    customer_id: "cust_rzp_test_123",
    status: "active",
    current_start: 1793491200,
    current_end: 1796083200,
    charge_at: 1796083200,
    short_url: "https://rzp.io/i/test123",
    notes: {
      business_id: "biz-1",
    },
    ...overrides,
  };
}

function mockAuthenticatedBusiness(
  business: {
    id: string;
    business_name: string;
    owner_name: string | null;
    email: string | null;
    phone: string | null;
  } | null,
  subscription: Record<string, unknown> | null = null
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

describe("POST /api/billing/checkout", () => {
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

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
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

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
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
      owner_name: "Anuj Patel",
      email: "billing@acme.in",
      phone: "+919876543210",
    });

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "week" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(400);
    expect(mockSubscriptionsCreate).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed JSON body", async () => {
    mockAuthenticatedBusiness({
      id: "biz-1",
      business_name: "Acme Traders",
      owner_name: "Anuj Patel",
      email: "billing@acme.in",
      phone: "+919876543210",
    });

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      body: "{not-json",
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(400);
    expect(mockSubscriptionsCreate).not.toHaveBeenCalled();
  });

  it.each(["active", "trialing", "past_due"] as const)(
    "returns 409 with manageRecommended when subscription is %s",
    async (status) => {
      mockAuthenticatedBusiness(
        {
          id: "biz-1",
          business_name: "Acme Traders",
          owner_name: "Anuj Patel",
          email: "billing@acme.in",
          phone: "+919876543210",
        },
        {
          razorpay_customer_id: "cust_existing",
          razorpay_subscription_id: "sub_existing",
          plan_tier: "pro",
          status,
        }
      );

      const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ interval: "month" }),
        headers: { "content-type": "application/json" },
      });

      const res = await checkoutPost(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.manageRecommended).toBe(true);
      expect(typeof body.error).toBe("string");
      expect(mockSubscriptionsCreate).not.toHaveBeenCalled();
    }
  );

  it("creates Razorpay subscription with customer_notify=1, persists incomplete row, and returns checkout payload without exposing key secret", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: "+919876543210",
      },
      null
    );

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({ upsert: upsertMock });

    mockSubscriptionsCreate.mockResolvedValue({
      id: "sub_rzp_new_123",
      plan_id: "plan_pro_yearly_test",
      status: "created",
      short_url: "https://rzp.io/i/new123",
    });

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "year" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body).toEqual({
      keyId: "rzp_test_key_123",
      subscriptionId: "sub_rzp_new_123",
      shortUrl: "https://rzp.io/i/new123",
      businessName: "Acme Traders",
      interval: "year",
      prefill: {
        name: "Anuj Patel",
        email: "billing@acme.in",
        contact: "+919876543210",
      },
    });
    expect(JSON.stringify(body)).not.toContain("rzp_test_secret_123");

    expect(mockSubscriptionsCreate).toHaveBeenCalledWith({
      plan_id: "plan_pro_yearly_test",
      total_count: 10,
      quantity: 1,
      customer_notify: 1,
      notify_info: {
        notify_email: "billing@acme.in",
        notify_phone: "+919876543210",
      },
      notes: {
        business_id: "biz-1",
        owner_id: "user-1",
        interval: "year",
      },
    });

    expect(mockAdminFrom).toHaveBeenCalledWith("subscriptions");
    expect(upsertMock).toHaveBeenCalledWith(
      {
        business_id: "biz-1",
        razorpay_subscription_id: "sub_rzp_new_123",
        razorpay_plan_id: "plan_pro_yearly_test",
        short_url: "https://rzp.io/i/new123",
        plan_tier: "free",
        billing_interval: "year",
        status: "incomplete",
        cancel_at_period_end: false,
        current_period_start: null,
        current_period_end: null,
      },
      { onConflict: "business_id" }
    );
  });

  it("omits notify_info when both email and phone are absent", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: null } },
      error: null,
    });

    mockServerFrom.mockImplementation((table: string) => {
      if (table === "businesses") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: "biz-1",
                  business_name: "Acme Traders",
                  owner_name: "Anuj Patel",
                  email: "   ",
                  phone: "",
                },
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
                data: null,
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table query: ${table}`);
    });

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({ upsert: upsertMock });
    mockSubscriptionsCreate.mockResolvedValue({
      id: "sub_rzp_no_notify",
      plan_id: "plan_pro_monthly_test",
      status: "created",
      short_url: "https://rzp.io/i/no-notify",
    });

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ interval: "month" }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    const createPayload = mockSubscriptionsCreate.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(createPayload).not.toHaveProperty("notify_info");
  });

  it("reuses/replaces prior incomplete row on retry or interval switch and ignores client plan overrides", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: null,
        email: "   ",
        phone: null,
      },
      {
        razorpay_customer_id: null,
        razorpay_subscription_id: "sub_old_incomplete",
        plan_tier: "free",
        status: "incomplete",
      }
    );

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({ upsert: upsertMock });

    mockSubscriptionsCreate.mockResolvedValue({
      id: "sub_rzp_retry_456",
      plan_id: "plan_pro_monthly_test",
      status: "created",
      short_url: "https://rzp.io/i/retry456",
    });

    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({
        interval: "month",
        plan_id: "plan_tampered_free",
        plan_tier: "pro",
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await checkoutPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body).toEqual({
      keyId: "rzp_test_key_123",
      subscriptionId: "sub_rzp_retry_456",
      shortUrl: "https://rzp.io/i/retry456",
      businessName: "Acme Traders",
      interval: "month",
      prefill: {
        name: "Acme Traders",
        email: "owner@example.com",
        contact: "",
      },
    });

    expect(mockSubscriptionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        plan_id: "plan_pro_monthly_test",
        total_count: 120,
        customer_notify: 1,
      })
    );
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-1",
        razorpay_subscription_id: "sub_rzp_retry_456",
        razorpay_plan_id: "plan_pro_monthly_test",
        billing_interval: "month",
        status: "incomplete",
      }),
      { onConflict: "business_id" }
    );
  });
});

describe("POST /api/billing/verify", () => {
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

    const req = new NextRequest("http://localhost:3000/api/billing/verify", {
      method: "POST",
      body: JSON.stringify({
        razorpay_payment_id: "pay_1",
        razorpay_subscription_id: "sub_1",
        razorpay_signature: "sig_1",
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when payload fields are missing or signature is tampered", async () => {
    mockAuthenticatedBusiness({
      id: "biz-1",
      business_name: "Acme Traders",
      owner_name: "Anuj Patel",
      email: "billing@acme.in",
      phone: null,
    });

    const missingFieldReq = new NextRequest(
      "http://localhost:3000/api/billing/verify",
      {
        method: "POST",
        body: JSON.stringify({
          razorpay_payment_id: "pay_1",
          razorpay_subscription_id: "sub_1",
        }),
        headers: { "content-type": "application/json" },
      }
    );

    const missingRes = await verifyPost(missingFieldReq);
    expect(missingRes.status).toBe(400);

    const tamperedReq = new NextRequest(
      "http://localhost:3000/api/billing/verify",
      {
        method: "POST",
        body: JSON.stringify({
          razorpay_payment_id: "pay_1",
          razorpay_subscription_id: "sub_1",
          razorpay_signature: "deadbeef",
        }),
        headers: { "content-type": "application/json" },
      }
    );

    const tamperedRes = await verifyPost(tamperedReq);
    expect(tamperedRes.status).toBe(400);
    expect(await tamperedRes.json()).toEqual({
      error: "Invalid payment signature",
    });
    expect(mockSubscriptionsFetch).not.toHaveBeenCalled();
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();
  });

  it("returns 403 when valid signature subscription belongs to another workspace", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_own_workspace",
      }
    );

    const subscriptionId = "sub_foreign_workspace";
    const paymentId = "pay_valid_1";
    const signature = signCheckoutCallback(paymentId, subscriptionId);

    mockSubscriptionsFetch.mockResolvedValue(
      makeRazorpaySubscription({
        id: subscriptionId,
        notes: { business_id: "biz-other-999" },
      })
    );

    const req = new NextRequest("http://localhost:3000/api/billing/verify", {
      method: "POST",
      body: JSON.stringify({
        razorpay_payment_id: paymentId,
        razorpay_subscription_id: subscriptionId,
        razorpay_signature: signature,
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Subscription does not belong to this workspace",
    });
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();
  });

  it("returns 403 when notes.business_id belongs to another workspace even if DB razorpay_subscription_id matches", async () => {
    const subscriptionId = "sub_mismatched_notes";
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: subscriptionId,
      }
    );

    const paymentId = "pay_valid_mismatch";
    const signature = signCheckoutCallback(paymentId, subscriptionId);

    mockSubscriptionsFetch.mockResolvedValue(
      makeRazorpaySubscription({
        id: subscriptionId,
        notes: { business_id: "biz-foreign-999" },
      })
    );

    const req = new NextRequest("http://localhost:3000/api/billing/verify", {
      method: "POST",
      body: JSON.stringify({
        razorpay_payment_id: paymentId,
        razorpay_subscription_id: subscriptionId,
        razorpay_signature: signature,
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Subscription does not belong to this workspace",
    });
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();
  });

  it("syncs owned subscription with fallbackBusinessId and preserveCancelAtPeriodEnd=false and returns 200", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_test_123",
      }
    );

    const fetchedSub = makeRazorpaySubscription({
      id: "sub_rzp_test_123",
      status: "active",
      notes: { business_id: "biz-1" },
    });
    mockSubscriptionsFetch.mockResolvedValue(fetchedSub);
    mockSyncRazorpaySubscriptionRecord.mockResolvedValue(undefined);

    const paymentId = "pay_valid_2";
    const signature = signCheckoutCallback(paymentId, "sub_rzp_test_123");

    const req = new NextRequest("http://localhost:3000/api/billing/verify", {
      method: "POST",
      body: JSON.stringify({
        razorpay_payment_id: paymentId,
        razorpay_subscription_id: "sub_rzp_test_123",
        razorpay_signature: signature,
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      subscriptionId: "sub_rzp_test_123",
    });
    expect(mockSubscriptionsFetch).toHaveBeenCalledWith("sub_rzp_test_123");
    expect(mockSyncRazorpaySubscriptionRecord).toHaveBeenCalledWith(
      fetchedSub,
      {
        fallbackBusinessId: "biz-1",
        preserveCancelAtPeriodEnd: false,
      }
    );
  });

  it("allows verify when notes.business_id is absent if DB razorpay_subscription_id matches workspace", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_owned_by_db",
      }
    );

    const fetchedSub = makeRazorpaySubscription({
      id: "sub_rzp_owned_by_db",
      notes: {},
    });
    mockSubscriptionsFetch.mockResolvedValue(fetchedSub);
    mockSyncRazorpaySubscriptionRecord.mockResolvedValue(undefined);

    const paymentId = "pay_valid_db_owner";
    const signature = signCheckoutCallback(paymentId, "sub_rzp_owned_by_db");

    const req = new NextRequest("http://localhost:3000/api/billing/verify", {
      method: "POST",
      body: JSON.stringify({
        razorpay_payment_id: paymentId,
        razorpay_subscription_id: "sub_rzp_owned_by_db",
        razorpay_signature: signature,
      }),
      headers: { "content-type": "application/json" },
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(200);
    expect(mockSyncRazorpaySubscriptionRecord).toHaveBeenCalledWith(
      fetchedSub,
      {
        fallbackBusinessId: "biz-1",
        preserveCancelAtPeriodEnd: false,
      }
    );
  });
});

describe("POST /api/billing/manage", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setTestEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns 401 when unauthenticated and 404 when workspace is missing", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const unauthReq = new NextRequest(
      "http://localhost:3000/api/billing/manage",
      {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
        headers: { "content-type": "application/json" },
      }
    );
    expect((await managePost(unauthReq)).status).toBe(401);

    mockAuthenticatedBusiness(null);
    const missingBizReq = new NextRequest(
      "http://localhost:3000/api/billing/manage",
      {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
        headers: { "content-type": "application/json" },
      }
    );
    expect((await managePost(missingBizReq)).status).toBe(404);
  });

  it("returns 400 when workspace has no razorpay_subscription_id", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      null
    );

    const req = new NextRequest("http://localhost:3000/api/billing/manage", {
      method: "POST",
      body: JSON.stringify({ action: "cancel" }),
      headers: { "content-type": "application/json" },
    });

    const res = await managePost(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "No active Razorpay subscription found for this workspace.",
    });
    expect(mockSubscriptionsCancel).not.toHaveBeenCalled();
  });

  it("cancels at cycle end using boolean true and forces cancel_at_period_end=true", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_active_1",
        status: "active",
        billing_interval: "month",
        short_url: "https://rzp.io/i/sub1",
      }
    );

    const cancelledSub = makeRazorpaySubscription({
      id: "sub_rzp_active_1",
      status: "active",
    });
    mockSubscriptionsCancel.mockResolvedValue(cancelledSub);
    mockSyncRazorpaySubscriptionRecord.mockResolvedValue(undefined);

    const req = new NextRequest("http://localhost:3000/api/billing/manage", {
      method: "POST",
      body: JSON.stringify({ action: "cancel" }),
      headers: { "content-type": "application/json" },
    });

    const res = await managePost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      action: "cancel",
      message:
        "Subscription will cancel at the end of the current billing period.",
    });

    expect(mockSubscriptionsCancel).toHaveBeenCalledWith(
      "sub_rzp_active_1",
      true
    );
    expect(mockSubscriptionsCancel.mock.calls[0]?.[1]).toBe(true);
    expect(mockSyncRazorpaySubscriptionRecord).toHaveBeenCalledWith(
      cancelledSub,
      {
        fallbackBusinessId: "biz-1",
        forceCancelAtPeriodEnd: true,
      }
    );
  });

  it("schedules interval switch at cycle_end and handles mandate restriction error cleanly with 400", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_active_1",
        status: "active",
        billing_interval: "month",
        short_url: "https://rzp.io/i/sub1",
      }
    );

    const updatedSub = makeRazorpaySubscription({
      id: "sub_rzp_active_1",
      plan_id: "plan_pro_yearly_test",
    });
    mockSubscriptionsUpdate.mockResolvedValueOnce(updatedSub);
    mockSyncRazorpaySubscriptionRecord.mockResolvedValueOnce(undefined);

    const okReq = new NextRequest("http://localhost:3000/api/billing/manage", {
      method: "POST",
      body: JSON.stringify({
        action: "switch_interval",
        targetInterval: "year",
      }),
      headers: { "content-type": "application/json" },
    });

    const okRes = await managePost(okReq);
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      ok: true,
      action: "switch_interval",
      message: "Billing interval change scheduled for the next renewal cycle.",
    });
    expect(mockSubscriptionsUpdate).toHaveBeenCalledWith("sub_rzp_active_1", {
      plan_id: "plan_pro_yearly_test",
      schedule_change_at: "cycle_end",
    });
    expect(mockSyncRazorpaySubscriptionRecord).toHaveBeenCalledWith(
      updatedSub,
      {
        fallbackBusinessId: "biz-1",
      }
    );

    mockSubscriptionsUpdate.mockRejectedValueOnce({
      error: {
        description: "Plan update is not supported for UPI mandate",
      },
    });

    const mandateErrReq = new NextRequest(
      "http://localhost:3000/api/billing/manage",
      {
        method: "POST",
        body: JSON.stringify({
          action: "switch_interval",
          targetInterval: "year",
        }),
        headers: { "content-type": "application/json" },
      }
    );

    const mandateErrRes = await managePost(mandateErrReq);
    expect(mandateErrRes.status).toBe(400);
    const errBody = await mandateErrRes.json();
    expect(errBody.error).toContain("Unable to switch billing plan");
  });

  it("refreshes short_url on retry_payment, updates DB, and returns retry payload", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_past_due_1",
        status: "past_due",
        billing_interval: "month",
        short_url: "https://rzp.io/i/stale",
      }
    );

    mockSubscriptionsFetch.mockResolvedValue({
      id: "sub_rzp_past_due_1",
      short_url: "https://rzp.io/i/fresh999",
    });

    const eqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: eqMock }));
    mockAdminFrom.mockReturnValue({ update: updateMock });

    const req = new NextRequest("http://localhost:3000/api/billing/manage", {
      method: "POST",
      body: JSON.stringify({ action: "retry_payment" }),
      headers: { "content-type": "application/json" },
    });

    const res = await managePost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      action: "retry_payment",
      keyId: "rzp_test_key_123",
      subscriptionId: "sub_rzp_past_due_1",
      shortUrl: "https://rzp.io/i/fresh999",
    });
    expect(JSON.stringify(body)).not.toContain("rzp_test_secret_123");

    expect(mockSubscriptionsFetch).toHaveBeenCalledWith("sub_rzp_past_due_1");
    expect(mockAdminFrom).toHaveBeenCalledWith("subscriptions");
    expect(updateMock).toHaveBeenCalledWith({
      short_url: "https://rzp.io/i/fresh999",
    });
    expect(eqMock).toHaveBeenCalledWith("business_id", "biz-1");
  });

  it("normalizes whitespace-only fetched short_url to trimmed fallback or null on retry_payment", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_past_due_ws",
        status: "past_due",
        billing_interval: "month",
        short_url: "  https://rzp.io/i/trimmed  ",
      }
    );

    mockSubscriptionsFetch.mockResolvedValue({
      id: "sub_rzp_past_due_ws",
      short_url: "   ",
    });

    const eqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: eqMock }));
    mockAdminFrom.mockReturnValue({ update: updateMock });

    const req = new NextRequest("http://localhost:3000/api/billing/manage", {
      method: "POST",
      body: JSON.stringify({ action: "retry_payment" }),
      headers: { "content-type": "application/json" },
    });

    const res = await managePost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.shortUrl).toBe("https://rzp.io/i/trimmed");
    expect(updateMock).toHaveBeenCalledWith({
      short_url: "https://rzp.io/i/trimmed",
    });
  });

  it("rejects cancel for non-entitled status and switch_interval for past_due or same interval", async () => {
    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_canceled_1",
        status: "canceled",
        billing_interval: "month",
        short_url: null,
      }
    );

    const cancelRes = await managePost(
      new NextRequest("http://localhost:3000/api/billing/manage", {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
        headers: { "content-type": "application/json" },
      })
    );
    expect(cancelRes.status).toBe(400);
    expect(mockSubscriptionsCancel).not.toHaveBeenCalled();

    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_past_due_2",
        status: "past_due",
        billing_interval: "month",
        short_url: null,
      }
    );

    const pastDueSwitchRes = await managePost(
      new NextRequest("http://localhost:3000/api/billing/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "switch_interval",
          targetInterval: "year",
        }),
        headers: { "content-type": "application/json" },
      })
    );
    expect(pastDueSwitchRes.status).toBe(400);
    expect((await pastDueSwitchRes.json()).error).toContain("overdue payment");

    mockAuthenticatedBusiness(
      {
        id: "biz-1",
        business_name: "Acme Traders",
        owner_name: "Anuj Patel",
        email: "billing@acme.in",
        phone: null,
      },
      {
        razorpay_subscription_id: "sub_rzp_active_2",
        status: "active",
        billing_interval: "month",
        short_url: null,
      }
    );

    const sameIntervalRes = await managePost(
      new NextRequest("http://localhost:3000/api/billing/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "switch_interval",
          targetInterval: "month",
        }),
        headers: { "content-type": "application/json" },
      })
    );
    expect(sameIntervalRes.status).toBe(400);
    expect(mockSubscriptionsUpdate).not.toHaveBeenCalled();
  });
});

describe("POST /api/webhooks/razorpay", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setTestEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  function setupWebhookEventsTable(
    options: {
      insertError?: { code?: string; message?: string } | null;
      deleteError?: { code?: string; message?: string } | null;
    } = {}
  ) {
    const insertMock = vi.fn().mockResolvedValue({
      error: options.insertError ?? null,
    });
    const deleteEqMock = vi.fn().mockResolvedValue({
      error: options.deleteError ?? null,
    });
    const deleteMock = vi.fn(() => ({ eq: deleteEqMock }));

    mockAdminFrom.mockImplementation((table: string) => {
      if (table === "billing_webhook_events") {
        return {
          insert: insertMock,
          delete: deleteMock,
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    });

    return { insertMock, deleteMock, deleteEqMock };
  }

  it("returns 400 when x-razorpay-signature header is missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: JSON.stringify({ event: "subscription.activated" }),
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Missing x-razorpay-signature header",
    });
    expect(mockAdminFrom).not.toHaveBeenCalled();
  });

  it("returns 400 when webhook signature is invalid without touching DB", async () => {
    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: JSON.stringify({ event: "subscription.activated" }),
      headers: { "x-razorpay-signature": "deadbeef" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Invalid webhook signature",
    });
    expect(mockAdminFrom).not.toHaveBeenCalled();
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();
  });

  it("returns 500 when RAZORPAY_WEBHOOK_SECRET is missing", async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;

    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: JSON.stringify({ event: "subscription.activated" }),
      headers: { "x-razorpay-signature": "abcdef1234" },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Razorpay webhook handler is not configured",
    });
    expect(mockAdminFrom).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid JSON or missing event field", async () => {
    const invalidJson = "{bad-json";
    const invalidJsonReq = new NextRequest(
      "http://localhost:3000/api/webhooks/razorpay",
      {
        method: "POST",
        body: invalidJson,
        headers: { "x-razorpay-signature": signWebhookPayload(invalidJson) },
      }
    );

    const invalidJsonRes = await webhookPost(invalidJsonReq);
    expect(invalidJsonRes.status).toBe(400);
    expect(await invalidJsonRes.json()).toEqual({
      error: "Invalid webhook payload",
    });

    const missingEventBody = JSON.stringify({ created_at: 1793491200 });
    const missingEventReq = new NextRequest(
      "http://localhost:3000/api/webhooks/razorpay",
      {
        method: "POST",
        body: missingEventBody,
        headers: {
          "x-razorpay-signature": signWebhookPayload(missingEventBody),
        },
      }
    );

    const missingEventRes = await webhookPost(missingEventReq);
    expect(missingEventRes.status).toBe(400);
    expect(mockAdminFrom).not.toHaveBeenCalled();
  });

  it("returns 200 { received: true, duplicate: true } on 23505 duplicate x-razorpay-event-id without calling sync", async () => {
    const { insertMock } = setupWebhookEventsTable({
      insertError: { code: "23505", message: "duplicate key value" },
    });

    const rawBody = JSON.stringify({
      event: "subscription.activated",
      created_at: 1793491200,
      payload: {
        subscription: {
          entity: makeRazorpaySubscription(),
        },
      },
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: rawBody,
      headers: {
        "x-razorpay-signature": signWebhookPayload(rawBody),
        "x-razorpay-event-id": "evt_dup_rzp_1",
      },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, duplicate: true });
    expect(insertMock).toHaveBeenCalledWith({
      event_id: "evt_dup_rzp_1",
      event_type: "subscription.activated",
    });
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();
  });

  it("builds safe non-colliding fallback event IDs when x-razorpay-event-id is absent", async () => {
    const { insertMock } = setupWebhookEventsTable();
    mockSyncRazorpaySubscriptionRecord.mockResolvedValue(undefined);

    const subPayload = JSON.stringify({
      event: "subscription.charged",
      created_at: 1793491200,
      payload: {
        subscription: {
          entity: makeRazorpaySubscription({ id: "sub_fallback_1" }),
        },
      },
    });

    const subRes = await webhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        body: subPayload,
        headers: { "x-razorpay-signature": signWebhookPayload(subPayload) },
      })
    );
    expect(subRes.status).toBe(200);
    expect(insertMock).toHaveBeenNthCalledWith(1, {
      event_id: "subscription.charged:sub_fallback_1:1793491200",
      event_type: "subscription.charged",
    });

    const payloadA = JSON.stringify({
      event: "payment.captured",
      created_at: 1793491200,
      payload: { payment: { entity: { id: "pay_a" } } },
    });
    const payloadB = JSON.stringify({
      event: "payment.captured",
      created_at: 1793491200,
      payload: { payment: { entity: { id: "pay_b" } } },
    });

    await webhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        body: payloadA,
        headers: { "x-razorpay-signature": signWebhookPayload(payloadA) },
      })
    );
    await webhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        body: payloadB,
        headers: { "x-razorpay-signature": signWebhookPayload(payloadB) },
      })
    );

    const insertedEventIdA = insertMock.mock.calls[1]?.[0]?.event_id;
    const insertedEventIdB = insertMock.mock.calls[2]?.[0]?.event_id;
    expect(typeof insertedEventIdA).toBe("string");
    expect(typeof insertedEventIdB).toBe("string");
    expect(insertedEventIdA).not.toBe(insertedEventIdB);
  });

  it.each([
    "subscription.authenticated",
    "subscription.activated",
    "subscription.charged",
    "subscription.pending",
    "subscription.halted",
    "subscription.cancelled",
    "subscription.completed",
    "subscription.paused",
    "subscription.resumed",
    "subscription.updated",
  ] as const)("triggers syncRazorpaySubscriptionRecord on %s", async (event) => {
    setupWebhookEventsTable();
    mockSyncRazorpaySubscriptionRecord.mockResolvedValue(undefined);

    const subEntity = makeRazorpaySubscription({
      status: event === "subscription.cancelled" ? "cancelled" : "active",
    });
    const rawBody = JSON.stringify({
      event,
      created_at: 1793491200,
      payload: {
        subscription: {
          entity: subEntity,
        },
      },
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: rawBody,
      headers: {
        "x-razorpay-signature": signWebhookPayload(rawBody),
        "x-razorpay-event-id": `evt_${event}`,
      },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockSyncRazorpaySubscriptionRecord).toHaveBeenCalledWith(subEntity);
  });

  it("records idempotency key and returns 200 for unknown events without calling sync", async () => {
    const { insertMock } = setupWebhookEventsTable();

    const rawBody = JSON.stringify({
      event: "order.paid",
      created_at: 1793491200,
      payload: {},
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: rawBody,
      headers: {
        "x-razorpay-signature": signWebhookPayload(rawBody),
        "x-razorpay-event-id": "evt_order_paid_1",
      },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(insertMock).toHaveBeenCalledWith({
      event_id: "evt_order_paid_1",
      event_type: "order.paid",
    });
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();
  });

  it("rolls back billing_webhook_events row and returns 500 when syncRazorpaySubscriptionRecord throws", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const { deleteEqMock } = setupWebhookEventsTable();
    mockSyncRazorpaySubscriptionRecord.mockRejectedValue(
      new Error("DB sync failure")
    );

    const rawBody = JSON.stringify({
      event: "subscription.activated",
      created_at: 1793491200,
      payload: {
        subscription: {
          entity: makeRazorpaySubscription(),
        },
      },
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: rawBody,
      headers: {
        "x-razorpay-signature": signWebhookPayload(rawBody),
        "x-razorpay-event-id": "evt_sync_fail_1",
      },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Failed to process webhook event",
    });
    expect(deleteEqMock).toHaveBeenCalledWith("event_id", "evt_sync_fail_1");

    consoleErrorSpy.mockRestore();
  });

  it("does not throw if rollback cleanup fails after sync failure and still returns 500", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const { deleteEqMock } = setupWebhookEventsTable({
      deleteError: { code: "42501", message: "permission denied" },
    });
    mockSyncRazorpaySubscriptionRecord.mockRejectedValue(
      new Error("DB sync failure")
    );

    const rawBody = JSON.stringify({
      event: "subscription.charged",
      created_at: 1793491200,
      payload: {
        subscription: {
          entity: makeRazorpaySubscription(),
        },
      },
    });

    const req = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: rawBody,
      headers: {
        "x-razorpay-signature": signWebhookPayload(rawBody),
        "x-razorpay-event-id": "evt_cleanup_fail_1",
      },
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(500);
    expect(deleteEqMock).toHaveBeenCalledWith("event_id", "evt_cleanup_fail_1");

    consoleErrorSpy.mockRestore();
  });

  it("returns 500 when createAdminClient fails or non-23505 insert error occurs", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const rawBody = JSON.stringify({
      event: "subscription.activated",
      created_at: 1793491200,
      payload: {
        subscription: {
          entity: makeRazorpaySubscription(),
        },
      },
    });

    mockCreateAdminClient.mockImplementationOnce(() => {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    });

    const adminCfgRes = await webhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        body: rawBody,
        headers: {
          "x-razorpay-signature": signWebhookPayload(rawBody),
          "x-razorpay-event-id": "evt_admin_err_1",
        },
      })
    );
    expect(adminCfgRes.status).toBe(500);
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();

    setupWebhookEventsTable({
      insertError: { code: "57014", message: "statement timeout" },
    });

    const insertErrRes = await webhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        body: rawBody,
        headers: {
          "x-razorpay-signature": signWebhookPayload(rawBody),
          "x-razorpay-event-id": "evt_insert_err_1",
        },
      })
    );
    expect(insertErrRes.status).toBe(500);
    expect(mockSyncRazorpaySubscriptionRecord).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });
});
