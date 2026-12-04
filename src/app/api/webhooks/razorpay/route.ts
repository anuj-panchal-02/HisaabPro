import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay/client";
import { syncRazorpaySubscriptionRecord } from "@/lib/razorpay/sync";
import type { RazorpayWebhookPayload } from "@/lib/razorpay/types";
import { getSafeErrorMessage } from "@/lib/razorpay/workspace";
import { createAdminClient } from "@/lib/supabase/admin";

const HANDLED_SUBSCRIPTION_EVENTS = new Set([
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.pending",
  "subscription.halted",
  "subscription.cancelled",
  "subscription.completed",
  "subscription.paused",
  "subscription.resumed",
  "subscription.updated",
]);

function isValidWebhookPayload(value: unknown): value is RazorpayWebhookPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as { event?: unknown };
  return (
    typeof candidate.event === "string" && candidate.event.trim().length > 0
  );
}

function buildFallbackEventId(
  payload: RazorpayWebhookPayload,
  rawBody: string
): string {
  const eventName = payload.event.trim();
  const entityId = payload.payload?.subscription?.entity?.id?.trim();
  const hasCreatedAt =
    typeof payload.created_at === "number" &&
    Number.isFinite(payload.created_at);

  if (!entityId) {
    const bodyHash = crypto
      .createHash("sha256")
      .update(rawBody, "utf8")
      .digest("hex");
    return `${eventName}:sha256:${bodyHash}`;
  }

  return `${eventName}:${entityId}:${hasCreatedAt ? payload.created_at : "0"}`;
}

async function rollbackWebhookReceipt(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string
): Promise<void> {
  try {
    const { error: cleanupError } = await admin
      .from("billing_webhook_events")
      .delete()
      .eq("event_id", eventId);

    if (cleanupError) {
      console.error("Failed to roll back Razorpay webhook receipt", {
        eventId,
        code: cleanupError.code,
        message: cleanupError.message,
      });
    }
  } catch (cleanupError) {
    console.error("Failed to roll back Razorpay webhook receipt", {
      eventId,
      message: getSafeErrorMessage(cleanupError, "Unknown cleanup error"),
    });
  }
}

/**
 * Verifies Razorpay webhook HMAC-SHA256 signatures, enforces idempotency via
 * `billing_webhook_events`, and synchronizes subscription state via `service_role`.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature")?.trim();

  if (!signature) {
    console.warn(
      "Rejected Razorpay webhook request missing x-razorpay-signature header"
    );
    return NextResponse.json(
      { error: "Missing x-razorpay-signature header" },
      { status: 400 }
    );
  }

  let isSignatureValid = false;
  try {
    isSignatureValid = verifyWebhookSignature(rawBody, signature);
  } catch (error) {
    console.error("Razorpay webhook configuration error", {
      message: getSafeErrorMessage(
        error,
        "Missing Razorpay webhook configuration"
      ),
    });
    return NextResponse.json(
      { error: "Razorpay webhook handler is not configured" },
      { status: 500 }
    );
  }

  if (!isSignatureValid) {
    console.warn("Rejected Razorpay webhook with invalid signature");
    return NextResponse.json(
      { error: "Invalid webhook signature" },
      { status: 400 }
    );
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid webhook payload" },
      { status: 400 }
    );
  }

  if (!isValidWebhookPayload(parsedPayload)) {
    return NextResponse.json(
      { error: "Invalid webhook payload" },
      { status: 400 }
    );
  }

  const eventId =
    request.headers.get("x-razorpay-event-id")?.trim() ||
    buildFallbackEventId(parsedPayload, rawBody);
  const eventType = parsedPayload.event.trim();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Razorpay webhook Supabase admin configuration error", {
      eventId,
      eventType,
      message: getSafeErrorMessage(
        error,
        "Missing Supabase admin configuration"
      ),
    });
    return NextResponse.json(
      { error: "Webhook server configuration error." },
      { status: 500 }
    );
  }

  const { error: insertError } = await admin
    .from("billing_webhook_events")
    .insert({
      event_id: eventId,
      event_type: eventType,
    });

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json(
        { received: true, duplicate: true },
        { status: 200 }
      );
    }

    console.error("Failed to record Razorpay webhook receipt", {
      eventId,
      eventType,
      code: insertError.code,
      message: insertError.message,
    });
    return NextResponse.json(
      { error: "Unable to record webhook event" },
      { status: 500 }
    );
  }

  try {
    const subEntity = parsedPayload.payload?.subscription?.entity;
    const subEntityId = subEntity?.id?.trim();
    if (HANDLED_SUBSCRIPTION_EVENTS.has(eventType) && subEntity && subEntityId) {
      await syncRazorpaySubscriptionRecord(subEntity);
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("Failed to process Razorpay webhook event", {
      eventId,
      eventType,
      message: getSafeErrorMessage(error, "Unknown processing error"),
    });

    await rollbackWebhookReceipt(admin, eventId);

    return NextResponse.json(
      { error: "Failed to process webhook event" },
      { status: 500 }
    );
  }
}
