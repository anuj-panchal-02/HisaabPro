"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  requestStripeCheckout,
  requestStripePortal,
} from "@/lib/billing/client-api";
import { FREE_LIMITS, PLANS } from "@/lib/billing/plans";
import type { BusinessBillingContext } from "@/lib/queries/billing";
import { cn } from "@/lib/utils";
import type { BillingInterval } from "@/types/database";

export interface BillingSettingsTabProps {
  billing: BusinessBillingContext;
  checkoutStatus?: string | null;
}

function formatIstDate(isoTimestamp: string | null | undefined): string | null {
  if (!isoTimestamp) return null;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function formatIntervalLabel(interval: BillingInterval | null | undefined): string {
  if (interval === "year") {
    return `Yearly (₹${PLANS.pro.yearlyPriceInr.toLocaleString("en-IN")}/yr)`;
  }
  if (interval === "month") {
    return `Monthly (₹${PLANS.pro.monthlyPriceInr.toLocaleString("en-IN")}/mo)`;
  }
  return "Pro subscription";
}

function UsageMeterRow({
  label,
  used,
  limit,
  isPro,
  overLimitNote,
}: {
  label: string;
  used: number;
  limit: number;
  isPro: boolean;
  overLimitNote: string;
}) {
  const cappedPercent = isPro
    ? 100
    : Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
  const isOverLimit = !isPro && used > limit;
  const isAtLimit = !isPro && used === limit;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium text-foreground">{label}</span>
        <span
          className={cn(
            "font-mono font-semibold tabular-nums",
            isOverLimit || isAtLimit ? "text-amber-700" : "text-foreground",
          )}
        >
          {isPro ? `${used} (Unlimited on Pro)` : `${used} / ${limit}`}
        </span>
      </div>

      {!isPro ? (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              "h-full rounded-full transition-all",
              isOverLimit ? "bg-amber-500" : "bg-primary",
            )}
            style={{ width: `${cappedPercent}%` }}
          />
        </div>
      ) : null}

      {isOverLimit ? (
        <p className="text-xs text-amber-800">{overLimitNote}</p>
      ) : null}
    </div>
  );
}

/**
 * Workspace billing, plan status, Free-tier usage meters, and Stripe Portal/Checkout controls.
 */
