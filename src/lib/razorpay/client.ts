import crypto from "node:crypto";
import Razorpay from "razorpay";
import { getRazorpayEnv } from "@/lib/env.server";
import type { BillingInterval } from "@/types/database";

let cachedClient: { key: string; client: Razorpay } | null = null;

/**
 * Returns a configured server-only Razorpay SDK singleton keyed by RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.
 */
export function getRazorpayClient(): Razorpay {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = getRazorpayEnv();
  const cacheKey = `${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`;

  if (cachedClient && cachedClient.key === cacheKey) {
    return cachedClient.client;
  }

  const client = new Razorpay({
    key_id: RAZORPAY_KEY_ID,
    key_secret: RAZORPAY_KEY_SECRET,
  });
  cachedClient = { key: cacheKey, client };

  return client;
}

/**
 * Maps a HisaabPro billing interval to the configured server-side Razorpay Plan ID.
 */
export function getPlanIdForInterval(interval: BillingInterval): string {
  const { RAZORPAY_PLAN_PRO_MONTHLY, RAZORPAY_PLAN_PRO_YEARLY } =
    getRazorpayEnv();

  return interval === "month"
    ? RAZORPAY_PLAN_PRO_MONTHLY
    : RAZORPAY_PLAN_PRO_YEARLY;
}

/**
 * Resolves a Razorpay Plan ID to a HisaabPro billing interval, or null if unrecognized.
 */
export function resolveIntervalFromPlanId(
  planId: string
): BillingInterval | null {
  const { RAZORPAY_PLAN_PRO_MONTHLY, RAZORPAY_PLAN_PRO_YEARLY } =
    getRazorpayEnv();

  if (planId === RAZORPAY_PLAN_PRO_MONTHLY) {
    return "month";
  }

  if (planId === RAZORPAY_PLAN_PRO_YEARLY) {
    return "year";
  }

  return null;
}

/**
 * Compares an expected lowercase hex digest with an untrusted hex string in constant time without throwing.
 */
function timingSafeEqualHex(expectedHex: string, providedHex: string): boolean {
  if (
    !providedHex ||
    providedHex.length % 2 !== 0 ||
    !/^[0-9a-f]+$/i.test(providedHex)
  ) {
    return false;
  }

  const expectedBuffer = Buffer.from(expectedHex, "hex");
  const providedBuffer = Buffer.from(providedHex, "hex");

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

/**
 * Verifies a Razorpay Checkout subscription callback signature (`payment_id|subscription_id`) using HMAC-SHA256.
 */
export function verifyCheckoutSignature(params: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
}): boolean {
  if (!params.paymentId || !params.subscriptionId || !params.signature) {
    return false;
  }

  const { RAZORPAY_KEY_SECRET } = getRazorpayEnv();
  const expectedSignature = crypto
    .createHmac("sha256", RAZORPAY_KEY_SECRET)
    .update(`${params.paymentId}|${params.subscriptionId}`)
    .digest("hex");

  return timingSafeEqualHex(expectedSignature, params.signature);
}

/**
 * Verifies an incoming Razorpay webhook `x-razorpay-signature` header against the raw UTF-8 request body.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signature: string
): boolean {
  if (!signature) {
    return false;
  }

  const { RAZORPAY_WEBHOOK_SECRET } = getRazorpayEnv();
  const expectedSignature = crypto
    .createHmac("sha256", RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody, "utf8")
    .digest("hex");

  return timingSafeEqualHex(expectedSignature, signature);
}
