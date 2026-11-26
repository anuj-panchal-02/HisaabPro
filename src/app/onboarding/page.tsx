import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, ReceiptIndianRupee } from "lucide-react";
import { signOut } from "@/actions/auth";
import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { Button } from "@/components/ui/button";
import { sanitizeRedirectPath } from "@/lib/schemas/auth";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Business Onboarding | HisaabPro",
  description: "Set up your business profile to start creating GST-ready INR invoices.",
};

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { redirectTo } = await searchParams;
  const safeRedirectTo = sanitizeRedirectPath(redirectTo, "/dashboard");

  const existingBusiness = await getCurrentBusiness();
  if (existingBusiness) {
    redirect(safeRedirectTo);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <ReceiptIndianRupee className="size-4" />
            </span>
            <span className="text-base font-semibold tracking-tight text-slate-950">
              HisaabPro
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {user.email ? (
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {user.email}
              </span>
            ) : null}
            <form action={signOut}>
              <Button type="submit" variant="ghost" size="sm" className="text-slate-600">
                <LogOut className="size-3.5" />
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 space-y-1.5">
          <p className="text-xs font-medium tracking-wider text-indigo-600 uppercase">
            Workspace setup
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Tell us about your business
          </h1>
          <p className="text-sm text-muted-foreground">
            One quick step before your dashboard — takes less than a minute.
          </p>
        </div>

        <OnboardingForm defaultEmail={user.email ?? ""} redirectTo={safeRedirectTo} />
      </main>
    </div>
  );
}

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 px-4 py-12">
          <div className="mx-auto h-[580px] max-w-3xl animate-pulse rounded-xl border border-slate-200/80 bg-white shadow-sm" />
        </div>
      }
    >
      <OnboardingContent searchParams={searchParams} />
    </Suspense>
  );
}
