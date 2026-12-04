"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CreditCard,
  Info,
  Loader2,
  Minus,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { cn } from "@/lib/utils";
import type { BillingInterval, PlanTier } from "@/types/database";

export interface PricingCardsProps {
  isAuthenticated: boolean;
  onboardingRequired?: boolean;
  effectiveTier: PlanTier;
  isWarningPastDue?: boolean;
  hasActiveOrPastDueSubscription?: boolean;
  hasBillingProfile?: boolean;
  currentBillingInterval?: BillingInterval | null;
  checkoutCancelled?: boolean;
}

const COMPARISON_ROWS: ReadonlyArray<{
  feature: string;
  freeValue: string;
  proValue: string;
  freeIncluded: boolean;
}> = [
  {
    feature: "Finalized invoices per IST month",
    freeValue: `${FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH} / month`,
    proValue: "Unlimited",
    freeIncluded: true,
  },
  {
    feature: "Active customers",
    freeValue: `${FREE_LIMITS.MAX_ACTIVE_CUSTOMERS}`,
    proValue: "Unlimited",
    freeIncluded: true,
  },
  {
    feature: "GST-compliant PDF & WhatsApp sharing",
    freeValue: "Included",
    proValue: "Included",
    freeIncluded: true,
  },
  {
    feature: "Payment ledger & overdue alerts",
    freeValue: "Included",
    proValue: "Included",
    freeIncluded: true,
  },
  {
    feature: "CSV report exports (Revenue, Invoices, Customers)",
    freeValue: "Not included",
    proValue: "Included",
    freeIncluded: false,
  },
  {
    feature: "Authorised signature on invoices & PDFs",
    freeValue: "Not included",
    proValue: "Included",
    freeIncluded: false,
  },
  {
    feature: "HisaabPro watermark & branding on PDFs & links",
    freeValue: "Shown",
    proValue: "Removed (White-label)",
    freeIncluded: false,
  },
];

function formatInrAmount(amountInr: number): string {
  return `₹${amountInr.toLocaleString("en-IN")}`;
}

/**
 * Interactive pricing comparison and Razorpay subscription upgrade cards for `/pricing`.
 */
