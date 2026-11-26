import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripeEnv } from "@/lib/env.server";
import { getStripeClient } from "@/lib/stripe/client";
import { syncStripeSubscriptionRecord } from "@/lib/stripe/sync";
import { createAdminClient } from "@/lib/supabase/admin";

function extractStripeId(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) {
    return null;
  }

  return typeof value === "string" ? value : value.id;
}

function extractInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const parentSubscriptionId = extractStripeId(
    invoice.parent?.subscription_details?.subscription,
  );
  if (parentSubscriptionId) {
    return parentSubscriptionId;
  }

  const legacyInvoice = invoice as Stripe.Invoice & {
    subscription?: string | Stripe.Subscription | null;
  };
  return extractStripeId(legacyInvoice.subscription);
}

async function processStripeWebhookEvent(
  stripe: Stripe,
  event: Stripe.Event,
): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const subscriptionId = extractStripeId(session.subscription);
      if (!subscriptionId) {
        return;
      }

      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const fallbackBusinessId =
        session.client_reference_id ?? session.metadata?.business_id ?? undefined;
      await syncStripeSubscriptionRecord(subscription, fallbackBusinessId);
      return;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      await syncStripeSubscriptionRecord(subscription);
      return;
    }

    case "invoice.paid":
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionId = extractInvoiceSubscriptionId(invoice);
      if (!subscriptionId) {
        return;
      }

      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const fallbackBusinessId =
        invoice.parent?.subscription_details?.metadata?.business_id ?? undefined;
      await syncStripeSubscriptionRecord(subscription, fallbackBusinessId);
      return;
    }

    default:
      return;
  }
}

/**
 * Verifies Stripe webhook signatures, enforces idempotent event processing via
 * `stripe_webhook_events`, and syncs subscription entitlements via `service_role`.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    console.warn("Rejected Stripe webhook request missing stripe-signature header");
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 },
    );
  }

  let stripe: Stripe;
  let webhookSecret: string;
  try {
    stripe = getStripeClient();
    webhookSecret = getStripeEnv().STRIPE_WEBHOOK_SECRET;
  } catch (error) {
    console.error("Stripe webhook configuration error", {
      message:
        error instanceof Error ? error.message : "Missing Stripe configuration",
    });
    return NextResponse.json(
      { error: "Stripe webhook handler is not configured" },
      { status: 500 },
    );
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (error) {
    console.warn("Rejected Stripe webhook with invalid signature", {
      message:
        error instanceof Error ? error.message : "Invalid webhook signature",
    });
    return NextResponse.json(
      { error: "Invalid webhook signature" },
      { status: 400 },
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Stripe webhook Supabase admin configuration error", {
      eventId: event.id,
      eventType: event.type,
      message:
        error instanceof Error
          ? error.message
          : "Missing Supabase admin configuration",
    });
    return NextResponse.json(
      { error: "Webhook server configuration error." },
      { status: 500 },
    );
  }

  const { error: insertError } = await admin.from("stripe_webhook_events").insert({
    event_id: event.id,
    event_type: event.type,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json(
        { received: true, duplicate: true },
        { status: 200 },
      );
    }

    console.error("Failed to record Stripe webhook receipt", {
      eventId: event.id,
      eventType: event.type,
      code: insertError.code,
    });
    return NextResponse.json(
      { error: "Unable to record webhook event" },
      { status: 500 },
    );
  }

  try {
    await processStripeWebhookEvent(stripe, event);
    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("Failed to process Stripe webhook event", {
      eventId: event.id,
      eventType: event.type,
      message: error instanceof Error ? error.message : "Unknown processing error",
    });

    try {
      const { error: cleanupError } = await admin
        .from("stripe_webhook_events")
        .delete()
        .eq("event_id", event.id);

      if (cleanupError) {
        console.error("Failed to roll back Stripe webhook receipt", {
          eventId: event.id,
          code: cleanupError.code,
          message: cleanupError.message,
        });
      }
    } catch (cleanupError) {
      console.error("Failed to roll back Stripe webhook receipt", {
        eventId: event.id,
        message:
          cleanupError instanceof Error
            ? cleanupError.message
            : "Unknown cleanup error",
      });
    }

    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}
