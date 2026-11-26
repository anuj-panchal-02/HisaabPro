import { NextResponse } from "next/server";
import { getPublicEnv } from "@/lib/env";
import { getStripeClient } from "@/lib/stripe/client";
import { createClient } from "@/lib/supabase/server";

/**
 * Creates a Stripe Customer Portal session for managing an existing workspace billing profile.
 */
export async function POST() {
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
    .select("id")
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

  const { data: subscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("business_id", business.id)
    .maybeSingle();

  if (subscriptionError) {
    return NextResponse.json(
      { error: "Unable to load billing profile" },
      { status: 500 },
    );
  }

  if (!subscription?.stripe_customer_id) {
    return NextResponse.json(
      { error: "No Stripe billing profile found. Upgrade to Pro first." },
      { status: 400 },
    );
  }

  try {
    const stripe = getStripeClient();
    const origin = new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).origin;

    const session = await stripe.billingPortal.sessions.create({
      customer: subscription.stripe_customer_id,
      return_url: `${origin}/settings?tab=billing`,
    });

    return NextResponse.json({ url: session.url }, { status: 200 });
  } catch (error) {
    console.error("Failed to create Stripe billing portal session", {
      businessId: business.id,
      message: error instanceof Error ? error.message : "Unknown Stripe error",
    });
    return NextResponse.json(
      { error: "Unable to open billing portal" },
      { status: 500 },
    );
  }
}
