import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getPublicEnv } from "@/lib/env";
import { getPriceIdForInterval, getStripeClient } from "@/lib/stripe/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { SubscriptionStatus } from "@/types/database";

const checkoutRequestSchema = z.object({
  interval: z.enum(["month", "year"]),
});

const PORTAL_RECOMMENDED_STATUSES: ReadonlySet<SubscriptionStatus> = new Set([
  "active",
  "trialing",
  "past_due",
]);

/**
 * Creates a Stripe Checkout Session to upgrade the authenticated workspace to Pro.
 * Enforces server-side Price ID mapping and prevents duplicate active subscriptions.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, business_name, email")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (businessError) {
    return NextResponse.json(
      { error: "Unable to load business workspace" },
      { status: 500 },
    );
  }

  if (!business) {
    return NextResponse.json(
      { error: "Business workspace not found" },
      { status: 404 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 },
    );
  }

  const parsed = checkoutRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid billing interval. Expected 'month' or 'year'." },
      { status: 400 },
    );
  }

  const { interval } = parsed.data;

  const { data: existingSubscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, plan_tier, status")
    .eq("business_id", business.id)
    .maybeSingle();

  if (subscriptionError) {
    return NextResponse.json(
      { error: "Unable to verify existing subscription" },
      { status: 500 },
    );
  }

  if (
    existingSubscription?.stripe_subscription_id &&
    PORTAL_RECOMMENDED_STATUSES.has(existingSubscription.status)
  ) {
    return NextResponse.json(
      {
        error:
          "Your workspace already has an active subscription. Manage or switch billing intervals in the billing portal.",
        portalRecommended: true,
      },
      { status: 409 },
    );
  }

  try {
    const stripe = getStripeClient();
    let stripeCustomerId = existingSubscription?.stripe_customer_id ?? null;

    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: business.email?.trim() || user.email?.trim() || undefined,
        name: business.business_name,
        metadata: {
          business_id: business.id,
          owner_id: user.id,
        },
      });
      stripeCustomerId = customer.id;

      const admin = createAdminClient();
      const { error: upsertError } = await admin.from("subscriptions").upsert(
        {
          business_id: business.id,
          stripe_customer_id: stripeCustomerId,
          plan_tier: existingSubscription?.plan_tier ?? "free",
          status: existingSubscription?.status ?? "active",
        },
        { onConflict: "business_id" },
      );

      if (upsertError) {
        console.error("Failed to persist billing customer profile", {
          businessId: business.id,
          stripeCustomerId,
          code: upsertError.code,
          message: upsertError.message,
        });
        return NextResponse.json(
          { error: "Unable to persist billing customer profile" },
          { status: 500 },
        );
      }
    }

    const priceId = getPriceIdForInterval(interval);
    const origin = new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).origin;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/settings?tab=billing&checkout=success`,
      cancel_url: `${origin}/pricing?checkout=cancelled`,
      client_reference_id: business.id,
      metadata: {
        business_id: business.id,
        tier: "pro",
        interval,
      },
      subscription_data: {
        metadata: {
          business_id: business.id,
        },
      },
      allow_promotion_codes: true,
    });

    if (!session.url) {
      return NextResponse.json(
        { error: "Unable to initialize Stripe Checkout session" },
        { status: 500 },
      );
    }

    return NextResponse.json({ url: session.url }, { status: 200 });
  } catch (error) {
    const rawMessage =
      error instanceof Error ? error.message : "Unknown Stripe error";
    console.error("Failed to create Stripe Checkout session", {
      businessId: business.id,
      message: rawMessage,
    });
    const isPaymentMethodError = rawMessage
      .toLowerCase()
      .includes("payment method");
    return NextResponse.json(
      {
        error: isPaymentMethodError
          ? "No active payment method enabled for INR subscriptions in Stripe. Enable Cards in Stripe Dashboard -> Settings -> Payment methods (or use a Stripe Sandbox)."
          : "Unable to start checkout session",
      },
      { status: 500 },
    );
  }
}
