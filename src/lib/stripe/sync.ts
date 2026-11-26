import type Stripe from "stripe";
import { PRO_ENTITLED_STATUSES } from "@/lib/billing/entitlements";
import { resolveIntervalFromPriceId } from "@/lib/stripe/client";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  BillingInterval,
  PlanTier,
  SubscriptionStatus,
} from "@/types/database";

const VALID_SUBSCRIPTION_STATUSES: ReadonlySet<string> = new Set<SubscriptionStatus>([
  "active",
  "trialing",
  "past_due",
  "canceled",
  "incomplete",
  "unpaid",
  "incomplete_expired",
]);

function normalizeSubscriptionStatus(
  status: Stripe.Subscription.Status
): SubscriptionStatus {
  if (VALID_SUBSCRIPTION_STATUSES.has(status)) {
    return status as SubscriptionStatus;
  }

  // Stripe's "paused" or any unrecognized future status must not satisfy Pro entitlement or fail DB CHECK.
  return "canceled";
}

function unixSecondsToIso(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return null;
  }

  return new Date(seconds * 1000).toISOString();
}

function extractStripeCustomerId(
  customer: Stripe.Subscription["customer"]
): string | null {
  if (!customer) {
    return null;
  }

  return typeof customer === "string" ? customer : customer.id;
}

/**
 * Synchronizes a verified Stripe Subscription payload into `public.subscriptions` via service_role.
 * Resolves `business_id` from `sub.metadata.business_id`, `fallbackBusinessId`, or an existing `stripe_customer_id` row.
 */
export async function syncStripeSubscriptionRecord(
  sub: Stripe.Subscription,
  fallbackBusinessId?: string
): Promise<void> {
  const admin = createAdminClient();
  const stripeCustomerId = extractStripeCustomerId(sub.customer);

  let businessId =
    sub.metadata?.business_id?.trim() ||
    fallbackBusinessId?.trim() ||
    undefined;

  if (!businessId && stripeCustomerId) {
    const { data: existing, error: lookupError } = await admin
      .from("subscriptions")
      .select("business_id")
      .eq("stripe_customer_id", stripeCustomerId)
      .maybeSingle();

    if (lookupError) {
      throw new Error(
        `Failed to resolve business_id for Stripe customer ${stripeCustomerId}: ${lookupError.message}`
      );
    }

    businessId = existing?.business_id;
  }

  if (!businessId) {
    throw new Error(
      `Unable to resolve business_id for Stripe subscription ${sub.id}`
    );
  }

  const firstItem = sub.items?.data?.[0];
  const priceId = firstItem?.price?.id ?? null;
  const billingInterval: BillingInterval | null = priceId
    ? resolveIntervalFromPriceId(priceId)
    : null;

  const status = normalizeSubscriptionStatus(sub.status);

  // Guard against out-of-order/stale non-entitled webhooks (e.g. an old canceled subscription)
  // overwriting a newer active/trialing/past_due subscription on the same workspace.
  if (!PRO_ENTITLED_STATUSES.has(status)) {
    const { data: existingRow, error: existingRowError } = await admin
      .from("subscriptions")
      .select("stripe_subscription_id, status")
      .eq("business_id", businessId)
      .maybeSingle();

    if (existingRowError) {
      throw new Error(
        `Failed to inspect existing subscription for business ${businessId}: ${existingRowError.message}`
      );
    }

    if (
      existingRow?.stripe_subscription_id &&
      existingRow.stripe_subscription_id !== sub.id &&
      PRO_ENTITLED_STATUSES.has(existingRow.status)
    ) {
      console.info(
        "Skipping stale non-entitled Stripe subscription sync to preserve active subscription",
        {
          businessId,
          incomingSubscriptionId: sub.id,
          incomingStatus: status,
          existingSubscriptionId: existingRow.stripe_subscription_id,
          existingStatus: existingRow.status,
        }
      );
      return;
    }
  }

  const planTier: PlanTier =
    billingInterval !== null && PRO_ENTITLED_STATUSES.has(status)
      ? "pro"
      : "free";

  const legacySub = sub as Stripe.Subscription & {
    current_period_start?: number | null;
    current_period_end?: number | null;
  };
  const currentPeriodStart = unixSecondsToIso(
    firstItem?.current_period_start ?? legacySub.current_period_start
  );
  const currentPeriodEnd = unixSecondsToIso(
    firstItem?.current_period_end ?? legacySub.current_period_end
  );

  const { error: upsertError } = await admin.from("subscriptions").upsert(
    {
      business_id: businessId,
      stripe_customer_id: stripeCustomerId,
      stripe_subscription_id: sub.id,
      stripe_price_id: priceId,
      plan_tier: planTier,
      billing_interval: billingInterval,
      status,
      cancel_at_period_end: Boolean(sub.cancel_at_period_end),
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
