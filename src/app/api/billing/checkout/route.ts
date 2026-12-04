import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { PRO_ENTITLED_STATUSES } from "@/lib/billing/entitlements";
import { getRazorpayEnv } from "@/lib/env.server";
import { getPlanIdForInterval, getRazorpayClient } from "@/lib/razorpay/client";
import type { RazorpaySubscriptionEntity } from "@/lib/razorpay/types";
import {
  getSafeErrorMessage,
  parseBillingJsonBody,
  requireOwnedBillingBusiness,
} from "@/lib/razorpay/workspace";
import { createAdminClient } from "@/lib/supabase/admin";

const checkoutRequestSchema = z.object({
  interval: z.enum(["month", "year"]),
});

/**
 * Creates a Razorpay Subscription for the authenticated workspace and records an incomplete tracking row.
 * Enforces server-side Plan ID mapping and prevents duplicate entitled subscriptions.
 */
export async function POST(request: NextRequest) {
  const workspace = await requireOwnedBillingBusiness();
  if (!workspace.ok) {
    return workspace.response;
  }

  const parsed = await parseBillingJsonBody(
    request,
    checkoutRequestSchema,
    "Invalid billing interval. Expected 'month' or 'year'."
  );
  if (!parsed.ok) {
    return parsed.response;
  }

  const { supabase, user, business } = workspace;
  const { interval } = parsed.data;

  const { data: existingSubscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("razorpay_subscription_id, status")
    .eq("business_id", business.id)
    .maybeSingle();

  if (subscriptionError) {
    return NextResponse.json(
      { error: "Unable to verify existing subscription" },
      { status: 500 }
    );
  }

  if (
    existingSubscription?.razorpay_subscription_id &&
    PRO_ENTITLED_STATUSES.has(existingSubscription.status)
  ) {
    return NextResponse.json(
      {
        error:
          "Your workspace already has an active subscription. Manage or switch billing intervals in billing settings.",
        manageRecommended: true,
      },
      { status: 409 }
    );
  }

  const email = business.email?.trim() || user.email?.trim() || "";
  const phone = business.phone?.trim() || "";

  let subscription: RazorpaySubscriptionEntity;
  let planId: string;

  try {
    const razorpay = getRazorpayClient();
    planId = getPlanIdForInterval(interval);
    const notifyInfo = {
      ...(email ? { notify_email: email } : {}),
      ...(phone ? { notify_phone: phone } : {}),
    };

    subscription = (await razorpay.subscriptions.create({
      plan_id: planId,
      total_count: interval === "year" ? 10 : 120,
      quantity: 1,
      customer_notify: 1,
      ...(Object.keys(notifyInfo).length > 0 ? { notify_info: notifyInfo } : {}),
      notes: {
        business_id: business.id,
        owner_id: user.id,
        interval,
      },
    })) as unknown as RazorpaySubscriptionEntity;
  } catch (error) {
    console.error("Failed to create Razorpay checkout subscription", {
      businessId: business.id,
      interval,
      message: getSafeErrorMessage(error, "Unknown Razorpay error"),
    });
    return NextResponse.json(
      { error: "Unable to start checkout session" },
      { status: 500 }
    );
  }

  const admin = createAdminClient();
  const { error: upsertError } = await admin.from("subscriptions").upsert(
    {
      business_id: business.id,
      razorpay_subscription_id: subscription.id,
      razorpay_plan_id: planId,
      short_url: subscription.short_url ?? null,
      plan_tier: "free",
      billing_interval: interval,
      status: "incomplete",
      cancel_at_period_end: false,
      current_period_start: null,
      current_period_end: null,
    },
    { onConflict: "business_id" }
  );

  if (upsertError) {
    console.error("Failed to persist incomplete Razorpay subscription row", {
      businessId: business.id,
      subscriptionId: subscription.id,
      code: upsertError.code,
      message: upsertError.message,
    });
    return NextResponse.json(
      { error: "Unable to initialize subscription checkout" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      keyId: getRazorpayEnv().RAZORPAY_KEY_ID,
      subscriptionId: subscription.id,
      shortUrl: subscription.short_url ?? null,
      businessName: business.business_name,
      interval,
      prefill: {
        name: business.owner_name?.trim() || business.business_name,
        email,
        contact: phone,
      },
    },
    { status: 200 }
  );
}