export function BillingSettingsTab({
  billing,
  checkoutStatus = null,
}: BillingSettingsTabProps) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = React.useState<
    "month" | "year" | "portal" | null
  >(null);
  const [portalRecommended, setPortalRecommended] = React.useState(false);

  const { subscription, effectiveTier, isWarningPastDue } = billing;
  const isPro = effectiveTier === "pro";
  const hasStripeCustomer = Boolean(subscription?.stripe_customer_id);
  const hasActiveOrPastDueSub = Boolean(
    subscription?.stripe_subscription_id &&
      (subscription.status === "active" ||
        subscription.status === "trialing" ||
        subscription.status === "past_due"),
  );
  const periodEndFormatted = formatIstDate(subscription?.current_period_end);

  async function handleOpenPortal() {
    setPendingAction("portal");
    try {
      const result = await requestStripePortal();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      window.location.assign(result.url);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCheckout(interval: BillingInterval) {
    setPendingAction(interval);
    try {
      const result = await requestStripeCheckout(interval);
      if (!result.ok) {
        if (result.portalRecommended) {
          setPortalRecommended(true);
          toast.error(result.error, {
            action: {
              label: "Manage Billing",
              onClick: () => void handleOpenPortal(),
            },
          });
          return;
        }
        toast.error(result.error);
        return;
      }
      window.location.assign(result.url);
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* ?checkout=success banner */}
      {checkoutStatus === "success" ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
            <div>
              {isPro ? (
                <p className="font-medium">
                  Your Pro subscription is active! All Pro features and
                  unlimited invoicing are unlocked.
                </p>
              ) : (
                <p className="font-medium">
                  Checkout completed! Stripe webhook confirmation may take a few
                  seconds to sync your workspace plan.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => router.refresh()}
              className="border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100"
            >
              <RefreshCw className="size-3.5" />
              Refresh status
            </Button>
            {hasStripeCustomer ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pendingAction !== null}
                onClick={() => void handleOpenPortal()}
                className="border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100"
              >
                <CreditCard className="size-3.5" />
                Manage Billing in Stripe
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* past_due warning banner */}
      {isWarningPastDue ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Subscription payment is past due</p>
              <p className="mt-0.5 text-xs text-amber-800">
                Your Pro features remain active during the grace period. Update
                your payment method in Stripe to avoid falling back to Free.
              </p>
            </div>
          </div>
          {hasStripeCustomer ? (
            <Button
              type="button"
              size="sm"
              disabled={pendingAction !== null}
              onClick={() => void handleOpenPortal()}
              className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2 sm:w-auto sm:min-h-8 sm:py-1.5 shrink-0 bg-amber-700 text-white hover:bg-amber-800"
            >
              {pendingAction === "portal" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CreditCard className="size-3.5" />
              )}
              Update Payment Method in Stripe
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Current Plan Overview */}
      <Card>
        <CardHeader className="border-b border-border pb-4 sm:pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span>Plan &amp; Subscription</span>
                <Badge variant={isPro ? "default" : "secondary"}>
                  {isPro ? "Pro" : "Free"}
                </Badge>
              </CardTitle>
              <CardDescription className="mt-1">
                {!isPro && !hasStripeCustomer
                  ? "Choose a Pro billing plan when you're ready for unlimited invoicing and watermark-free PDFs."
                  : "Manage your HisaabPro plan, billing cycle, invoices, and Stripe payment methods."}
              </CardDescription>
            </div>

            <Link
              href="/pricing"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "bg-card",
              )}
            >
              Compare plans
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-6">
          {isPro && subscription ? (
            <div className="space-y-4">
              <div className="grid gap-4 rounded-xl border border-border bg-muted/40 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase">
                    Billing Cycle
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {formatIntervalLabel(subscription.billing_interval)}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase">
                    {subscription.cancel_at_period_end
                      ? "Cancellation Scheduled"
                      : "Next Renewal"}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {subscription.cancel_at_period_end
                      ? periodEndFormatted
                        ? `Cancels on ${periodEndFormatted}`
                        : "Cancels at end of billing period"
                      : periodEndFormatted
                        ? `Renews on ${periodEndFormatted}`
                        : "Active"}
                  </p>
                </div>
              </div>

              {subscription.cancel_at_period_end ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                  Your subscription is set to cancel at the end of the current
                  period
                  {periodEndFormatted ? ` (${periodEndFormatted})` : ""}. All
                  existing invoices, payments, and customers remain readable and
                  payable if the workspace moves to Free.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <p className="text-sm font-medium text-foreground">
                You are on the Free plan
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Includes up to {FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH}{" "}
                finalized invoices per IST month and{" "}
                {FREE_LIMITS.MAX_ACTIVE_CUSTOMERS} active customers. Upgrade to
                Pro for unlimited invoicing, CSV exports, and white-label PDFs.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {hasStripeCustomer ? (
              <Button
                type="button"
                variant={isPro || hasActiveOrPastDueSub ? "default" : "outline"}
                disabled={pendingAction !== null}
                onClick={() => void handleOpenPortal()}
                className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5"
              >
                {pendingAction === "portal" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <CreditCard className="size-4" />
                )}
                Manage Billing in Stripe
              </Button>
            ) : null}

            {!isPro && !hasActiveOrPastDueSub && !portalRecommended ? (
              <>
                <Button
                  type="button"
                  disabled={pendingAction !== null}
                  onClick={() => void handleCheckout("month")}
                  className="h-auto min-h-10 w-full sm:w-auto whitespace-normal text-center leading-snug py-2.5"
                >
                  {pendingAction === "month" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  Upgrade Pro Monthly (₹499/mo)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingAction !== null}
                  onClick={() => void handleCheckout("year")}
                  className="h-auto min-h-10 w-full sm:w-auto whitespace-normal text-center leading-snug py-2.5"
                >
                  {pendingAction === "year" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : null}
                  Upgrade Pro Yearly (₹4,990/yr · Save 2 months)
                </Button>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Live Usage Meters */}
      <Card>
        <CardHeader className="border-b border-border pb-4 sm:pb-5">
          <CardTitle className="text-base">Workspace Usage</CardTitle>
          <CardDescription>
            Live quota tracking for your current IST billing month and active
            customer directory.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <UsageMeterRow
            label="Finalized invoices this IST month"
            used={billing.finalizedInvoicesThisMonth}
            limit={FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH}
            isPro={isPro}
            overLimitNote="Over the Free monthly limit — existing invoices remain readable and payable; upgrade to Pro to finalize new invoices this month."
          />
          <UsageMeterRow
            label="Active customers"
            used={billing.activeCustomersCount}
            limit={FREE_LIMITS.MAX_ACTIVE_CUSTOMERS}
            isPro={isPro}
            overLimitNote="Over the Free active customer limit — existing customers remain accessible; archive inactive customers or upgrade to Pro to add new ones."
          />
        </CardContent>
      </Card>
    </div>
  );
}
