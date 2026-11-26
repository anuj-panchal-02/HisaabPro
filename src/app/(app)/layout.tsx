import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { getBusinessBillingContext } from "@/lib/queries/billing";
import { requireBusiness } from "@/lib/workspace";

async function AuthenticatedAppShell({ children }: { children: ReactNode }) {
  const business = await requireBusiness();
  const billing = await getBusinessBillingContext(business.id);
  return (
    <AppShell business={business} planTier={billing.effectiveTier}>
      {children}
    </AppShell>
  );
}

function AppShellFallback() {
  return (
    <div className="flex min-h-screen bg-slate-50">
      <div className="hidden w-64 shrink-0 border-r border-slate-200/80 bg-white md:block" />
      <div className="flex-1">
        <div className="h-16 border-b border-slate-200/80 bg-white" />
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200/70" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-xl border border-slate-200/80 bg-white"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AppShellFallback />}>
      <AuthenticatedAppShell>{children}</AuthenticatedAppShell>
    </Suspense>
  );
}
