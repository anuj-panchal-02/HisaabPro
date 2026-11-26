import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerListClient } from "@/components/customers/customer-list-client";
import { Skeleton } from "@/components/ui/skeleton";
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
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>

      <Skeleton className="h-80 rounded-xl border border-border bg-card" />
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
