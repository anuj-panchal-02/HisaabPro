import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicInvoiceView } from "@/components/invoices/public-invoice-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Shared Invoice | HisaabPro",
  description: "Read-only shared GST invoice view.",
  robots: {
    index: false,
    follow: false,
  },
};

function PublicInvoiceSkeleton() {
  return (
    <div className="min-h-screen bg-muted/35 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-[560px] rounded-xl border border-border bg-card lg:col-span-8" />
          <Skeleton className="h-64 rounded-xl border border-border bg-card lg:col-span-4" />
        </div>
      </div>
    </div>
  );
}

/**
 * Public unauthenticated read-only shared invoice route (`/i/[token]`).
 */
export default function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<PublicInvoiceSkeleton />}>
      <PublicInvoiceView params={params} />
    </Suspense>
  );
}