export function PricingCards({
  isAuthenticated,
  onboardingRequired = false,
  effectiveTier,
  isWarningPastDue = false,
  hasActiveOrPastDueSubscription = false,
  hasBillingProfile = false,
  currentBillingInterval = null,
  checkoutCancelled = false,
}: PricingCardsProps) {
  const router = useRouter();
  const [interval, setInterval] = React.useState<BillingInterval>(
    currentBillingInterval === "year" ? "year" : "month",
  );
  const [pendingAction, setPendingAction] = React.useState<
    "checkout" | "verify" | "retry" | null
  >(null);
  const [manageRecommended, setManageRecommended] = React.useState(false);

  const hasWorkspace = isAuthenticated && !onboardingRequired;
  const isProOrSubscribed =
    hasWorkspace &&
    (effectiveTier === "pro" ||
      hasActiveOrPastDueSubscription ||
      isWarningPastDue);
  const showPortalCta = isProOrSubscribed || manageRecommended;

  async function openRazorpayCheckout(
    session: RazorpayCheckoutSessionData,
    description: string,
  ) {
    await launchRazorpaySubscriptionCheckout({
      session,
      description,
      onSuccess: async (resp: RazorpayCheckoutCallbackResponse) => {
        setPendingAction("verify");
        try {
          const verifyResult = await verifyRazorpayPayment(resp);
          if (!verifyResult.ok) {
            toast.error(verifyResult.error);
            return;
          }
          toast.success("Pro subscription activated!");
          router.push("/settings?tab=billing&checkout=success");
          router.refresh();
        } finally {
          setPendingAction(null);
        }
      },
      onDismiss: () => {
        setPendingAction(null);
      },
      onScriptUnavailable: () => {
        setPendingAction(null);
        if (session.shortUrl) {
          window.location.assign(session.shortUrl);
          return;
        }
        toast.error("Unable to load Razorpay Checkout. Please try again.");
      },
    });
  }

  async function handleRetryPayment() {
    setPendingAction("retry");
    try {
      const result = await manageRazorpaySubscription({
        action: "retry_payment",
      });
      if (!result.ok) {
        setPendingAction(null);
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
            interval,
            prefill: { name: "", email: "", contact: "" },
          },
          "Retry Pro Subscription Payment",
        );
        return;
      }

      setPendingAction(null);
      if (result.shortUrl) {
        window.location.assign(result.shortUrl);
        return;
      }
      toast.error("No payment retry link is available right now.");
    } catch {
      setPendingAction(null);
      toast.error("Unable to retry payment right now. Please try again.");
    }
  }

  async function handleUpgradeCheckout() {
    setPendingAction("checkout");
    try {
      const result = await createRazorpayCheckoutSession(interval);
      if (!result.ok) {
        setPendingAction(null);
        if (result.manageRecommended) {
          setManageRecommended(true);
          toast.error(result.error, {
            action: {
              label: "Manage Billing",
              onClick: () => router.push("/settings?tab=billing"),
            },
          });
          return;
        }
        toast.error(result.error);
        return;
      }

      const description =
        interval === "year"
          ? "HisaabPro Pro Yearly Subscription"
          : "HisaabPro Pro Monthly Subscription";
      await openRazorpayCheckout(result.data, description);
    } catch {
      setPendingAction(null);
      toast.error("Unable to start checkout session. Please try again.");
    }
  }

  const freePlan = PLANS.free;
  const proPlan = PLANS.pro;
  const proDisplayPrice =
    interval === "year"
      ? formatInrAmount(proPlan.yearlyPriceInr)
      : formatInrAmount(proPlan.monthlyPriceInr);

  return (
    <div className="space-y-12">
      {/* Notices */}
      {checkoutCancelled ? (
        <div
          role="status"
          className="mx-auto flex max-w-3xl items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-xs"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-indigo-600" />
          <p>
            Checkout was cancelled. Your workspace remains on its current plan,
            and you can upgrade whenever you are ready.
          </p>
        </div>
      ) : null}

      {hasWorkspace && isWarningPastDue ? (
        <div
          role="alert"
          className="mx-auto flex max-w-3xl flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
            <p>
              <span className="font-semibold">Payment Past Due.</span> Your Pro
              access remains active during the grace period. Complete your
              overdue Razorpay payment to keep Pro active.
            </p>
          </div>
          {hasBillingProfile || showPortalCta ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pendingAction !== null}
              onClick={() => void handleRetryPayment()}
              className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
            >
              {pendingAction === "retry" || pendingAction === "verify" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CreditCard className="size-3.5" />
              )}
              {pendingAction === "verify"
                ? "Verifying payment..."
                : "Retry Payment"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Billing interval toggle */}
      <div className="flex flex-col items-center gap-3">
        <div
          role="group"
          aria-label="Billing interval"
          className="grid w-full max-w-md grid-cols-2 items-stretch rounded-xl border border-slate-200 bg-white p-1 shadow-xs sm:inline-flex sm:w-auto sm:max-w-none sm:items-center"
        >
          <button
            type="button"
            aria-pressed={interval === "month"}
            onClick={() => setInterval("month")}
            className={cn(
              "min-h-10 cursor-pointer rounded-lg px-3 py-2 text-center text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-indigo-500/40 focus-visible:outline-none sm:min-h-9 sm:px-4",
              interval === "month"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <span className="sm:hidden">Monthly</span>
            <span className="hidden sm:inline">
              Monthly ({formatInrAmount(proPlan.monthlyPriceInr)}/mo)
            </span>
          </button>
          <button
            type="button"
            aria-pressed={interval === "year"}
            onClick={() => setInterval("year")}
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-indigo-500/40 focus-visible:outline-none sm:min-h-9 sm:gap-2 sm:px-4",
              interval === "year"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <span className="sm:hidden">Yearly</span>
            <span className="hidden sm:inline">
              Yearly ({formatInrAmount(proPlan.yearlyPriceInr)}/yr)
            </span>
            <span
              className={cn(
                "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:px-2 sm:text-[11px]",
                interval === "year"
                  ? "bg-white/20 text-white"
                  : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
              )}
            >
              Save 2 months
            </span>
          </button>
        </div>
        <p className="text-center text-xs text-slate-500">
          Simple INR pricing. Pay monthly or save 2 months with annual billing.
        </p>
      </div>

      {/* Plan Cards */}
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
        {/* Free Plan */}
        <Card className="flex flex-col justify-between border-slate-200/90 bg-white">
          <div className="space-y-6">
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-xl text-slate-950">
                  {freePlan.name}
                </CardTitle>
                {hasWorkspace && effectiveTier === "free" ? (
                  <Badge variant="secondary">Current Plan</Badge>
                ) : null}
              </div>
              <CardDescription>{freePlan.description}</CardDescription>
              <div className="pt-2">
                <span className="font-mono text-4xl font-bold tracking-tight text-slate-950">
                  ₹0
                </span>
                <span className="ml-1.5 text-sm text-slate-500">
                  / forever
                </span>
              </div>
            </CardHeader>

            <CardContent>
              <ul className="space-y-3 text-sm text-slate-700">
                {freePlan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </div>

          <CardFooter className="border-t border-slate-100 pt-6">
            {!isAuthenticated ? (
              <Link
                href="/register?redirectTo=/pricing"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "w-full justify-center",
                )}
              >
                Get Started Free
                <ArrowRight className="size-4" />
              </Link>
            ) : onboardingRequired ? (
              <Link
                href="/onboarding?redirectTo=/pricing"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "w-full justify-center",
                )}
              >
                Finish Setup
                <ArrowRight className="size-4" />
              </Link>
            ) : effectiveTier === "free" ? (
              <Link
                href="/dashboard"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "w-full justify-center",
                )}
              >
                Continue on Free
              </Link>
            ) : (
              <span className="w-full text-center text-xs font-medium text-slate-500">
                Included in your Pro workspace
              </span>
            )}
          </CardFooter>
        </Card>

        {/* Pro Plan */}
        <Card className="flex flex-col justify-between border-indigo-300 bg-white ring-1 ring-indigo-200">
          <div className="space-y-6">
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-xl text-slate-950">
                    {proPlan.name}
                  </CardTitle>
                  <Sparkles className="size-4 text-indigo-600" />
                </div>
                <div className="flex items-center gap-1.5">
                  {isWarningPastDue ? (
                    <Badge variant="warning">Payment Past Due</Badge>
                  ) : null}
                  {isProOrSubscribed ? (
                    <Badge variant="default">Current Plan</Badge>
                  ) : (
                    <Badge variant="default">Recommended</Badge>
                  )}
                </div>
              </div>
              <CardDescription>{proPlan.description}</CardDescription>
              <div className="pt-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-4xl font-bold tracking-tight text-slate-950">
                    {proDisplayPrice}
                  </span>
                  <span className="text-sm text-slate-500">
                    / {interval === "year" ? "year" : "month"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {interval === "year"
                    ? `${formatInrAmount(Math.round(proPlan.yearlyPriceInr / 12))}/mo equivalent — Save 2 months vs ${formatInrAmount(proPlan.monthlyPriceInr)}/mo`
                    : `Or ${formatInrAmount(proPlan.yearlyPriceInr)}/yr — Save 2 months on annual billing`}
                </p>
              </div>
            </CardHeader>

            <CardContent>
              <ul className="space-y-3 text-sm text-slate-700">
                {proPlan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-indigo-600" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </div>

          <CardFooter className="flex-col gap-2.5 border-t border-slate-100 pt-6">
            {!isAuthenticated ? (
              <Link
                href="/register?redirectTo=/pricing"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "w-full justify-center bg-indigo-600 text-white hover:bg-indigo-700",
                )}
              >
                Upgrade to Pro
                <ArrowRight className="size-4" />
              </Link>
            ) : onboardingRequired ? (
              <Link
                href="/onboarding?redirectTo=/pricing"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "w-full justify-center bg-indigo-600 text-white hover:bg-indigo-700",
                )}
              >
                Finish Setup to Upgrade
                <ArrowRight className="size-4" />
              </Link>
            ) : showPortalCta ? (
              <Link
                href="/settings?tab=billing"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "w-full justify-center bg-indigo-600 text-white hover:bg-indigo-700",
                )}
              >
                <CreditCard className="size-4" />
                Manage Billing &amp; Subscription
              </Link>
            ) : (
              <Button
                type="button"
                size="lg"
                disabled={pendingAction !== null}
                onClick={() => void handleUpgradeCheckout()}
                className="w-full bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {pendingAction === "checkout" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Opening Razorpay...
                  </>
                ) : pendingAction === "verify" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Verifying payment...
                  </>
                ) : (
                  <>
                    Upgrade to Pro
                    <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            )}

            {hasWorkspace && !showPortalCta && hasBillingProfile ? (
              <Link
                href="/settings?tab=billing"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "w-full justify-center text-xs text-slate-600",
                )}
              >
                View billing details in Settings
              </Link>
            ) : null}
          </CardFooter>
        </Card>
      </div>

      {/* Comparison Table */}
      <Card className="mx-auto max-w-4xl overflow-hidden py-0">
        <CardHeader className="border-b border-slate-100 py-5">
          <CardTitle className="text-base text-slate-950">
            Free vs. Pro Comparison
          </CardTitle>
          <CardDescription>
            Your existing invoices, payments, and customer records always remain
            readable and payable even if you downgrade.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {/* Mobile Comparison Cards (prevents horizontal clipping at 375px–390px) */}
          <div className="divide-y divide-slate-100 md:hidden">
            {COMPARISON_ROWS.map((row) => (
              <div key={row.feature} className="space-y-2.5 p-4">
                <p className="text-sm font-medium text-slate-900">
                  {row.feature}
                </p>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2">
                    <p className="font-semibold text-slate-500 uppercase">
                      Free
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1.5 font-medium text-slate-700">
                      {row.freeIncluded ? (
                        <Check
                          className="size-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                      ) : (
                        <Minus
                          className="size-3.5 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                      )}
                      <span>{row.freeValue}</span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-indigo-200/70 bg-indigo-50/50 px-3 py-2">
                    <p className="font-semibold text-indigo-700 uppercase">
                      Pro
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1.5 font-medium text-slate-950">
                      <Check
                        className="size-3.5 shrink-0 text-indigo-600"
                        aria-hidden="true"
                      />
                      <span>{row.proValue}</span>
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tablet & Desktop Comparison Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 uppercase">
                  <th className="py-3 pr-4 pl-6">Capability</th>
                  <th className="py-3 pr-4 whitespace-nowrap">Free</th>
                  <th className="py-3 pr-6 whitespace-nowrap text-indigo-700">
                    Pro
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/50">
                    <td className="py-3.5 pr-4 pl-6 font-medium text-slate-900">
                      {row.feature}
                    </td>
                    <td className="py-3.5 pr-4 whitespace-nowrap text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        {row.freeIncluded ? (
                          <Check
                            className="size-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                        ) : (
                          <Minus
                            className="size-3.5 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                        )}
                        {row.freeValue}
                      </span>
                    </td>
                    <td className="py-3.5 pr-6 font-medium whitespace-nowrap text-slate-950">
                      <span className="inline-flex items-center gap-1.5">
                        <Check
                          className="size-3.5 shrink-0 text-indigo-600"
                          aria-hidden="true"
                        />
                        {row.proValue}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
