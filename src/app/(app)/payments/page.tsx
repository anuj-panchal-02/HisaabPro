import type { Metadata } from "next";
import { PaymentsLedgerClient } from "@/components/payments/payments-ledger-client";
import { listPayableInvoices, listPayments } from "@/lib/queries/payments";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Payments | HisaabPro",
  description:
    "Record invoice payments, track references, and manage payment reversals.",
};

export default async function PaymentsPage() {
  const business = await requireBusiness();

  const [payments, payableInvoices] = await Promise.all([
    listPayments(business.id),
    listPayableInvoices(business.id),
  ]);

  return (
    <PaymentsLedgerClient
      payments={payments}
      payableInvoices={payableInvoices}
    />
  );
}
