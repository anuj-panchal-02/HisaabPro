import { InvoiceBuilder } from "@/components/invoices/invoice-builder";
import { getInvoiceBuilderContext } from "@/lib/queries/invoices";
import { requireBusiness } from "@/lib/workspace";

export default async function NewInvoicePage() {
  const business = await requireBusiness();
  const { customers, settings } = await getInvoiceBuilderContext(business.id);

  return (
    <InvoiceBuilder
      business={business}
      customers={customers}
      settings={settings}
    />
  );
}
