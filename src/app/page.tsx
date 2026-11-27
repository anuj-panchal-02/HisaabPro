import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  IndianRupee,
  MessageCircle,
  ReceiptIndianRupee,
  ShieldCheck,
} from "lucide-react";
import { LandingInvoicePreview } from "@/components/marketing/landing-invoice-preview";
import { LandingPricingSection } from "@/components/marketing/landing-pricing";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "HisaabPro — WhatsApp-First GST Invoicing & Payment Ledger",
  description:
    "Create GST-compliant invoices in under 60 seconds, share payment links on WhatsApp, and track receivables in INR.",
};

const HERO_PILLARS = [
  "Exact bigint paise math with Indian numbering (₹1,23,456.00)",
  "Real-time IST overdue tracking, partial payments & reversal audit trail",
  "Workspace isolation backed by Postgres Row-Level Security",
] as const;

const PROOF_METRICS = [
  {
    value: "< 60s",
    label: "Draft to finalized GST PDF",
  },
  {
    value: "₹0",
    label: "Free up to 10 invoices / month",
  },
  {
    value: "100%",
    label: "Integer-paise tax & balance accuracy",
  },
  {
    value: "1-tap",
    label: "WhatsApp link + payment follow-ups",
  },
] as const;

const FEATURE_HIGHLIGHTS = [
  {
    step: "01",
    title: "60-second GST invoices",
    description:
      "Compute exact integer-paise CGST, SGST, and IGST totals with automatic sequential numbering and immutable customer snapshots.",
    icon: IndianRupee,
  },
  {
    step: "02",
    title: "Deterministic INR PDFs",
    description:
      "Generate crisp A4 invoices with native ₹ rendering, itemized tax summaries, business logo, and UPI or bank payment instructions.",
    icon: FileText,
  },
  {
    step: "03",
    title: "WhatsApp click-to-chat reminders",
    description:
      "Share public read-only invoice links and send pre-filled payment follow-ups in one tap with an auditable reminder log.",
    icon: MessageCircle,
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="inline-flex shrink-0 items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <ReceiptIndianRupee className="size-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-foreground">
              HisaabPro
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="flex items-center gap-1.5 sm:gap-2.5"
          >
            <a
              href="#workflow"
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
            >
              Workflow
            </a>
            <Link
              href="/pricing"
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
            >
              Pricing
            </Link>
            <Link
              href="/dashboard"
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
            >
              Dashboard
            </Link>
            <Link
              href="/login"
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "h-9 px-3.5",
              )}
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "h-9 px-3.5 shadow-xs sm:px-4",
              )}
            >
              <span>Get started free</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Split Editorial Hero */}
        <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-background via-background to-muted/30 py-14 sm:py-20 lg:py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
            <div className="min-w-0 lg:col-span-6">
              <Badge variant="secondary" className="gap-1.5 px-3 py-1 text-xs">
                <ShieldCheck
                  className="size-3.5 text-primary"
                  aria-hidden="true"
                />
                Built for Indian businesses
              </Badge>

              <h1 className="mt-5 text-3xl leading-tight font-semibold tracking-tight text-foreground sm:text-5xl sm:leading-[1.12]">
                WhatsApp-first invoicing &amp; GST billing for India.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Create GST-ready INR invoices in under 60 seconds, download
                crisp A4 PDFs, record partial or full payments, and follow up on
                WhatsApp without spreadsheet bloat.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/register"
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "h-11 px-6 shadow-xs",
                  )}
                >
                  Start free — 10 invoices/mo
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/pricing"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-11 bg-card px-6",
                  )}
                >
                  View INR pricing
                </Link>
              </div>

              <ul className="mt-8 space-y-2.5 text-sm text-muted-foreground">
                {HERO_PILLARS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <LandingInvoicePreview />
            </div>
          </div>
        </section>

        {/* Swiss Proof & Accounting Rigor Strip */}
        <section
          aria-label="Key product highlights"
          className="border-b border-border bg-card"
        >
          <div className="mx-auto grid max-w-6xl divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            {PROOF_METRICS.map((metric) => (
              <div
                key={metric.label}
                className="px-4 py-6 sm:px-6 lg:px-8 lg:py-7"
              >
                <p className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {metric.value}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {metric.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Focused 3-Step Billing Workflow */}
        <section
          id="workflow"
          aria-labelledby="workflow-heading"
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Focused billing workflow
            </p>
            <h2
              id="workflow-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Everything required to bill and collect faster in INR
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Built around the three daily actions freelancers and SMB owners
              actually run: finalize tax-accurate invoices, share clean PDFs,
              and track balances until paid.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {FEATURE_HIGHLIGHTS.map((feature) => {
              const Icon = feature.icon;
              return (
                <Card
                  key={feature.title}
                  className="border-border bg-card py-0 transition-shadow duration-200 hover:shadow-md"
                >
                  <CardContent className="flex h-full flex-col justify-between p-6">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="font-mono text-xs font-medium text-muted-foreground">
                          {feature.step}
                        </span>
                      </div>
                      <h3 className="mt-5 text-base font-semibold text-foreground">
                        {feature.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {feature.description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Integrated Free vs Pro Pricing Section */}
        <LandingPricingSection />

        {/* Closing Conversion Band */}
        <section className="border-t border-border bg-background py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Card className="border-border bg-muted/30 py-0">
              <CardContent className="flex flex-col items-start justify-between gap-6 p-6 sm:p-8 lg:flex-row lg:items-center">
                <div className="max-w-xl space-y-1.5">
                  <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                    Ready to issue your next GST invoice cleanly?
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Set up your business profile once and send itemized INR
                    invoices with WhatsApp follow-ups in minutes.
                  </p>
                </div>
                <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                  <Link
                    href="/register"
                    className={cn(
                      buttonVariants({ variant: "default", size: "lg" }),
                      "h-11 px-6 shadow-xs",
                    )}
                  >
                    Create free workspace
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/login"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "lg" }),
                      "h-11 bg-card px-5",
                    )}
                  >
                    Sign in
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>
            HisaabPro — WhatsApp-first GST invoicing &amp; payment ledger for
            India.
          </p>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-5">
            <Link
              href="/pricing"
              className="transition-colors hover:text-foreground"
            >
              Pricing
            </Link>
            <Link
              href="/login"
              className="transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="transition-colors hover:text-foreground"
            >
              Create account
            </Link>
            <Link
              href="/dashboard"
              className="transition-colors hover:text-foreground"
            >
              Workspace
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
