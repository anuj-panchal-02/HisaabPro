import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicInvoiceView } from "@/components/invoices/public-invoice-view";
import { getPublicInvoiceByToken } from "@/lib/queries/public-invoice";

export const metadata: Metadata = {
  title: "Shared Invoice | HisaabPro",
  description: "Read-only shared GST invoice view.",
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * Public unauthenticated read-only shared invoice route (`/i/[token]`).
 */
export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invoice = await getPublicInvoiceByToken(token);

  if (!invoice) {
    notFound();
  }

  return <PublicInvoiceView params={params} initialInvoice={invoice} />;
}
