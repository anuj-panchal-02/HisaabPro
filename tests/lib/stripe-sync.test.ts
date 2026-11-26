import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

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

import { getServerEnv, getStripeEnv } from "@/lib/env.server";
import {
  getPriceIdForInterval,
  getStripeClient,
  resolveIntervalFromPriceId,
} from "@/lib/stripe/client";
import { syncStripeSubscriptionRecord } from "@/lib/stripe/sync";
import {
  getBusinessBillingContext,
  getBusinessPlanTier,
} from "@/lib/queries/billing";
import type { SubscriptionRow } from "@/types/database";

const ORIGINAL_ENV = { ...process.env };

function setStripeEnv(overrides: Partial<NodeJS.ProcessEnv> = {}) {
  process.env.STRIPE_SECRET_KEY = "sk_test_123";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
  process.env.STRIPE_PRICE_PRO_MONTHLY = "price_pro_monthly_test";
  process.env.STRIPE_PRICE_PRO_YEARLY = "price_pro_yearly_test";
  Object.assign(process.env, overrides);
}

function makeStripeSubscription(
  overrides: Partial<Stripe.Subscription> & {
    current_period_start?: number;
    current_period_end?: number;
  } = {}
): Stripe.Subscription {
  const base = {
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
          id: "si_test_123",
          object: "subscription_item",
          current_period_start: 1793491200,
          current_period_end: 1796083200,
          price: {
            id: "price_pro_monthly_test",
          } as Stripe.Price,
        } as unknown as Stripe.SubscriptionItem,
      ],
      has_more: false,
      url: "/v1/subscription_items",
    },
  };

  return {
    ...base,
    ...overrides,
  } as unknown as Stripe.Subscription;
}

