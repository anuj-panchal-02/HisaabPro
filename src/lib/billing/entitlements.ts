import { FREE_LIMITS } from "@/lib/billing/plans";
import { getTodayIstDate } from "@/lib/billing/status";
import type {
  PlanTier,
  SubscriptionRow,
  SubscriptionStatus,
} from "@/types/database";

const IST_OFFSET_MS = 330 * 60 * 1000;

export const PRO_ENTITLED_STATUSES: ReadonlySet<SubscriptionStatus> = new Set([
  "active",
  "trialing",
  "past_due",
]);

/**
 * Resolves the effective workspace plan tier from a persisted subscription row.
 * Pro entitlements remain active during active, trialing, and past_due grace states.
 */
export function resolveEffectivePlanTier(
  subscription: Pick<SubscriptionRow, "plan_tier" | "status"> | null
): PlanTier {
  if (!subscription || subscription.plan_tier !== "pro") {
    return "free";
  }

  return PRO_ENTITLED_STATUSES.has(subscription.status) ? "pro" : "free";
}

/**
 * Returns true when the subscription is in a payment-warning state that should surface a billing banner.
 */
export function isBillingWarningStatus(
  status: SubscriptionStatus | null | undefined
): boolean {
  return status === "past_due";
}

/**
 * Checks whether a workspace on the given tier may finalize another invoice this IST month.
 */
export function canFinalizeInvoice(
  tier: PlanTier,
  finalizedThisMonthCount: number
): boolean {
  if (tier === "pro") {
    return true;
  }

  return finalizedThisMonthCount < FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH;
}

/**
 * Checks whether a workspace on the given tier may create a new customer or restore an archived one.
 */
export function canCreateOrRestoreCustomer(
  tier: PlanTier,
  activeCustomerCount: number
): boolean {
  if (tier === "pro") {
    return true;
  }

  return activeCustomerCount < FREE_LIMITS.MAX_ACTIVE_CUSTOMERS;
}

/**
 * Checks whether CSV exports are unlocked for the given tier.
 */
export function canExportCsv(tier: PlanTier): boolean {
  return tier === "pro";
}

/**
 * Returns true when HisaabPro watermark & branding should appear on PDFs and public share links.
 */
export function shouldShowBranding(tier: PlanTier): boolean {
  return tier !== "pro";
}

/**
 * Checks whether uploading and printing an authorised signature on invoices & PDFs is unlocked.
 */
export function canUseSignature(tier: PlanTier): boolean {
  return tier === "pro";
}

/**
 * Computes UTC ISO bounds [startIso, endExclusiveIso) for the current calendar month in Asia/Kolkata (IST).
 */
export function getCurrentIstMonthBounds(now: Date = new Date()): {
  startIso: string;
  endExclusiveIso: string;
} {
  const [yearStr, monthStr] = getTodayIstDate(now).split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const startUtcMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endExclusiveUtcMs =
    Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS;

  return {
    startIso: new Date(startUtcMs).toISOString(),
    endExclusiveIso: new Date(endExclusiveUtcMs).toISOString(),
  };
}
