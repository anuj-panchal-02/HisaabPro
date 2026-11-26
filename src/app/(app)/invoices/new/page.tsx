import { InvoiceBuilder } from "@/components/invoices/invoice-builder";
import { getInvoiceBuilderContext } from "@/lib/queries/invoices";
import { requireBusiness } from "@/lib/workspace";

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams?: Promise<{ customerId?: string }>;
}) {
  const [business, resolvedSearchParams] = await Promise.all([
    requireBusiness(),
    searchParams ?? Promise.resolve<{ customerId?: string }>({}),
  ]);
  const { customers, settings } = await getInvoiceBuilderContext(business.id);

  return (
    <InvoiceBuilder
      business={business}
      customers={customers}
      settings={settings}
      initialCustomerId={resolvedSearchParams.customerId}
    />
  );
}
