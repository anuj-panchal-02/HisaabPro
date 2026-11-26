import { Suspense } from "react";
import type { Metadata } from "next";
import {
  SettingsTabs,
  type SettingsTabId,
} from "@/components/settings/settings-tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { getBusinessBillingContext } from "@/lib/queries/billing";
import {
  getAuthenticatedUserEmail,
  getBusinessSettings,
} from "@/lib/queries/settings";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Settings | HisaabPro",
  description:
    "Manage business profile, invoice defaults, GST preferences, payment details, billing, and account security.",
};

const VALID_TABS = new Set<SettingsTabId>([
  "profile",
  "invoice",
  "tax",
  "payment",
  "billing",
  "account",
]);

function resolveSettingsTab(tab?: string): SettingsTabId {
  if (tab && VALID_TABS.has(tab as SettingsTabId)) {
    return tab as SettingsTabId;
  }
  return "profile";
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-12 rounded-xl border border-border" />
      <Skeleton className="h-[460px] rounded-xl border border-border" />
    </div>
  );
}

async function SettingsContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; checkout?: string }>;
}) {
  const business = await requireBusiness();
  const [settings, userEmail, billingContext, resolved] = await Promise.all([
    getBusinessSettings(business.id),
    getAuthenticatedUserEmail(),
    getBusinessBillingContext(business.id),
    searchParams,
  ]);

  return (
    <SettingsTabs
      business={business}
      settings={settings}
      userEmail={userEmail}
      billingContext={billingContext}
      checkoutStatus={resolved.checkout ?? null}
      initialTab={resolveSettingsTab(resolved.tab)}
    />
  );
}

export default function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; checkout?: string }>;
}) {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent searchParams={searchParams} />
    </Suspense>
  );
}
