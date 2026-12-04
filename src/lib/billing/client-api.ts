import type { BillingInterval } from "@/types/database";

const RAZORPAY_CHECKOUT_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export type RazorpayCheckoutSessionData = {
  keyId: string;
  subscriptionId: string;
  shortUrl: string | null;
  businessName: string;
  interval: BillingInterval;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
};

export type RazorpayCheckoutCallbackResponse = {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
};

export type RazorpayManageAction =
  | { action: "cancel" }
  | { action: "switch_interval"; targetInterval: BillingInterval }
  | { action: "retry_payment" };

export type RazorpayCheckoutClientResult =
  | { ok: true; data: RazorpayCheckoutSessionData }
  | { ok: false; manageRecommended: boolean; error: string };

export type RazorpayVerifyClientResult =
  | { ok: true; subscriptionId: string }
  | { ok: false; error: string };

export type RazorpayManageClientResult =
  | {
      ok: true;
      action: RazorpayManageAction["action"];
      message?: string;
      shortUrl?: string | null;
      keyId?: string;
      subscriptionId?: string;
    }
  | { ok: false; error: string };

export type LaunchRazorpaySubscriptionCheckoutOptions = {
  session: RazorpayCheckoutSessionData;
  description: string;
  onSuccess: (resp: RazorpayCheckoutCallbackResponse) => Promise<void> | void;
  onDismiss: () => void;
  onScriptUnavailable: () => void;
};

type RazorpayCheckoutInstance = {
  open: () => void;
};

type RazorpayCheckoutOptions = {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
  theme: {
    color: string;
  };
  handler: (response: RazorpayCheckoutCallbackResponse) => void;
  modal: {
    ondismiss: () => void;
  };
};

type RazorpayConstructor = new (
  options: RazorpayCheckoutOptions,
) => RazorpayCheckoutInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

type PostBillingJsonResult =
  | { ok: true; status: number; payload: Record<string, unknown> | null }
  | {
      ok: false;
      status: number;
      payload: Record<string, unknown> | null;
      error: string;
    };

let razorpayScriptPromise: Promise<boolean> | null = null;

async function readJsonSafely(
  response: Response,
): Promise<Record<string, unknown> | null> {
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

async function postBillingJson(
  url: string,
  body: unknown,
  fallbackError: string,
  networkError: string,
): Promise<PostBillingJsonResult> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await readJsonSafely(response);

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        payload,
        error:
          typeof payload?.error === "string" ? payload.error : fallbackError,
      };
    }

    return { ok: true, status: response.status, payload };
  } catch {
    return {
      ok: false,
      status: 0,
      payload: null,
      error: networkError,
    };
  }
}

function normalizeCheckoutSessionData(
  payload: Record<string, unknown> & { keyId: string; subscriptionId: string },
  fallbackInterval: BillingInterval,
): RazorpayCheckoutSessionData {
  const rawPrefill =
    payload.prefill &&
    typeof payload.prefill === "object" &&
    !Array.isArray(payload.prefill)
      ? (payload.prefill as Record<string, unknown>)
      : null;

  return {
    keyId: payload.keyId,
    subscriptionId: payload.subscriptionId,
    shortUrl: typeof payload.shortUrl === "string" ? payload.shortUrl : null,
    businessName:
      typeof payload.businessName === "string" ? payload.businessName : "",
    interval:
      payload.interval === "month" || payload.interval === "year"
        ? payload.interval
        : fallbackInterval,
    prefill: {
      name: typeof rawPrefill?.name === "string" ? rawPrefill.name : "",
      email: typeof rawPrefill?.email === "string" ? rawPrefill.email : "",
      contact: typeof rawPrefill?.contact === "string" ? rawPrefill.contact : "",
    },
  };
}

/**
 * Initiates a Razorpay Subscription checkout session for upgrading the workspace to Pro.
 */
export async function createRazorpayCheckoutSession(
  interval: BillingInterval,
): Promise<RazorpayCheckoutClientResult> {
  const result = await postBillingJson(
    "/api/billing/checkout",
    { interval },
    "Unable to start checkout session.",
    "Network error while starting checkout. Please try again.",
  );

  if (!result.ok) {
    return {
      ok: false,
      manageRecommended:
        result.status === 409 && Boolean(result.payload?.manageRecommended),
      error: result.error,
    };
  }

  const { payload } = result;
  if (
    typeof payload?.keyId !== "string" ||
    typeof payload?.subscriptionId !== "string"
  ) {
    return {
      ok: false,
      manageRecommended: false,
      error:
        typeof payload?.error === "string"
          ? payload.error
          : "Unable to start checkout session.",
    };
  }

  return {
    ok: true,
    data: normalizeCheckoutSessionData(
      { ...payload, keyId: payload.keyId, subscriptionId: payload.subscriptionId },
      interval,
    ),
  };
}

