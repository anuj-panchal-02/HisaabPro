import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { InvoiceBuilder } from "@/components/invoices/invoice-builder";
import { canUseSignature, shouldShowBranding } from "@/lib/billing/entitlements";
import { getBusinessPlanTier } from "@/lib/queries/billing";
import {
  getInvoiceBuilderContext,
  getInvoiceDetail,
} from "@/lib/queries/invoices";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Edit Invoice | HisaabPro",
  description:
    "Edit draft invoice line items, GST rates, and customer billing details.",
};

export default async function EditInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const business = await requireBusiness();
  const { id } = await params;

  const [detail, builderContext, planTier] = await Promise.all([
    getInvoiceDetail(business.id, id),
    getInvoiceBuilderContext(business.id),
    getBusinessPlanTier(business.id),
  ]);

  if (!detail) {
    notFound();
  }

  if (detail.invoice.status !== "draft") {
    redirect(`/invoices/${id}`);
  }

  // Ensure an archived customer already linked to this draft remains selectable
  const customers =
    detail.customer &&
    !builderContext.customers.some((c) => c.id === detail.customer?.id)
      ? [detail.customer, ...builderContext.customers]
      : builderContext.customers;

  return (
    <InvoiceBuilder
      business={business}
      customers={customers}
      settings={builderContext.settings}
      initialInvoice={detail.invoice}
      initialItems={detail.items}
      signatureUnlocked={canUseSignature(planTier)}
      showBranding={shouldShowBranding(planTier)}
    />
  );
}
