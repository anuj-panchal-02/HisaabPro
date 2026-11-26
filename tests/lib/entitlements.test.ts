import { describe, expect, it } from "vitest";
import {
  canCreateOrRestoreCustomer,
  canExportCsv,
  canFinalizeInvoice,
  getCurrentIstMonthBounds,
  isBillingWarningStatus,
  resolveEffectivePlanTier,
  shouldShowBranding,
} from "@/lib/billing/entitlements";
import { FREE_LIMITS, PLANS } from "@/lib/billing/plans";

describe("billing plans constants", () => {
  it("defines expected free tier limits and plan metadata", () => {
    expect(FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH).toBe(10);
    expect(FREE_LIMITS.MAX_ACTIVE_CUSTOMERS).toBe(20);
    expect(PLANS.free.tier).toBe("free");
    expect(PLANS.pro.tier).toBe("pro");
    expect(PLANS.pro.monthlyPriceInr).toBe(499);
    expect(PLANS.pro.yearlyPriceInr).toBe(4990);
  });
});

describe("resolveEffectivePlanTier", () => {
  it("returns free when subscription is null", () => {
    expect(resolveEffectivePlanTier(null)).toBe("free");
  });

  it("returns free when plan_tier is free even if status is active", () => {
    expect(resolveEffectivePlanTier({ plan_tier: "free", status: "active" })).toBe(
      "free"
    );
  });

  it("returns pro for active, trialing, and past_due pro subscriptions", () => {
    expect(resolveEffectivePlanTier({ plan_tier: "pro", status: "active" })).toBe(
      "pro"
    );
    expect(resolveEffectivePlanTier({ plan_tier: "pro", status: "trialing" })).toBe(
      "pro"
    );
    expect(resolveEffectivePlanTier({ plan_tier: "pro", status: "past_due" })).toBe(
      "pro"
    );
  });

  it("returns free for canceled, unpaid, incomplete, and incomplete_expired pro subscriptions", () => {
    expect(resolveEffectivePlanTier({ plan_tier: "pro", status: "canceled" })).toBe(
      "free"
    );
    expect(resolveEffectivePlanTier({ plan_tier: "pro", status: "unpaid" })).toBe(
      "free"
    );
    expect(
      resolveEffectivePlanTier({ plan_tier: "pro", status: "incomplete" })
    ).toBe("free");
    expect(
      resolveEffectivePlanTier({
        plan_tier: "pro",
        status: "incomplete_expired",
      })
    ).toBe("free");
  });
});

describe("isBillingWarningStatus", () => {
  it("returns true only for past_due", () => {
    expect(isBillingWarningStatus("past_due")).toBe(true);
    expect(isBillingWarningStatus("active")).toBe(false);
    expect(isBillingWarningStatus("trialing")).toBe(false);
    expect(isBillingWarningStatus("canceled")).toBe(false);
    expect(isBillingWarningStatus("unpaid")).toBe(false);
    expect(isBillingWarningStatus("incomplete")).toBe(false);
    expect(isBillingWarningStatus("incomplete_expired")).toBe(false);
    expect(isBillingWarningStatus(null)).toBe(false);
    expect(isBillingWarningStatus(undefined)).toBe(false);
  });
});

describe("plan entitlements", () => {
  it("enforces monthly finalized invoice limits on free tier only", () => {
    expect(canFinalizeInvoice("free", 0)).toBe(true);
    expect(canFinalizeInvoice("free", 9)).toBe(true);
    expect(canFinalizeInvoice("free", 10)).toBe(false);
    expect(canFinalizeInvoice("free", 15)).toBe(false);
    expect(canFinalizeInvoice("pro", 500)).toBe(true);
  });

  it("enforces active customer limits on free tier only", () => {
    expect(canCreateOrRestoreCustomer("free", 0)).toBe(true);
    expect(canCreateOrRestoreCustomer("free", 19)).toBe(true);
    expect(canCreateOrRestoreCustomer("free", 20)).toBe(false);
    expect(canCreateOrRestoreCustomer("free", 25)).toBe(false);
    expect(canCreateOrRestoreCustomer("pro", 500)).toBe(true);
  });

  it("gates CSV export and public invoice branding by tier", () => {
    expect(canExportCsv("free")).toBe(false);
    expect(canExportCsv("pro")).toBe(true);
    expect(shouldShowBranding("free")).toBe(true);
    expect(shouldShowBranding("pro")).toBe(false);
  });
});

describe("getCurrentIstMonthBounds", () => {
  it("resolves December IST bounds just after midnight IST on Dec 1 (Nov 30 19:00 UTC)", () => {
    const bounds = getCurrentIstMonthBounds(new Date("2026-11-30T19:00:00.000Z"));
    expect(bounds).toEqual({
      startIso: "2026-11-30T18:30:00.000Z",
      endExclusiveIso: "2026-12-31T18:30:00.000Z",
    });
  });

  it("resolves November IST bounds just before midnight IST on Nov 30 (Nov 30 18:00 UTC)", () => {
    const bounds = getCurrentIstMonthBounds(new Date("2026-11-30T18:00:00.000Z"));
    expect(bounds).toEqual({
      startIso: "2026-10-31T18:30:00.000Z",
      endExclusiveIso: "2026-11-30T18:30:00.000Z",
    });
  });

  it("handles year rollover in IST cleanly", () => {
    const bounds = getCurrentIstMonthBounds(new Date("2026-12-31T19:00:00.000Z"));
    expect(bounds).toEqual({
      startIso: "2026-12-31T18:30:00.000Z",
      endExclusiveIso: "2027-01-31T18:30:00.000Z",
    });
  });
});
