import type { Metadata } from "next";
import { InvoiceBuilder } from "@/components/invoices/invoice-builder";
import { canUseSignature, shouldShowBranding } from "@/lib/billing/entitlements";
import { getBusinessPlanTier } from "@/lib/queries/billing";
import { getInvoiceBuilderContext } from "@/lib/queries/invoices";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Create Invoice | HisaabPro",
  description:
    "Build a GST-compliant invoice with live preview and Indian rupee totals.",
};

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams?: Promise<{ customerId?: string }>;
}) {
  const [business, resolvedSearchParams] = await Promise.all([
    requireBusiness(),
    searchParams ?? Promise.resolve<{ customerId?: string }>({}),
  ]);
  const [{ customers, settings }, planTier] = await Promise.all([
    getInvoiceBuilderContext(business.id),
    getBusinessPlanTier(business.id),
  ]);

  return (
    <InvoiceBuilder
      business={business}
      customers={customers}
      settings={settings}
      initialCustomerId={resolvedSearchParams.customerId}
      signatureUnlocked={canUseSignature(planTier)}
      showBranding={shouldShowBranding(planTier)}
    />
  );
}
