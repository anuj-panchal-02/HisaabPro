import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockAdminFrom = vi.fn();
const mockServerFrom = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({
    from: mockAdminFrom,
  })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockServerFrom,
  })),
}));

import { getRazorpayEnv, getServerEnv } from "@/lib/env.server";
import {
  getBusinessBillingContext,
  getBusinessPlanTier,
} from "@/lib/queries/billing";
import {
  getPlanIdForInterval,
  getRazorpayClient,
  resolveIntervalFromPlanId,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "@/lib/razorpay/client";
import { syncRazorpaySubscriptionRecord } from "@/lib/razorpay/sync";
import type { RazorpaySubscriptionEntity } from "@/lib/razorpay/types";
import type { SubscriptionRow } from "@/types/database";

const ORIGINAL_ENV = { ...process.env };

function setRazorpayEnv(overrides: Partial<NodeJS.ProcessEnv> = {}) {
  process.env.RAZORPAY_KEY_ID = "rzp_test_key_123";
  process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret_123";
  process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_whsec_test_123";
  process.env.RAZORPAY_PLAN_PRO_MONTHLY = "plan_pro_monthly_test";
  process.env.RAZORPAY_PLAN_PRO_YEARLY = "plan_pro_yearly_test";
  Object.assign(process.env, overrides);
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

function mockSubscriptionsTable(options: {
  existingRow?: {
    razorpay_subscription_id: string | null;
    status: string;
    cancel_at_period_end: boolean;
  } | null;
  existingRowError?: { message: string } | null;
  bySubBusinessId?: string | null;
  byCustomerBusinessId?: string | null;
  upsertError?: { message: string } | null;
} = {}) {
  const upsertMock = vi
    .fn()
    .mockResolvedValue({ error: options.upsertError ?? null });

  const selectMock = vi.fn((columns: string) => {
    if (columns === "business_id") {
      return {
        eq: vi.fn((column: string) => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              column === "razorpay_subscription_id"
                ? options.bySubBusinessId
                  ? { business_id: options.bySubBusinessId }
                  : null
                : options.byCustomerBusinessId
                  ? { business_id: options.byCustomerBusinessId }
                  : null,
            error: null,
          }),
        })),
      };
    }

    return {
      eq: vi.fn(() => ({
        maybeSingle: vi.fn().mockResolvedValue({
          data: options.existingRow ?? null,
          error: options.existingRowError ?? null,
        }),
      })),
    };
  });

  mockAdminFrom.mockReturnValue({
    select: selectMock,
    upsert: upsertMock,
  });

  return { selectMock, upsertMock };
}

