import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { PRO_ENTITLED_STATUSES } from "@/lib/billing/entitlements";
import { getRazorpayEnv } from "@/lib/env.server";
import { getPlanIdForInterval, getRazorpayClient } from "@/lib/razorpay/client";
import { syncRazorpaySubscriptionRecord } from "@/lib/razorpay/sync";
import type { RazorpaySubscriptionEntity } from "@/lib/razorpay/types";
import {
  getSafeErrorMessage,
  parseBillingJsonBody,
  requireOwnedBillingBusiness,
} from "@/lib/razorpay/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import type { BillingInterval, SubscriptionRow } from "@/types/database";

const manageRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }),
  z.object({
    action: z.literal("switch_interval"),
    targetInterval: z.enum(["month", "year"]),
  }),
  z.object({ action: z.literal("retry_payment") }),
]);

type ManagedSubscriptionSnapshot = Pick<
  SubscriptionRow,
  "razorpay_subscription_id" | "status" | "billing_interval" | "short_url"
> & {
  razorpay_subscription_id: string;
};

async function handleCancelAction(
  businessId: string,
  subscription: ManagedSubscriptionSnapshot
) {
  if (!PRO_ENTITLED_STATUSES.has(subscription.status)) {
    return NextResponse.json(
      { error: "Subscription is not in an active state that can be cancelled." },
      { status: 400 }
    );
  }

  try {
    const razorpay = getRazorpayClient();
    const cancelled = (await razorpay.subscriptions.cancel(
      subscription.razorpay_subscription_id,
      true
    )) as unknown as RazorpaySubscriptionEntity;

    await syncRazorpaySubscriptionRecord(cancelled, {
      fallbackBusinessId: businessId,
      forceCancelAtPeriodEnd: true,
    });

    return NextResponse.json(
      {
        ok: true,
        action: "cancel",
        message:
          "Subscription will cancel at the end of the current billing period.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to cancel Razorpay subscription", {
      businessId,
      subscriptionId: subscription.razorpay_subscription_id,
      message: getSafeErrorMessage(error, "Unknown Razorpay error"),
    });
    return NextResponse.json(
      { error: "Unable to cancel subscription" },
      { status: 500 }
    );
  }
}

async function handleSwitchIntervalAction(
  businessId: string,
  subscription: ManagedSubscriptionSnapshot,
  targetInterval: BillingInterval
) {
  if (subscription.status !== "active" && subscription.status !== "trialing") {
    return NextResponse.json(
      {
        error:
          subscription.status === "past_due"
            ? "Please complete your overdue payment before switching billing intervals."
            : "Only active subscriptions can switch billing intervals.",
      },
      { status: 400 }
    );
  }

  if (subscription.billing_interval === targetInterval) {
    return NextResponse.json(
      { error: "Workspace is already on that billing interval." },
      { status: 400 }
    );
  }

  let updated: RazorpaySubscriptionEntity;
  try {
    const razorpay = getRazorpayClient();
    const targetPlanId = getPlanIdForInterval(targetInterval);
    updated = (await razorpay.subscriptions.update(
      subscription.razorpay_subscription_id,
      {
        plan_id: targetPlanId,
        schedule_change_at: "cycle_end",
      }
    )) as unknown as RazorpaySubscriptionEntity;
  } catch (error) {
    console.error("Failed to schedule Razorpay plan interval switch", {
      businessId,
      subscriptionId: subscription.razorpay_subscription_id,
      targetInterval,
      message: getSafeErrorMessage(error, "Unknown Razorpay error"),
    });
    return NextResponse.json(
      {
        error:
          "Unable to switch billing plan on your current mandate. Please cancel at cycle end and re-subscribe to the new plan.",
      },
      { status: 400 }
    );
  }

  try {
    await syncRazorpaySubscriptionRecord(updated, {
      fallbackBusinessId: businessId,
    });
  } catch (error) {
    console.error("Failed to sync subscription after interval switch", {
      businessId,
      subscriptionId: updated.id,
      message: getSafeErrorMessage(error, "Unknown sync error"),
    });
    return NextResponse.json(
      { error: "Unable to save scheduled billing interval change" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      action: "switch_interval",
      message: "Billing interval change scheduled for the next renewal cycle.",
    },
    { status: 200 }
  );
}

async function handleRetryPaymentAction(
  businessId: string,
  subscription: ManagedSubscriptionSnapshot
) {
  try {
    const razorpay = getRazorpayClient();
    const fetched = (await razorpay.subscriptions.fetch(
      subscription.razorpay_subscription_id
    )) as unknown as RazorpaySubscriptionEntity;

    const latestShortUrl =
      fetched.short_url?.trim() || subscription.short_url?.trim() || null;
    const admin = createAdminClient();
    const { error: updateError } = await admin
      .from("subscriptions")
      .update({ short_url: latestShortUrl })
      .eq("business_id", businessId);

    if (updateError) {
      console.error("Failed to persist latest Razorpay retry short_url", {
        businessId,
        subscriptionId: fetched.id,
        code: updateError.code,
        message: updateError.message,
      });
      return NextResponse.json(
        { error: "Unable to refresh payment link" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        action: "retry_payment",
        keyId: getRazorpayEnv().RAZORPAY_KEY_ID,
        subscriptionId: fetched.id,
        shortUrl: latestShortUrl,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to prepare Razorpay payment retry", {
      businessId,
      subscriptionId: subscription.razorpay_subscription_id,
      message: getSafeErrorMessage(error, "Unknown Razorpay error"),
    });
    return NextResponse.json(
      { error: "Unable to retrieve subscription payment link" },
      { status: 500 }
    );
  }
}

/**
 * Handles in-app Razorpay subscription management actions (`cancel`, `switch_interval`, `retry_payment`)
 * for the authenticated workspace.
 */
export async function POST(request: NextRequest) {
  const workspace = await requireOwnedBillingBusiness();
  if (!workspace.ok) {
    return workspace.response;
  }

  const parsed = await parseBillingJsonBody(
    request,
    manageRequestSchema,
    "Invalid subscription management action"
  );
  if (!parsed.ok) {
    return parsed.response;
  }

  const { supabase, business } = workspace;
  const { data: subscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("razorpay_subscription_id, status, billing_interval, short_url")
    .eq("business_id", business.id)
    .maybeSingle();

  if (subscriptionError) {
    return NextResponse.json(
      { error: "Unable to load billing profile" },
      { status: 500 }
    );
  }

  if (!subscription?.razorpay_subscription_id) {
    return NextResponse.json(
      { error: "No active Razorpay subscription found for this workspace." },
      { status: 400 }
    );
  }

  const managedSubscription: ManagedSubscriptionSnapshot = {
    ...subscription,
    razorpay_subscription_id: subscription.razorpay_subscription_id,
  };

  switch (parsed.data.action) {
    case "cancel":
      return handleCancelAction(business.id, managedSubscription);
    case "switch_interval":
      return handleSwitchIntervalAction(
        business.id,
        managedSubscription,
        parsed.data.targetInterval
      );
    case "retry_payment":
      return handleRetryPaymentAction(business.id, managedSubscription);
  }
}
