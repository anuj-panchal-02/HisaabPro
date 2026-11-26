import Stripe from "stripe";
import { getStripeEnv } from "@/lib/env.server";
import type { BillingInterval } from "@/types/database";

let cachedClient: { key: string; client: Stripe } | null = null;

/**
 * Returns a configured server-only Stripe SDK client initialized from STRIPE_SECRET_KEY.
 */
export function getStripeClient(): Stripe {
  const { STRIPE_SECRET_KEY } = getStripeEnv();

  if (cachedClient && cachedClient.key === STRIPE_SECRET_KEY) {
    return cachedClient.client;
  }

  const client = new Stripe(STRIPE_SECRET_KEY, {
    typescript: true,
  });
  cachedClient = { key: STRIPE_SECRET_KEY, client };

  return client;
}

/**
 * Resolves a Stripe Price ID to a HisaabPro billing interval, or null if unrecognized.
 */
export function resolveIntervalFromPriceId(priceId: string): BillingInterval | null {
  const { STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_YEARLY } = getStripeEnv();

  if (priceId === STRIPE_PRICE_PRO_MONTHLY) {
    return "month";
  }

  if (priceId === STRIPE_PRICE_PRO_YEARLY) {
    return "year";
  }

  return null;
}

/**
 * Maps a HisaabPro billing interval to the configured server-side Stripe Price ID.
 */
export function getPriceIdForInterval(interval: BillingInterval): string {
  const { STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_YEARLY } = getStripeEnv();

  return interval === "month"
    ? STRIPE_PRICE_PRO_MONTHLY
    : STRIPE_PRICE_PRO_YEARLY;
}