describe("Razorpay env, client, plan mapping, and signature verification", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  it("keeps getServerEnv working without Razorpay vars and validates getRazorpayEnv lazily", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    delete process.env.RAZORPAY_PLAN_PRO_MONTHLY;
    delete process.env.RAZORPAY_PLAN_PRO_YEARLY;

    expect(getServerEnv().SUPABASE_SERVICE_ROLE_KEY).toBe("service-role-key");
    expect(() => getRazorpayEnv()).toThrow();

    setRazorpayEnv();
    expect(getRazorpayEnv()).toEqual({
      RAZORPAY_KEY_ID: "rzp_test_key_123",
      RAZORPAY_KEY_SECRET: "rzp_test_secret_123",
      RAZORPAY_WEBHOOK_SECRET: "rzp_whsec_test_123",
      RAZORPAY_PLAN_PRO_MONTHLY: "plan_pro_monthly_test",
      RAZORPAY_PLAN_PRO_YEARLY: "plan_pro_yearly_test",
    });
  });

  it("throws when getRazorpayEnv is called in a browser environment", () => {
    setRazorpayEnv();
    vi.stubGlobal("window", {});
    expect(() => getRazorpayEnv()).toThrow("must not be called in client bundles");
  });

  it("maps intervals to configured Razorpay plan IDs and resolves back", () => {
    setRazorpayEnv();

    expect(getPlanIdForInterval("month")).toBe("plan_pro_monthly_test");
    expect(getPlanIdForInterval("year")).toBe("plan_pro_yearly_test");

    expect(resolveIntervalFromPlanId("plan_pro_monthly_test")).toBe("month");
    expect(resolveIntervalFromPlanId("plan_pro_yearly_test")).toBe("year");
    expect(resolveIntervalFromPlanId("plan_unknown")).toBeNull();
  });

  it("initializes Razorpay singleton client and caches by key_id:key_secret", () => {
    setRazorpayEnv();
    const clientA = getRazorpayClient();
    const clientB = getRazorpayClient();
    expect(clientA).toBe(clientB);
    expect(clientA.subscriptions).toBeDefined();
    expect(clientA.customers).toBeDefined();

    setRazorpayEnv({ RAZORPAY_KEY_SECRET: "rzp_test_secret_rotated" });
    const clientC = getRazorpayClient();
    expect(clientC).not.toBe(clientA);
  });

  it("verifies checkout HMAC signatures in constant time and rejects invalid/malformed hex without throwing", () => {
    setRazorpayEnv();
    const paymentId = "pay_test_123";
    const subscriptionId = "sub_rzp_test_123";
    const validSignature = crypto
      .createHmac("sha256", "rzp_test_secret_123")
      .update(`${paymentId}|${subscriptionId}`)
      .digest("hex");

    expect(
      verifyCheckoutSignature({
        paymentId,
        subscriptionId,
        signature: validSignature,
      })
    ).toBe(true);

    expect(
      verifyCheckoutSignature({
        paymentId,
        subscriptionId,
        signature: validSignature.toUpperCase(),
      })
    ).toBe(true);

    expect(
      verifyCheckoutSignature({
        paymentId: "pay_tampered",
        subscriptionId,
        signature: validSignature,
      })
    ).toBe(false);

    expect(
      verifyCheckoutSignature({
        paymentId,
        subscriptionId,
        signature: "abcd",
      })
    ).toBe(false);

    expect(
      verifyCheckoutSignature({
        paymentId,
        subscriptionId,
        signature: "abc",
      })
    ).toBe(false);

    expect(
      verifyCheckoutSignature({
        paymentId,
        subscriptionId,
        signature: "not-valid-hex!",
      })
    ).toBe(false);

    expect(
      verifyCheckoutSignature({
        paymentId,
        subscriptionId,
        signature: "",
      })
    ).toBe(false);
  });

  it("verifies webhook HMAC signatures in constant time and rejects tampered/malformed signatures", () => {
    setRazorpayEnv();
    const rawBody = JSON.stringify({ event: "subscription.activated" });
    const validSignature = crypto
      .createHmac("sha256", "rzp_whsec_test_123")
      .update(rawBody, "utf8")
      .digest("hex");

    expect(verifyWebhookSignature(rawBody, validSignature)).toBe(true);
    expect(
      verifyWebhookSignature(
        JSON.stringify({ event: "subscription.charged" }),
        validSignature
      )
    ).toBe(false);
    expect(verifyWebhookSignature(rawBody, "deadbeef")).toBe(false);
    expect(verifyWebhookSignature(rawBody, "abc")).toBe(false);
    expect(verifyWebhookSignature(rawBody, "zzzzzzzz")).toBe(false);
    expect(verifyWebhookSignature(rawBody, "")).toBe(false);
  });
});

describe("createAdminClient browser guard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws if createAdminClient is called when window is defined", async () => {
    const actualAdmin = await vi.importActual<
      typeof import("@/lib/supabase/admin")
    >("@/lib/supabase/admin");
    vi.stubGlobal("window", {});
    expect(() => actualAdmin.createAdminClient()).toThrow(
      "must not be called in client bundles"
    );
  });
});

