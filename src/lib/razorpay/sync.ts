import { PRO_ENTITLED_STATUSES } from "@/lib/billing/entitlements";
import { resolveIntervalFromPlanId } from "@/lib/razorpay/client";
import type { RazorpaySubscriptionEntity } from "@/lib/razorpay/types";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  BillingInterval,
  PlanTier,
  SubscriptionStatus,
} from "@/types/database";

const RAZORPAY_STATUS_MAP: Record<string, SubscriptionStatus> = {
  active: "active",
  authenticated: "trialing",
  pending: "past_due",
  halted: "unpaid",
  created: "incomplete",
  cancelled: "canceled",
  completed: "canceled",
  expired: "canceled",
  paused: "canceled",
};

export interface SyncRazorpaySubscriptionOptions {
  fallbackBusinessId?: string;
  forceCancelAtPeriodEnd?: boolean;
  preserveCancelAtPeriodEnd?: boolean;
}

function normalizeRazorpayStatus(status: string): SubscriptionStatus {
  return RAZORPAY_STATUS_MAP[status] ?? "canceled";
}

function unixSecondsToIso(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return null;
  }

  return new Date(seconds * 1000).toISOString();
}

function extractNoteBusinessId(
  notes: RazorpaySubscriptionEntity["notes"]
): string | undefined {
  const raw = notes?.business_id;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }

  return undefined;
}

async function resolveBusinessId(
  admin: ReturnType<typeof createAdminClient>,
  sub: RazorpaySubscriptionEntity,
  fallbackBusinessId?: string
): Promise<string> {
  const fromNotes = extractNoteBusinessId(sub.notes);
  if (fromNotes) {
    return fromNotes;
  }

  const fromFallback = fallbackBusinessId?.trim();
  if (fromFallback) {
    return fromFallback;
  }

  const { data: bySub, error: bySubError } = await admin
    .from("subscriptions")
    .select("business_id")
    .eq("razorpay_subscription_id", sub.id)
    .maybeSingle();

  if (bySubError) {
    throw new Error(
      `Failed to resolve business_id for Razorpay subscription ${sub.id}: ${bySubError.message}`
    );
  }

  if (bySub?.business_id) {
    return bySub.business_id;
  }

  const customerId = sub.customer_id?.trim();
  if (customerId) {
    const { data: byCustomer, error: byCustomerError } = await admin
      .from("subscriptions")
      .select("business_id")
      .eq("razorpay_customer_id", customerId)
      .maybeSingle();

    if (byCustomerError) {
      throw new Error(
        `Failed to resolve business_id for Razorpay customer ${customerId}: ${byCustomerError.message}`
      );
    }

    if (byCustomer?.business_id) {
      return byCustomer.business_id;
    }
  }

  throw new Error(
    `Unable to resolve business_id for Razorpay subscription ${sub.id}`
  );
}

/**
 * Synchronizes a verified Razorpay Subscription entity into `public.subscriptions` via service_role.
 * Guards against stale non-entitled webhooks and preserves `cancel_at_period_end` across renewal events.
 */
export async function syncRazorpaySubscriptionRecord(
  sub: RazorpaySubscriptionEntity,
  options?: SyncRazorpaySubscriptionOptions
): Promise<void> {
  const admin = createAdminClient();
  const businessId = await resolveBusinessId(
    admin,
    sub,
    options?.fallbackBusinessId
  );

  const planId = sub.plan_id?.trim() || null;
  const billingInterval: BillingInterval | null = planId
    ? resolveIntervalFromPlanId(planId)
    : null;
  const status = normalizeRazorpayStatus(sub.status);

  const { data: existingRow, error: existingRowError } = await admin
    .from("subscriptions")
    .select("razorpay_subscription_id, status, cancel_at_period_end")
    .eq("business_id", businessId)
    .maybeSingle();

  if (existingRowError) {
    throw new Error(
      `Failed to inspect existing subscription for business ${businessId}: ${existingRowError.message}`
    );
  }

  if (
    !PRO_ENTITLED_STATUSES.has(status) &&
    existingRow?.razorpay_subscription_id &&
    existingRow.razorpay_subscription_id !== sub.id &&
    PRO_ENTITLED_STATUSES.has(existingRow.status)
  ) {
    console.info(
      "Skipping stale non-entitled Razorpay subscription sync to preserve active subscription",
      {
        businessId,
        incomingSubscriptionId: sub.id,
        incomingStatus: status,
        existingSubscriptionId: existingRow.razorpay_subscription_id,
        existingStatus: existingRow.status,
      }
    );
    return;
  }

  let cancelAtPeriodEnd = false;
  if (typeof options?.forceCancelAtPeriodEnd === "boolean") {
    cancelAtPeriodEnd = options.forceCancelAtPeriodEnd;
  } else if (
    options?.preserveCancelAtPeriodEnd !== false &&
    existingRow?.razorpay_subscription_id === sub.id &&
    existingRow.cancel_at_period_end === true &&
    PRO_ENTITLED_STATUSES.has(status)
  ) {
    cancelAtPeriodEnd = true;
  }

  const planTier: PlanTier =
    billingInterval !== null && PRO_ENTITLED_STATUSES.has(status)
      ? "pro"
      : "free";

  const currentPeriodStart = unixSecondsToIso(sub.current_start);
  const currentPeriodEnd = unixSecondsToIso(sub.current_end ?? sub.charge_at);

  const { error: upsertError } = await admin.from("subscriptions").upsert(
    {
      business_id: businessId,
      razorpay_customer_id: sub.customer_id?.trim() || null,
      razorpay_subscription_id: sub.id,
      razorpay_plan_id: planId,
      short_url: sub.short_url?.trim() || null,
      plan_tier: planTier,
      billing_interval: billingInterval,
      status,
      cancel_at_period_end: cancelAtPeriodEnd,
      current_period_start: currentPeriodStart,
      current_period_end: currentPeriodEnd,
    },
    { onConflict: "business_id" }
  );

  if (upsertError) {
    throw new Error(
      `Failed to sync subscription record for business ${businessId}: ${upsertError.message}`
    );
  }
}
