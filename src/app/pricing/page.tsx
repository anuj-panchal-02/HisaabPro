import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ReceiptIndianRupee } from "lucide-react";
import { PricingCards } from "@/components/billing/pricing-cards";
import { buttonVariants } from "@/components/ui/button";
import { getBusinessBillingContext } from "@/lib/queries/billing";
import { cn } from "@/lib/utils";
import { getWorkspaceStatus } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Pricing | HisaabPro",
  description:
    "Simple INR pricing for Indian freelancers and small businesses. Start free and upgrade to Pro for unlimited invoicing, CSV exports, and white-label PDFs.",
};

function PricingSkeleton() {
  return (
    <div className="space-y-10">
      <div className="mx-auto h-11 w-80 animate-pulse rounded-xl bg-slate-200/80" />
      <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-2">
        <div className="h-[420px] animate-pulse rounded-xl border border-slate-200/80 bg-white" />
        <div className="h-[420px] animate-pulse rounded-xl border border-slate-200/80 bg-white" />
      </div>
    </div>
  );
}

async function PricingContent({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const [{ isAuthenticated, business }, resolved] = await Promise.all([
    getWorkspaceStatus(),
    searchParams,
  ]);
  const checkoutCancelled = resolved.checkout === "cancelled";

  if (!business) {
    const onboardingRequired = isAuthenticated;

    return (
      <>
        <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
                <ReceiptIndianRupee className="size-5" />
              </span>
              <span className="text-lg font-semibold tracking-tight text-slate-950">
                HisaabPro
              </span>
            </Link>

            <nav aria-label="Pricing navigation" className="flex items-center gap-2.5">
              {onboardingRequired ? (
                <Link
                  href="/onboarding?redirectTo=/pricing"
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "bg-indigo-600 text-white hover:bg-indigo-700",
                  )}
                >
                  Finish setup
                </Link>
              ) : (
                <>
                  <Link
                    href="/login?redirectTo=/pricing"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "bg-white",
                    )}
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register?redirectTo=/pricing"
                    className={cn(
                      buttonVariants({ size: "sm" }),
                      "bg-indigo-600 text-white hover:bg-indigo-700",
                    )}
                  >
                    Get started free
                  </Link>
                </>
              )}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
              Transparent INR Pricing
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Start free, upgrade when you scale
            </h1>
            <p className="mt-3 text-sm text-slate-600 sm:text-base">
              GST-ready invoicing and WhatsApp payment reminders built for
              Indian freelancers and small businesses.
            </p>
          </div>

          <PricingCards
            isAuthenticated={isAuthenticated}
            onboardingRequired={onboardingRequired}
            effectiveTier="free"
            checkoutCancelled={checkoutCancelled}
          />
        </main>
      </>
    );
  }

  const billing = await getBusinessBillingContext(business.id);
  const subscription = billing.subscription;
  const hasActiveOrPastDueSubscription = Boolean(
    subscription?.stripe_subscription_id &&
      (subscription.status === "active" ||
        subscription.status === "trialing" ||
        subscription.status === "past_due"),
  );

  return (
    <>
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <ReceiptIndianRupee className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-slate-950">
              HisaabPro
            </span>
          </Link>

          <nav aria-label="Workspace navigation" className="flex items-center gap-2.5">
            <Link
              href="/dashboard"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "bg-white",
              )}
            >
              <ArrowLeft className="size-3.5" />
              Dashboard
            </Link>
            <Link
              href="/settings?tab=billing"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "bg-white",
              )}
            >
              Billing Settings
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Workspace Plan · {business.business_name}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Upgrade to HisaabPro Pro
          </h1>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            Unlock unlimited finalized invoices, unlimited customers, CSV
            exports for GST filing, and white-label invoice links.
          </p>
        </div>

        <PricingCards
          isAuthenticated={true}
          effectiveTier={billing.effectiveTier}
          isWarningPastDue={billing.isWarningPastDue}
          hasActiveOrPastDueSubscription={hasActiveOrPastDueSubscription}
          hasStripeCustomer={Boolean(subscription?.stripe_customer_id)}
          currentBillingInterval={subscription?.billing_interval ?? null}
          checkoutCancelled={checkoutCancelled}
        />
      </main>
    </>
  );
}

export default function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <PricingSkeleton />
          </div>
        }
      >
        <PricingContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