describe("Stripe env and price mapping", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  it("keeps getServerEnv working without Stripe vars and fails getStripeEnv lazily", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_PRICE_PRO_MONTHLY;
    delete process.env.STRIPE_PRICE_PRO_YEARLY;

    expect(getServerEnv().SUPABASE_SERVICE_ROLE_KEY).toBe("service-role-key");
    expect(() => getStripeEnv()).toThrow();
  });

  it("throws when getStripeEnv is called in a browser environment", () => {
    setStripeEnv();
    vi.stubGlobal("window", {});
    expect(() => getStripeEnv()).toThrow("must not be called in client bundles");
  });

  it("maps intervals to configured Stripe price IDs and resolves back", () => {
    setStripeEnv();

    expect(getPriceIdForInterval("month")).toBe("price_pro_monthly_test");
    expect(getPriceIdForInterval("year")).toBe("price_pro_yearly_test");

    expect(resolveIntervalFromPriceId("price_pro_monthly_test")).toBe("month");
    expect(resolveIntervalFromPriceId("price_pro_yearly_test")).toBe("year");
    expect(resolveIntervalFromPriceId("price_unknown")).toBeNull();
  });

  it("initializes Stripe client using STRIPE_SECRET_KEY", () => {
    setStripeEnv();
    const client = getStripeClient();
    expect(client).toBeDefined();
    expect(client.webhooks).toBeDefined();
    expect(client.checkout).toBeDefined();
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

describe("syncStripeSubscriptionRecord", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setStripeEnv();
    mockAdminFrom.mockReset();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("upserts an active monthly Pro subscription using item-level period bounds", async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({
      upsert: upsertMock,
    });

    const sub = makeStripeSubscription({
      status: "active",
      cancel_at_period_end: false,
    });

    await syncStripeSubscriptionRecord(sub);

    expect(mockAdminFrom).toHaveBeenCalledWith("subscriptions");
    expect(upsertMock).toHaveBeenCalledWith(
      {
        business_id: "biz-1",
        stripe_customer_id: "cus_test_123",
        stripe_subscription_id: "sub_test_123",
        stripe_price_id: "price_pro_monthly_test",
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

  it("maps past_due yearly Pro subscription with cancel_at_period_end=true and legacy top-level period fallback", async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({
      upsert: upsertMock,
    });

    const sub = makeStripeSubscription({
      status: "past_due",
      cancel_at_period_end: true,
      current_period_start: 1790000000,
      current_period_end: 1821536000,
      items: {
        object: "list",
        data: [
          {
            id: "si_yearly",
            object: "subscription_item",
            price: {
              id: "price_pro_yearly_test",
            } as Stripe.Price,
          } as unknown as Stripe.SubscriptionItem,
        ],
        has_more: false,
        url: "/v1/subscription_items",
      },
    });

    await syncStripeSubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      {
        business_id: "biz-1",
        stripe_customer_id: "cus_test_123",
        stripe_subscription_id: "sub_test_123",
        stripe_price_id: "price_pro_yearly_test",
        plan_tier: "pro",
        billing_interval: "year",
        status: "past_due",
        cancel_at_period_end: true,
        current_period_start: new Date(1790000000 * 1000).toISOString(),
        current_period_end: new Date(1821536000 * 1000).toISOString(),
      },
      { onConflict: "business_id" }
    );
  });

  it("downgrades plan_tier to free when subscription is canceled", async () => {
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: { stripe_subscription_id: "sub_test_123", status: "active" },
      error: null,
    });
    const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({
      select: selectMock,
      upsert: upsertMock,
    });

    const sub = makeStripeSubscription({
      status: "canceled",
      cancel_at_period_end: false,
    });

    await syncStripeSubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-1",
        plan_tier: "free",
        billing_interval: "month",
        status: "canceled",
        cancel_at_period_end: false,
      }),
      { onConflict: "business_id" }
    );
  });

  it.each(["incomplete", "unpaid", "incomplete_expired"] as const)(
    "persists plan_tier free when subscription status is %s",
    async (nonEntitledStatus) => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: { stripe_subscription_id: "sub_test_123", status: "incomplete" },
        error: null,
      });
      const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
      const selectMock = vi.fn(() => ({ eq: eqMock }));
      const upsertMock = vi.fn().mockResolvedValue({ error: null });
      mockAdminFrom.mockReturnValue({
        select: selectMock,
        upsert: upsertMock,
      });

      const sub = makeStripeSubscription({
        status: nonEntitledStatus,
      });

      await syncStripeSubscriptionRecord(sub);

      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          business_id: "biz-1",
          plan_tier: "free",
          billing_interval: "month",
          status: nonEntitledStatus,
        }),
        { onConflict: "business_id" }
      );
    }
  );

  it.each(["active", "trialing", "past_due"] as const)(
    "does not overwrite an existing %s subscription when a stale different stripe_subscription_id arrives as non-entitled",
    async (existingActiveStatus) => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: {
          stripe_subscription_id: "sub_newer_active_999",
          status: existingActiveStatus,
        },
        error: null,
      });
      const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
      const selectMock = vi.fn(() => ({ eq: eqMock }));
      const upsertMock = vi.fn().mockResolvedValue({ error: null });

      mockAdminFrom.mockReturnValue({
        select: selectMock,
        upsert: upsertMock,
      });

      const staleSub = makeStripeSubscription({
        id: "sub_old_canceled_111",
        status: "canceled",
      });

      await syncStripeSubscriptionRecord(staleSub);

      expect(selectMock).toHaveBeenCalledWith("stripe_subscription_id, status");
      expect(eqMock).toHaveBeenCalledWith("business_id", "biz-1");
      expect(upsertMock).not.toHaveBeenCalled();
    }
  );

  it("never grants pro when price ID does not match configured server price IDs", async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({
      upsert: upsertMock,
    });

    const sub = makeStripeSubscription({
      status: "active",
      items: {
        object: "list",
        data: [
          {
            id: "si_other",
            object: "subscription_item",
            current_period_start: 1793491200,
            current_period_end: 1796083200,
            price: {
              id: "price_unrecognized",
            } as Stripe.Price,
          } as unknown as Stripe.SubscriptionItem,
        ],
        has_more: false,
        url: "/v1/subscription_items",
      },
    });

    await syncStripeSubscriptionRecord(sub);

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        plan_tier: "free",
        billing_interval: null,
        stripe_price_id: "price_unrecognized",
      }),
      { onConflict: "business_id" }
    );
  });

  it("uses fallbackBusinessId when metadata.business_id is missing", async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({
      upsert: upsertMock,
    });

    const sub = makeStripeSubscription({
      metadata: {},
    });

    await syncStripeSubscriptionRecord(sub, "biz-fallback");

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-fallback",
      }),
      { onConflict: "business_id" }
    );
  });

  it("resolves business_id via existing stripe_customer_id when metadata and fallback are absent", async () => {
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: { business_id: "biz-from-db" },
      error: null,
    });
    const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    const upsertMock = vi.fn().mockResolvedValue({ error: null });

    mockAdminFrom.mockReturnValue({
      select: selectMock,
      upsert: upsertMock,
    });

    const sub = makeStripeSubscription({
      metadata: {},
      customer: { id: "cus_existing_999" } as Stripe.Customer,
    });

    await syncStripeSubscriptionRecord(sub);

    expect(selectMock).toHaveBeenCalledWith("business_id");
    expect(eqMock).toHaveBeenCalledWith("stripe_customer_id", "cus_existing_999");
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        business_id: "biz-from-db",
        stripe_customer_id: "cus_existing_999",
      }),
      { onConflict: "business_id" }
    );
  });

  it("throws when neither metadata.business_id, fallbackBusinessId, nor stripe_customer_id resolves a business", async () => {
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: null,
      error: null,
    });
    const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));

    mockAdminFrom.mockReturnValue({
      select: selectMock,
    });

    const sub = makeStripeSubscription({
      metadata: {},
    });

    await expect(syncStripeSubscriptionRecord(sub)).rejects.toThrow(
      /Unable to resolve business_id/
    );
  });
});

describe("getBusinessBillingContext", () => {
  beforeEach(() => {
    mockServerFrom.mockReset();
  });

  it("returns subscription, effectiveTier, past_due warning flag, and current IST usage counts", async () => {
    const subscriptionRow: SubscriptionRow = {
      id: "sub-row-1",
      business_id: "biz-1",
      stripe_customer_id: "cus_1",
      stripe_subscription_id: "sub_1",
      stripe_price_id: "price_pro_monthly_test",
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

  it("propagates subscription lookup and upsert errors cleanly", async () => {
    mockServerFrom.mockImplementation((table: string) => {
      if (table === "subscriptions") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { message: "subscriptions timeout" },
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
                  lt: vi.fn().mockResolvedValue({ count: 0, error: null }),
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
              is: vi.fn().mockResolvedValue({ count: 0, error: null }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    await expect(getBusinessBillingContext("biz-err")).rejects.toThrow(
      /Failed to load business subscription/,
    );

    setStripeEnv();
    mockAdminFrom.mockReturnValue({
      upsert: vi.fn().mockResolvedValue({ error: { message: "upsert failed" } }),
    });
    await expect(
      syncStripeSubscriptionRecord(makeStripeSubscription()),
    ).rejects.toThrow(/Failed to sync subscription record/);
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
