import {
  getCurrentIstMonthBounds,
  isBillingWarningStatus,
  resolveEffectivePlanTier,
} from "@/lib/billing/entitlements";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier, SubscriptionRow } from "@/types/database";

export interface BusinessBillingContext {
  subscription: SubscriptionRow | null;
  effectiveTier: PlanTier;
  isWarningPastDue: boolean;
  finalizedInvoicesThisMonth: number;
  activeCustomersCount: number;
}

/**
 * Lightweight lookup resolving only the workspace's effective plan tier without running usage counts.
 */
export async function getBusinessPlanTier(
  businessId: string,
): Promise<PlanTier> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("plan_tier, status")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load business subscription: ${error.message}`);
  }

  return resolveEffectivePlanTier(data ?? null);
}

/**
 * Loads the current workspace's subscription row, effective plan tier, payment warning state,
 * and Free-tier usage counters (finalized invoices in the current IST month + active customers).
 */
export async function getBusinessBillingContext(
  businessId: string
): Promise<BusinessBillingContext> {
  const supabase = await createClient();
  const { startIso, endExclusiveIso } = getCurrentIstMonthBounds();

  const [subscriptionResult, invoicesResult, customersResult] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("*")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("invoices")
      .select("*", { count: "exact", head: true })
      .eq("business_id", businessId)
      .not("finalized_at", "is", null)
      .gte("finalized_at", startIso)
      .lt("finalized_at", endExclusiveIso),
    supabase
      .from("customers")
      .select("*", { count: "exact", head: true })
      .eq("business_id", businessId)
      .is("archived_at", null),
  ]);

  if (subscriptionResult.error) {
    throw new Error(
      `Failed to load business subscription: ${subscriptionResult.error.message}`
    );
  }

  if (invoicesResult.error) {
    throw new Error(
      `Failed to count monthly finalized invoices: ${invoicesResult.error.message}`
    );
  }

  if (customersResult.error) {
    throw new Error(
      `Failed to count active customers: ${customersResult.error.message}`
    );
  }

  const subscription = subscriptionResult.data ?? null;

  return {
    subscription,
    effectiveTier: resolveEffectivePlanTier(subscription),
    isWarningPastDue: isBillingWarningStatus(subscription?.status),
    finalizedInvoicesThisMonth: invoicesResult.count ?? 0,
    activeCustomersCount: customersResult.count ?? 0,
  };
}
