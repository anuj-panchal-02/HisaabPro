import type { BillingInterval } from "@/types/database";

export type StripeCheckoutClientResult =
  | { ok: true; url: string }
  | { ok: false; portalRecommended: boolean; error: string };

export type StripePortalClientResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

async function readJsonSafely(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Initiates a Stripe Checkout Session for upgrading the workspace to Pro.
 */
export async function requestStripeCheckout(
  interval: BillingInterval,
): Promise<StripeCheckoutClientResult> {
  try {
    const response = await fetch("/api/stripe/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ interval }),
    });
    const payload = await readJsonSafely(response);

    if (!response.ok || typeof payload?.url !== "string") {
      const errorMessage =
        typeof payload?.error === "string"
          ? payload.error
          : "Unable to start checkout session.";
      return {
        ok: false,
        portalRecommended:
          response.status === 409 && Boolean(payload?.portalRecommended),
        error: errorMessage,
      };
    }

    return { ok: true, url: payload.url };
  } catch {
    return {
      ok: false,
      portalRecommended: false,
      error: "Network error while starting checkout. Please try again.",
    };
  }
}

/**
 * Opens a Stripe Customer Portal session for managing an existing billing profile.
 */
export async function requestStripePortal(): Promise<StripePortalClientResult> {
  try {
    const response = await fetch("/api/stripe/portal", {
      method: "POST",
    });
    const payload = await readJsonSafely(response);

    if (!response.ok || typeof payload?.url !== "string") {
      const errorMessage =
        typeof payload?.error === "string"
          ? payload.error
          : "Unable to open Stripe billing portal.";
      return {
        ok: false,
        error: errorMessage,
      };
    }

    return { ok: true, url: payload.url };
  } catch {
    return {
      ok: false,
      error: "Network error while opening Stripe billing portal. Please try again.",
    };
  }
}