describe("syncRazorpaySubscriptionRecord", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setRazorpayEnv();
    mockAdminFrom.mockReset();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("upserts an active monthly Pro subscription with period bounds and short_url", async () => {
    const { upsertMock } = mockSubscriptionsTable();

    const sub = makeRazorpaySubscription({
      status: "active",
    });

    await syncRazorpaySubscriptionRecord(sub);

    expect(mockAdminFrom).toHaveBeenCalledWith("subscriptions");
    expect(upsertMock).toHaveBeenCalledWith(
      {
        business_id: "biz-1",
        razorpay_customer_id: "cust_rzp_test_123",
        razorpay_subscription_id: "sub_rzp_test_123",
        razorpay_plan_id: "plan_pro_monthly_test",
        short_url: "https://rzp.io/i/test123",
        plan_tier: "pro",
        billing_interval: "month",
        status: "active",
        cancel_at_period_end: false,
        current_period_start: new Date(1793491200 * 1000).toISOString(),
        current_period_end: new Date(1796083200 * 1000).toISOString(),
      },
      { onConflict: "business_id" }
    );
  });

  it("maps yearly pending subscription to past_due Pro and falls back to charge_at when current_end is null", async () => {
    const { upsertMock } = mockSubscriptionsTable();

    const sub = makeRazorpaySubscription({
      plan_id: "plan_pro_yearly_test",
      status: "pending",
      current_start: 1790000000,
      current_end: null,
      charge_at: 1821536000,
    });

    await syncRazorpaySubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-1",
        razorpay_plan_id: "plan_pro_yearly_test",
        plan_tier: "pro",
        billing_interval: "year",
        status: "past_due",
        current_period_start: new Date(1790000000 * 1000).toISOString(),
        current_period_end: new Date(1821536000 * 1000).toISOString(),
      }),
      { onConflict: "business_id" }
    );
  });

  it.each([
    ["active", "active", "pro"],
    ["authenticated", "trialing", "pro"],
    ["pending", "past_due", "pro"],
    ["halted", "unpaid", "free"],
    ["created", "incomplete", "free"],
    ["cancelled", "canceled", "free"],
    ["completed", "canceled", "free"],
    ["expired", "canceled", "free"],
    ["paused", "canceled", "free"],
  ] as const)(
    "normalizes Razorpay status %s -> %s (plan_tier=%s)",
    async (razorpayStatus, expectedStatus, expectedTier) => {
      const { upsertMock } = mockSubscriptionsTable();

      const sub = makeRazorpaySubscription({
        status: razorpayStatus,
      });

      await syncRazorpaySubscriptionRecord(sub);

      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: expectedStatus,
          plan_tier: expectedTier,
        }),
        { onConflict: "business_id" }
      );
    }
  );

  it("normalizes unknown future Razorpay status to canceled and free tier", async () => {
    const { upsertMock } = mockSubscriptionsTable();

    const sub = makeRazorpaySubscription({
      status: "unknown_future_status" as RazorpaySubscriptionEntity["status"],
    });

    await syncRazorpaySubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "canceled",
        plan_tier: "free",
      }),
      { onConflict: "business_id" }
    );
  });

  it.each(["active", "trialing", "past_due"] as const)(
    "does not overwrite an existing %s subscription when a stale different razorpay_subscription_id arrives as non-entitled",
    async (existingActiveStatus) => {
      const { selectMock, upsertMock } = mockSubscriptionsTable({
        existingRow: {
          razorpay_subscription_id: "sub_newer_active_999",
          status: existingActiveStatus,
          cancel_at_period_end: false,
        },
      });

      const staleSub = makeRazorpaySubscription({
        id: "sub_old_cancelled_111",
        status: "cancelled",
      });

      await syncRazorpaySubscriptionRecord(staleSub);

      expect(selectMock).toHaveBeenCalledWith(
        "razorpay_subscription_id, status, cancel_at_period_end"
      );
      expect(upsertMock).not.toHaveBeenCalled();
    }
  );

  it.each(["active", "trialing", "past_due"] as const)(
    "preserves cancel_at_period_end=true when subscription.charged/updated arrives for the same %s subscription",
    async (entitledStatus) => {
      const { upsertMock } = mockSubscriptionsTable({
        existingRow: {
          razorpay_subscription_id: "sub_rzp_test_123",
          status: "active",
          cancel_at_period_end: true,
        },
      });

      const razorpayStatusMap = {
        active: "active",
        trialing: "authenticated",
        past_due: "pending",
      } as const;

      const sub = makeRazorpaySubscription({
        id: "sub_rzp_test_123",
        status: razorpayStatusMap[entitledStatus],
      });

      await syncRazorpaySubscriptionRecord(sub);

      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: entitledStatus,
          cancel_at_period_end: true,
        }),
        { onConflict: "business_id" }
      );
    }
  );

  it("clears cancel_at_period_end when forceCancelAtPeriodEnd is false, preserveCancelAtPeriodEnd is false, or status transitions to canceled", async () => {
    const { upsertMock: upsertForced } = mockSubscriptionsTable({
      existingRow: {
        razorpay_subscription_id: "sub_rzp_test_123",
        status: "active",
        cancel_at_period_end: true,
      },
    });
    await syncRazorpaySubscriptionRecord(makeRazorpaySubscription(), {
      forceCancelAtPeriodEnd: false,
    });
    expect(upsertForced).toHaveBeenCalledWith(
      expect.objectContaining({ cancel_at_period_end: false }),
      { onConflict: "business_id" }
    );

    const { upsertMock: upsertNoPreserve } = mockSubscriptionsTable({
      existingRow: {
        razorpay_subscription_id: "sub_rzp_test_123",
        status: "active",
        cancel_at_period_end: true,
      },
    });
    await syncRazorpaySubscriptionRecord(makeRazorpaySubscription(), {
      preserveCancelAtPeriodEnd: false,
    });
    expect(upsertNoPreserve).toHaveBeenCalledWith(
      expect.objectContaining({ cancel_at_period_end: false }),
      { onConflict: "business_id" }
    );

    const { upsertMock: upsertCanceled } = mockSubscriptionsTable({
      existingRow: {
        razorpay_subscription_id: "sub_rzp_test_123",
        status: "active",
        cancel_at_period_end: true,
      },
    });
    await syncRazorpaySubscriptionRecord(
      makeRazorpaySubscription({ status: "cancelled" })
    );
    expect(upsertCanceled).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "canceled",
        plan_tier: "free",
        cancel_at_period_end: false,
      }),
      { onConflict: "business_id" }
    );
  });

  it("sets cancel_at_period_end=true when forceCancelAtPeriodEnd=true", async () => {
    const { upsertMock } = mockSubscriptionsTable({
      existingRow: {
        razorpay_subscription_id: "sub_rzp_test_123",
        status: "active",
        cancel_at_period_end: false,
      },
    });

    await syncRazorpaySubscriptionRecord(makeRazorpaySubscription(), {
      forceCancelAtPeriodEnd: true,
    });

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        cancel_at_period_end: true,
      }),
      { onConflict: "business_id" }
    );
  });

  it("never grants pro when plan_id does not match configured server plan IDs", async () => {
    const { upsertMock } = mockSubscriptionsTable();

    const sub = makeRazorpaySubscription({
      plan_id: "plan_unrecognized",
      status: "active",
    });

    await syncRazorpaySubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        plan_tier: "free",
        billing_interval: null,
        razorpay_plan_id: "plan_unrecognized",
      }),
      { onConflict: "business_id" }
    );
  });

  it("uses fallbackBusinessId when notes.business_id is missing", async () => {
    const { upsertMock } = mockSubscriptionsTable();

    const sub = makeRazorpaySubscription({
      notes: {},
    });

    await syncRazorpaySubscriptionRecord(sub, {
      fallbackBusinessId: "  biz-fallback  ",
    });

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-fallback",
      }),
      { onConflict: "business_id" }
    );
  });

  it("resolves business_id via razorpay_subscription_id lookup when notes and fallback are absent", async () => {
    const { upsertMock } = mockSubscriptionsTable({
      bySubBusinessId: "biz-from-sub",
    });

    const sub = makeRazorpaySubscription({
      id: "sub_lookup_1",
      notes: {},
      customer_id: null,
    });

    await syncRazorpaySubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-from-sub",
      }),
      { onConflict: "business_id" }
    );
  });

  it("resolves business_id via razorpay_customer_id lookup when subscription lookup misses", async () => {
    const { upsertMock } = mockSubscriptionsTable({
      bySubBusinessId: null,
      byCustomerBusinessId: "biz-from-customer",
    });

    const sub = makeRazorpaySubscription({
      id: "sub_new_2",
      notes: {},
      customer_id: "cust_existing_999",
    });

    await syncRazorpaySubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-from-customer",
        razorpay_customer_id: "cust_existing_999",
      }),
      { onConflict: "business_id" }
    );
  });

  it("throws when neither notes.business_id, fallbackBusinessId, subscription lookup, nor customer lookup resolves a business", async () => {
    mockSubscriptionsTable();

    const sub = makeRazorpaySubscription({
      id: "sub_unresolved_1",
      notes: {},
      customer_id: "cust_unknown",
    });

    await expect(syncRazorpaySubscriptionRecord(sub)).rejects.toThrow(
      "Unable to resolve business_id for Razorpay subscription sub_unresolved_1"
    );
  });

  it("propagates subscription inspect and upsert errors cleanly", async () => {
    mockSubscriptionsTable({
      existingRowError: { message: "db read error" },
    });

    await expect(
      syncRazorpaySubscriptionRecord(makeRazorpaySubscription())
    ).rejects.toThrow(/Failed to inspect existing subscription/);

    mockSubscriptionsTable({
      upsertError: { message: "upsert failed" },
    });

    await expect(
      syncRazorpaySubscriptionRecord(makeRazorpaySubscription())
    ).rejects.toThrow(/Failed to sync subscription record/);
  });
});

