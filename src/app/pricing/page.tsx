import { Suspense } from "react";
import type { Metadata } from "next";
import { PricingCards } from "@/components/billing/pricing-cards";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/marketing/public-site-chrome";
import { getBusinessBillingContext } from "@/lib/queries/billing";
import { getWorkspaceStatus } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Pricing | HisaabPro",
  description:
    "Simple INR pricing for Indian freelancers and small businesses. Start free and upgrade to Pro for unlimited invoicing, CSV exports, and white-label PDFs.",
};

function PricingSkeleton() {
  return (
    <div className="space-y-10">
      <div className="mx-auto h-11 w-full max-w-xs animate-pulse rounded-xl bg-muted" />
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
        <div className="h-[420px] animate-pulse rounded-xl border border-border bg-card" />
        <div className="h-[420px] animate-pulse rounded-xl border border-border bg-card" />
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
        <PublicSiteHeader
          isAuthenticated={isAuthenticated}
          hasBusiness={false}
          redirectTo="/pricing"
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Transparent INR Pricing
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Start free, upgrade when you scale
            </h1>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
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

        <PublicSiteFooter isAuthenticated={isAuthenticated} hasBusiness={false} />
      </>
    );
  }

  const billing = await getBusinessBillingContext(business.id);
  const subscription = billing.subscription;
  const hasActiveOrPastDueSubscription = Boolean(
    subscription?.razorpay_subscription_id &&
      (subscription.status === "active" ||
        subscription.status === "trialing" ||
        subscription.status === "past_due"),
  );

  return (
    <>
      <PublicSiteHeader
        isAuthenticated={true}
        hasBusiness={true}
        redirectTo="/pricing"
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            Workspace Plan · {business.business_name}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Upgrade to HisaabPro Pro
          </h1>
          <p className="mt-3 text-sm text-muted-foreground sm:text-base">
            Unlock unlimited finalized invoices, unlimited customers, CSV
            exports for GST filing, and white-label invoice links.
          </p>
        </div>

        <PricingCards
          isAuthenticated={true}
          effectiveTier={billing.effectiveTier}
          isWarningPastDue={billing.isWarningPastDue}
          hasActiveOrPastDueSubscription={hasActiveOrPastDueSubscription}
          hasBillingProfile={Boolean(
            subscription?.razorpay_customer_id ||
              subscription?.razorpay_subscription_id,
          )}
          currentBillingInterval={subscription?.billing_interval ?? null}
          checkoutCancelled={checkoutCancelled}
        />
      </main>

      <PublicSiteFooter isAuthenticated={true} hasBusiness={true} />
    </>
  );
}

export default function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-muted/30 text-foreground">
      <Suspense
        fallback={
          <>
            <PublicSiteHeader
              isAuthenticated={false}
              hasBusiness={false}
              redirectTo="/pricing"
            />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-16 sm:px-6 lg:px-8">
              <PricingSkeleton />
            </main>
            <PublicSiteFooter isAuthenticated={false} hasBusiness={false} />
          </>
        }
      >
        <PricingContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
