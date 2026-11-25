import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerListClient } from "@/components/customers/customer-list-client";
import { getCustomersWithMetrics } from "@/lib/queries/customers";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Customers | HisaabPro",
  description: "Manage billing contacts, GSTIN details, and customer receivable ledgers.",
};

function CustomersSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-40 animate-pulse rounded-md bg-slate-200/80" />
          <div className="h-4 w-72 animate-pulse rounded-md bg-slate-200/60" />
        </div>
        <div className="h-8 w-32 animate-pulse rounded-lg bg-slate-200/80" />
      </div>

      <div className="h-80 animate-pulse rounded-xl border border-slate-200/80 bg-white" />
    </div>
  );
}

async function CustomersContent() {
  const business = await requireBusiness();
  const customers = await getCustomersWithMetrics(business.id);
  return <CustomerListClient customers={customers} />;
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<CustomersSkeleton />}>
      <CustomersContent />
    </Suspense>
  );
}