/**
 * Verifies a completed Razorpay Checkout payment signature and syncs subscription entitlement.
 */
export async function verifyRazorpayPayment(
  payload: RazorpayCheckoutCallbackResponse,
): Promise<RazorpayVerifyClientResult> {
  const result = await postBillingJson(
    "/api/billing/verify",
    payload,
    "Unable to verify payment.",
    "Network error while verifying payment. Please try again.",
  );

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  return {
    ok: true,
    subscriptionId:
      typeof result.payload?.subscriptionId === "string"
        ? result.payload.subscriptionId
        : payload.razorpay_subscription_id,
  };
}

/**
 * Executes an in-app Razorpay subscription management action (cancel, switch_interval, or retry_payment).
 */
export async function manageRazorpaySubscription(
  body: RazorpayManageAction,
): Promise<RazorpayManageClientResult> {
  const result = await postBillingJson(
    "/api/billing/manage",
    body,
    "Unable to update subscription.",
    "Network error while managing subscription. Please try again.",
  );

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  const { payload } = result;
  return {
    ok: true,
    action: body.action,
    ...(typeof payload?.message === "string"
      ? { message: payload.message }
      : {}),
    ...(payload && "shortUrl" in payload
      ? {
          shortUrl:
            typeof payload.shortUrl === "string" ? payload.shortUrl : null,
        }
      : {}),
    ...(typeof payload?.keyId === "string" ? { keyId: payload.keyId } : {}),
    ...(typeof payload?.subscriptionId === "string"
      ? { subscriptionId: payload.subscriptionId }
      : {}),
  };
}

/**
 * Dynamically loads the Razorpay Checkout v1 script once in the browser.
 * Reuses any in-flight or already-present script tag and resets on failure so retries can reload.
 */
export async function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  if (window.Razorpay) {
    return true;
  }

  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  let settled = false;

  const promise = new Promise<boolean>((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_SRC}"]`,
    );
    const script = existingScript ?? document.createElement("script");

    if (!existingScript) {
      script.src = RAZORPAY_CHECKOUT_SCRIPT_SRC;
      script.async = true;
    }

    const cleanup = () => {
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    };

    const settle = (value: boolean, removeIfCreated: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      // Clear cached promise once settled so test teardowns or DOM resets don't retain stale state,
      // while future calls short-circuit via window.Razorpay when loaded.
      razorpayScriptPromise = null;
      cleanup();
      if (removeIfCreated && !existingScript) {
        script.remove();
      }
      resolve(value);
    };

    function handleLoad() {
      const available = Boolean(window.Razorpay);
      settle(available, !available);
    }

    function handleError() {
      settle(false, true);
    }

    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);

    if (!existingScript) {
      const parent = document.head ?? document.body ?? document.documentElement;
      if (!parent) {
        settle(false, false);
        return;
      }
      parent.appendChild(script);
    }
  });

  if (!settled) {
    razorpayScriptPromise = promise;
  }

  return promise;
}

/**
 * Loads Razorpay Checkout and opens the subscription payment modal for the given session.
 * Calls `onScriptUnavailable` without throwing if the checkout script cannot be loaded.
 */
export async function launchRazorpaySubscriptionCheckout(
  options: LaunchRazorpaySubscriptionCheckoutOptions,
): Promise<void> {
  const loaded = await loadRazorpayCheckoutScript();
  const RazorpayCheckout =
    typeof window !== "undefined" ? window.Razorpay : undefined;

  if (!loaded || !RazorpayCheckout) {
    options.onScriptUnavailable();
    return;
  }

  const instance = new RazorpayCheckout({
    key: options.session.keyId,
    subscription_id: options.session.subscriptionId,
    name: "HisaabPro",
    description: options.description,
    prefill: options.session.prefill,
    theme: { color: "#4f46e5" },
    handler: (resp) => {
      void options.onSuccess(resp);
    },
    modal: {
      ondismiss: options.onDismiss,
    },
  });

  instance.open();
}