describe("getBusinessBillingContext & getBusinessPlanTier", () => {
  beforeEach(() => {
    mockServerFrom.mockReset();
  });

  it("returns subscription, effectiveTier, past_due warning flag, and current IST usage counts", async () => {
    const subscriptionRow: SubscriptionRow = {
      id: "sub-row-1",
      business_id: "biz-1",
      razorpay_customer_id: "cust_1",
      razorpay_subscription_id: "sub_1",
      razorpay_plan_id: "plan_pro_monthly_test",
      short_url: "https://rzp.io/i/sub_1",
      plan_tier: "pro",
      billing_interval: "month",
      status: "past_due",
      cancel_at_period_end: false,
      current_period_start: "2026-11-01T00:00:00.000Z",
      current_period_end: "2026-12-01T00:00:00.000Z",
      created_at: "2026-11-01T00:00:00.000Z",
      updated_at: "2026-11-01T00:00:00.000Z",
    };

    const invoicesLtMock = vi.fn().mockResolvedValue({ count: 7, error: null });
    const invoicesGteMock = vi.fn(() => ({ lt: invoicesLtMock }));
    const invoicesNotMock = vi.fn(() => ({ gte: invoicesGteMock }));
    const invoicesEqMock = vi.fn(() => ({ not: invoicesNotMock }));

    const customersIsMock = vi.fn().mockResolvedValue({ count: 14, error: null });
    const customersEqMock = vi.fn(() => ({ is: customersIsMock }));

    mockServerFrom.mockImplementation((table: string) => {
      if (table === "subscriptions") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: subscriptionRow,
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "invoices") {
        return {
          select: vi.fn(() => ({ eq: invoicesEqMock })),
        };
      }
      if (table === "customers") {
        return {
          select: vi.fn(() => ({ eq: customersEqMock })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const context = await getBusinessBillingContext("biz-1");

    expect(context).toEqual({
      subscription: subscriptionRow,
      effectiveTier: "pro",
      isWarningPastDue: true,
      finalizedInvoicesThisMonth: 7,
      activeCustomersCount: 14,
    });
    expect(invoicesNotMock).toHaveBeenCalledWith("finalized_at", "is", null);
    expect(customersIsMock).toHaveBeenCalledWith("archived_at", null);
  });

  it("defaults to free tier and zero counts when no subscription row exists", async () => {
    mockServerFrom.mockImplementation((table: string) => {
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
      if (table === "invoices") {
        return {
          select: () => ({
            eq: () => ({
              not: () => ({
                gte: () => ({
                  lt: vi.fn().mockResolvedValue({ count: null, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "customers") {
        return {
          select: () => ({
            eq: () => ({
              is: vi.fn().mockResolvedValue({ count: null, error: null }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const context = await getBusinessBillingContext("biz-2");

    expect(context).toEqual({
      subscription: null,
      effectiveTier: "free",
      isWarningPastDue: false,
      finalizedInvoicesThisMonth: 0,
      activeCustomersCount: 0,
    });
  });

  it("getBusinessPlanTier resolves effective tier with single subscriptions lookup", async () => {
    mockServerFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { plan_tier: "pro", status: "past_due" },
            error: null,
          }),
        }),
      }),
    });

    await expect(getBusinessPlanTier("biz-1")).resolves.toBe("pro");
  });
});
