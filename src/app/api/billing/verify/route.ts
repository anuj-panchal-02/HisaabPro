import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  getRazorpayClient,
  verifyCheckoutSignature,
} from "@/lib/razorpay/client";
import { syncRazorpaySubscriptionRecord } from "@/lib/razorpay/sync";
import type { RazorpaySubscriptionEntity } from "@/lib/razorpay/types";
import {
  getSafeErrorMessage,
  parseBillingJsonBody,
  requireOwnedBillingBusiness,
} from "@/lib/razorpay/workspace";

const nonEmptyString = z.string().trim().min(1);

const verifyRequestSchema = z.object({
  razorpay_payment_id: nonEmptyString,
  razorpay_subscription_id: nonEmptyString,
  razorpay_signature: nonEmptyString,
});

/**
 * Verifies a Razorpay Checkout subscription payment signature, confirms workspace ownership,
 * and immediately syncs the live Razorpay subscription record into `public.subscriptions`.
 */
export async function POST(request: NextRequest) {
  const workspace = await requireOwnedBillingBusiness();
  if (!workspace.ok) {
    return workspace.response;
  }

  const parsed = await parseBillingJsonBody(
    request,
    verifyRequestSchema,
    "Invalid payment verification payload"
  );
  if (!parsed.ok) {
    return parsed.response;
  }

  const { supabase, business } = workspace;
  const {
    razorpay_payment_id,
    razorpay_subscription_id,
    razorpay_signature,
  } = parsed.data;

  const isSignatureValid = verifyCheckoutSignature({
    paymentId: razorpay_payment_id,
    subscriptionId: razorpay_subscription_id,
    signature: razorpay_signature,
  });

  if (!isSignatureValid) {
    return NextResponse.json(
      { error: "Invalid payment signature" },
      { status: 400 }
    );
  }

  let fetchedSub: RazorpaySubscriptionEntity;
  try {
    const razorpay = getRazorpayClient();
    fetchedSub = (await razorpay.subscriptions.fetch(
      razorpay_subscription_id
    )) as unknown as RazorpaySubscriptionEntity;
  } catch (error) {
    console.error("Failed to fetch Razorpay subscription during verification", {
      businessId: business.id,
      subscriptionId: razorpay_subscription_id,
      message: getSafeErrorMessage(error, "Unknown Razorpay error"),
    });
    return NextResponse.json(
      { error: "Unable to verify subscription with Razorpay" },
      { status: 500 }
    );
  }

  const rawNotesBusinessId = fetchedSub.notes?.business_id;
  const trimmedNotesBusinessId =
    typeof rawNotesBusinessId === "string" ||
    typeof rawNotesBusinessId === "number"
      ? String(rawNotesBusinessId).trim()
      : "";
  const notesBusinessId =
    trimmedNotesBusinessId.length > 0 ? trimmedNotesBusinessId : null;

  if (notesBusinessId && notesBusinessId !== business.id) {
    return NextResponse.json(
      { error: "Subscription does not belong to this workspace" },
      { status: 403 }
    );
  }

  const { data: existingSub, error: existingSubError } = await supabase
    .from("subscriptions")
    .select("razorpay_subscription_id")
    .eq("business_id", business.id)
    .maybeSingle();

  if (existingSubError) {
    return NextResponse.json(
      { error: "Unable to verify workspace subscription" },
      { status: 500 }
    );
  }

  const belongsToWorkspace =
    notesBusinessId === business.id ||
    existingSub?.razorpay_subscription_id === razorpay_subscription_id;

  if (!belongsToWorkspace) {
    return NextResponse.json(
      { error: "Subscription does not belong to this workspace" },
      { status: 403 }
    );
  }

  try {
    await syncRazorpaySubscriptionRecord(fetchedSub, {
      fallbackBusinessId: business.id,
      preserveCancelAtPeriodEnd: false,
    });
  } catch (error) {
    console.error("Failed to sync verified Razorpay subscription", {
      businessId: business.id,
      subscriptionId: fetchedSub.id,
      message: getSafeErrorMessage(error, "Unknown sync error"),
    });
    return NextResponse.json(
      { error: "Unable to activate verified subscription" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { ok: true, subscriptionId: fetchedSub.id },
    { status: 200 }
  );
}
