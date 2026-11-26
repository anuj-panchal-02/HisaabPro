import { Suspense } from "react";
import type { Metadata } from "next";
import { ReportsClient } from "@/components/reports/reports-client";
import { canExportCsv } from "@/lib/billing/entitlements";
import { getTodayIstDate } from "@/lib/billing/status";
import { getBusinessBillingContext } from "@/lib/queries/billing";
import {
  getReportsData,
  isDateRangePreset,
  isReportType,
  resolveDateRange,
  type DateRangePreset,
  type ReportType,
} from "@/lib/queries/reports";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Reports | HisaabPro",
  description:
    "Analyze INR revenue, invoice statuses, and customer billing with CSV exports.",
};

function ReportsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-36 animate-pulse rounded-md bg-slate-200/80" />
          <div className="h-4 w-80 animate-pulse rounded-md bg-slate-200/60" />
        </div>
        <div className="h-9 w-40 animate-pulse rounded-lg bg-slate-200/80" />
      </div>

      <div className="h-16 animate-pulse rounded-xl border border-slate-200/80 bg-white" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-xl border border-slate-200/80 bg-white"
          />
        ))}
      </div>

      <div className="h-[360px] animate-pulse rounded-xl border border-slate-200/80 bg-white" />
    </div>
  );
}

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    tab?: string;
  }>;
}) {
  const business = await requireBusiness();
  const resolved = await searchParams;

  const todayIst = getTodayIstDate();
  const initialTab: ReportType =
    resolved.tab && isReportType(resolved.tab) ? resolved.tab : "revenue";

  let activePreset: DateRangePreset =
    resolved.preset && isDateRangePreset(resolved.preset)
      ? resolved.preset
      : "this_month";

  let range: { from: string; to: string };
  try {
    range = resolveDateRange(
      activePreset,
      todayIst,
      resolved.from,
      resolved.to,
    );
  } catch {
    activePreset = "this_month";
    range = resolveDateRange("this_month", todayIst);
  }

  const [data, billing] = await Promise.all([
    getReportsData(business.id, range, todayIst),
    getBusinessBillingContext(business.id),
  ]);

  return (
    <ReportsClient
      key={`${activePreset}-${range.from}-${range.to}`}
      businessName={business.business_name}
      preset={activePreset}
      initialTab={initialTab}
      data={data}
      canExport={canExportCsv(billing.effectiveTier)}
    />
  );
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    tab?: string;
  }>;
}) {
  return (
    <Suspense fallback={<ReportsSkeleton />}>
      <ReportsContent searchParams={searchParams} />
    </Suspense>
  );
}
