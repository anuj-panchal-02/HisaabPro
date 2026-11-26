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

const FEATURE_HIGHLIGHTS = [
  {
    title: "60-second GST invoices",
    description:
      "Compute exact integer-paise CGST, SGST, and IGST totals with automatic sequential numbering and immutable customer snapshots.",
    icon: IndianRupee,
  },
  {
    title: "Deterministic INR PDFs",
    description:
      "Generate crisp A4 invoices with native ₹ rendering, itemized tax summaries, business logo, and UPI or bank payment instructions.",
    icon: FileText,
  },
  {
    title: "WhatsApp click-to-chat reminders",
    description:
      "Share public read-only invoice links and send pre-filled payment follow-ups in one tap with an auditable reminder log.",
    icon: MessageCircle,
  },
] as const;

const WORKFLOW_BULLETS = [
  "Exact bigint paise math with Indian numbering (₹1,23,456.00)",
  "Real-time IST overdue tracking, partial payments & reversal audit trail",
  "Multi-tenant workspace isolation backed by Postgres Row-Level Security",
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-950">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <ReceiptIndianRupee className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-slate-950">
              HisaabPro
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="flex items-center gap-2 sm:gap-3"
          >
            <Link
              href="/dashboard"
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 sm:inline-flex"
            >
              Dashboard
            </Link>
            <Link
              href="/login"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-500"
            >
              Get started free
              <ArrowRight className="size-4" />
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden bg-slate-950 py-20 text-slate-100 sm:py-28">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(79,70,229,0.28),transparent_55%)]"
          />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium tracking-wide text-indigo-300 uppercase">
                <ShieldCheck className="size-3.5" />
                Built for Indian businesses
              </p>
              <h1 className="mt-6 text-4xl leading-tight font-semibold tracking-tight text-white sm:text-5xl">
                WhatsApp-first invoicing &amp; GST billing for Indian freelancers and small businesses.
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Create GST-ready INR invoices in under 60 seconds, download crisp A4 PDFs, record partial or full payments, and follow up on WhatsApp without spreadsheet bloat.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/register"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-6 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-500"
                >
                  Get started free
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/70 px-6 text-sm font-medium text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-900"
                >
                  Sign in
                </Link>
              </div>

              <ul className="mt-10 grid gap-2.5 text-sm text-slate-300 sm:grid-cols-1">
                {WORKFLOW_BULLETS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-indigo-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
              Focused billing workflow
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              Everything required to bill and collect faster in INR
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {FEATURE_HIGHLIGHTS.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
                >
                  <div>
                    <span className="inline-flex size-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                      <Icon className="size-5" />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-slate-950">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {feature.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>
            HisaabPro — WhatsApp-first GST invoicing &amp; payment ledger for India.
          </p>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-slate-900">
              Sign in
            </Link>
            <Link href="/register" className="hover:text-slate-900">
              Create account
            </Link>
            <Link href="/dashboard" className="hover:text-slate-900">
              Workspace
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
