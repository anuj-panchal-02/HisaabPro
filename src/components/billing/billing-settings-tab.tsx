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
  createRazorpayCheckoutSession,
  launchRazorpaySubscriptionCheckout,
  manageRazorpaySubscription,
  verifyRazorpayPayment,
  type RazorpayCheckoutCallbackResponse,
  type RazorpayCheckoutSessionData,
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

type CheckoutTrigger =
  | "month"
  | "year"
  | "resume"
  | "retry_banner"
  | "retry_manage";

type PendingBillingAction =
  | CheckoutTrigger
  | "verify"
  | "switch_interval"
  | "cancel"
  | null;

/**
 * Workspace billing, plan status, Free-tier usage meters, and Razorpay subscription controls.
 */
export function BillingSettingsTab({
  billing,
  checkoutStatus = null,
}: BillingSettingsTabProps) {
  const router = useRouter();
  const [pendingAction, setPendingAction] =
    React.useState<PendingBillingAction>(null);
  const [verifyingTarget, setVerifyingTarget] =
    React.useState<CheckoutTrigger | null>(null);
  const [confirmingCancel, setConfirmingCancel] = React.useState(false);

  const { subscription, effectiveTier, isWarningPastDue } = billing;
  const isPro = effectiveTier === "pro";
  const hasRazorpaySub = Boolean(subscription?.razorpay_subscription_id);
  const hasBillingProfile = Boolean(
    subscription?.razorpay_customer_id || subscription?.razorpay_subscription_id,
  );
  const canManageActiveSub = Boolean(
    hasRazorpaySub &&
      (subscription?.status === "active" ||
        subscription?.status === "trialing" ||
        subscription?.status === "past_due"),
  );
  const hasActiveOrPastDueSub = canManageActiveSub;
  const canRetryPayment = Boolean(
    hasRazorpaySub &&
      (subscription?.status === "past_due" ||
        (subscription?.status === "incomplete" && subscription?.short_url)),
  );
  const switchTargetInterval: BillingInterval =
    subscription?.billing_interval === "year" ? "month" : "year";
  const periodEndFormatted = formatIstDate(subscription?.current_period_end);

  function clearPendingState() {
    setPendingAction(null);
    setVerifyingTarget(null);
  }

  function isOpeningTarget(target: CheckoutTrigger): boolean {
    return pendingAction === target;
  }

  function isVerifyingTarget(target: CheckoutTrigger): boolean {
    return pendingAction === "verify" && verifyingTarget === target;
  }

  async function openRazorpayCheckout(
    session: RazorpayCheckoutSessionData,
    description: string,
    trigger: CheckoutTrigger,
  ) {
    await launchRazorpaySubscriptionCheckout({
      session,
      description,
      onSuccess: async (resp: RazorpayCheckoutCallbackResponse) => {
        setVerifyingTarget(trigger);
        setPendingAction("verify");
        try {
          const verifyResult = await verifyRazorpayPayment(resp);
          if (!verifyResult.ok) {
            toast.error(verifyResult.error);
            return;
          }
          toast.success("Pro subscription activated!");
          router.refresh();
        } finally {
          clearPendingState();
        }
      },
      onDismiss: () => {
        clearPendingState();
      },
      onScriptUnavailable: () => {
        clearPendingState();
        if (session.shortUrl) {
          window.location.assign(session.shortUrl);
          return;
        }
        toast.error("Unable to load Razorpay Checkout. Please try again.");
      },
    });
  }

  async function handleCheckout(interval: BillingInterval) {
    setVerifyingTarget(null);
    setPendingAction(interval);
    try {
      const result = await createRazorpayCheckoutSession(interval);
      if (!result.ok) {
        clearPendingState();
        toast.error(result.error);
        if (result.manageRecommended) {
          router.refresh();
        }
        return;
      }

      const description =
        interval === "year"
          ? "HisaabPro Pro Yearly Subscription"
          : "HisaabPro Pro Monthly Subscription";
      await openRazorpayCheckout(result.data, description, interval);
    } catch {
      clearPendingState();
      toast.error("Unable to start checkout session. Please try again.");
    }
  }

  async function handleSwitchInterval(targetInterval: BillingInterval) {
    setVerifyingTarget(null);
    setPendingAction("switch_interval");
    try {
      const result = await manageRazorpaySubscription({
        action: "switch_interval",
        targetInterval,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.message ??
          "Billing interval change scheduled for the next renewal cycle.",
      );
      router.refresh();
    } catch {
      toast.error("Unable to switch billing interval. Please try again.");
    } finally {
      clearPendingState();
    }
  }

  async function handleCancelSubscription() {
    setVerifyingTarget(null);
    setPendingAction("cancel");
    try {
      const result = await manageRazorpaySubscription({ action: "cancel" });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setConfirmingCancel(false);
      toast.success(
        result.message ??
          "Subscription will cancel at the end of the current billing period.",
      );
      router.refresh();
    } catch {
      toast.error("Unable to cancel subscription. Please try again.");
    } finally {
      clearPendingState();
    }
  }

  async function handleRetryPayment(
    trigger: "resume" | "retry_banner" | "retry_manage",
  ) {
    setVerifyingTarget(null);
    setPendingAction(trigger);
    try {
      const result = await manageRazorpaySubscription({
        action: "retry_payment",
      });
      if (!result.ok) {
        clearPendingState();
        toast.error(result.error);
        return;
      }

      if (result.keyId && result.subscriptionId) {
        await openRazorpayCheckout(
          {
            keyId: result.keyId,
            subscriptionId: result.subscriptionId,
            shortUrl: result.shortUrl ?? null,
            businessName: "HisaabPro",
            interval:
              subscription?.billing_interval === "year" ? "year" : "month",
            prefill: { name: "", email: "", contact: "" },
          },
          "Retry Pro Subscription Payment",
          trigger,
        );
        return;
      }

      clearPendingState();
      if (result.shortUrl) {
        window.location.assign(result.shortUrl);
        return;
      }
      toast.error("No payment retry link is available right now.");
    } catch {
      clearPendingState();
      toast.error("Unable to retry payment right now. Please try again.");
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
                  Payment received! Waiting for Razorpay webhook confirmation...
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
                Your Pro features remain active during the grace period. Please
                retry your overdue Razorpay payment to avoid falling back to
                Free.
              </p>
            </div>
          </div>
          {canRetryPayment ? (
            <Button
              type="button"
              size="sm"
              disabled={pendingAction !== null}
              onClick={() => void handleRetryPayment("retry_banner")}
              className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2 sm:w-auto sm:min-h-8 sm:py-1.5 shrink-0 bg-amber-700 text-white hover:bg-amber-800"
            >
              {isOpeningTarget("retry_banner") ||
              isVerifyingTarget("retry_banner") ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CreditCard className="size-3.5" />
              )}
              {isVerifyingTarget("retry_banner")
                ? "Verifying payment..."
                : "Retry Payment"}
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
                {!isPro && !hasBillingProfile
                  ? "Choose a Pro billing plan when you're ready for unlimited invoicing and watermark-free PDFs."
                  : "Manage your HisaabPro plan, billing cycle, and Razorpay subscription."}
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
            {!isPro && !hasActiveOrPastDueSub ? (
              <>
                <Button
                  type="button"
                  disabled={pendingAction !== null}
                  onClick={() => void handleCheckout("month")}
                  className="h-auto min-h-10 w-full sm:w-auto whitespace-normal text-center leading-snug py-2.5 sm:min-h-9 sm:py-1.5"
                >
                  {isOpeningTarget("month") || isVerifyingTarget("month") ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  {isOpeningTarget("month")
                    ? "Opening Razorpay..."
                    : isVerifyingTarget("month")
                      ? "Verifying payment..."
                      : "Upgrade Pro Monthly (₹499/mo)"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingAction !== null}
                  onClick={() => void handleCheckout("year")}
                  className="h-auto min-h-10 w-full sm:w-auto whitespace-normal text-center leading-snug py-2.5 sm:min-h-9 sm:py-1.5"
                >
                  {isOpeningTarget("year") || isVerifyingTarget("year") ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : null}
                  {isOpeningTarget("year")
                    ? "Opening Razorpay..."
                    : isVerifyingTarget("year")
                      ? "Verifying payment..."
                      : "Upgrade Pro Yearly (₹4,990/yr · Save 2 months)"}
                </Button>
                {subscription?.status === "incomplete" &&
                subscription.short_url ? (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={pendingAction !== null}
                    onClick={() => void handleRetryPayment("resume")}
                    className="h-auto min-h-10 w-full sm:w-auto whitespace-normal text-center leading-snug py-2.5 sm:min-h-9 sm:py-1.5"
                  >
                    {isOpeningTarget("resume") ||
                    isVerifyingTarget("resume") ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CreditCard className="size-4" />
                    )}
                    {isOpeningTarget("resume")
                      ? "Opening Razorpay..."
                      : isVerifyingTarget("resume")
                        ? "Verifying payment..."
                        : "Resume pending checkout"}
                  </Button>
                ) : null}
              </>
            ) : null}

            {canManageActiveSub ? (
              <>
                {(subscription?.status === "active" ||
                  subscription?.status === "trialing") &&
                !subscription?.cancel_at_period_end ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pendingAction !== null}
                    onClick={() =>
                      void handleSwitchInterval(switchTargetInterval)
                    }
                    className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5"
                  >
                    {pendingAction === "switch_interval" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <RefreshCw className="size-4" />
                    )}
                    {switchTargetInterval === "year"
                      ? "Switch to Yearly (at renewal)"
                      : "Switch to Monthly (at renewal)"}
                  </Button>
                ) : null}

                {!subscription?.cancel_at_period_end ? (
                  confirmingCancel ? (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={pendingAction !== null}
                        onClick={() => void handleCancelSubscription()}
                        className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5"
                      >
                        {pendingAction === "cancel" ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : null}
                        Confirm Cancel at Renewal
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={pendingAction !== null}
                        onClick={() => setConfirmingCancel(false)}
                        className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5"
                      >
                        Keep Plan
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pendingAction !== null}
                      onClick={() => setConfirmingCancel(true)}
                      className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5"
                    >
                      Cancel at Period End
                    </Button>
                  )
                ) : null}

                {canRetryPayment ? (
                  <Button
                    type="button"
                    disabled={pendingAction !== null}
                    onClick={() => void handleRetryPayment("retry_manage")}
                    className="h-auto min-h-10 w-full whitespace-normal text-center leading-snug py-2.5 sm:w-auto sm:min-h-9 sm:py-1.5"
                  >
                    {isOpeningTarget("retry_manage") ||
                    isVerifyingTarget("retry_manage") ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CreditCard className="size-4" />
                    )}
                    {isVerifyingTarget("retry_manage")
                      ? "Verifying payment..."
                      : "Retry Payment"}
                  </Button>
                ) : null}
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
