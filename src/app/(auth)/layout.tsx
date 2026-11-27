import type { ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, ReceiptIndianRupee, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const HIGHLIGHTS = [
  "Create GST-ready INR invoices in under 60 seconds",
  "Download crisp A4 PDFs and share via WhatsApp click-to-chat",
  "Track full or partial payments with real-time IST overdue status",
] as const;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background text-foreground lg:grid-cols-[440px_1fr]">
      <aside className="hidden flex-col justify-between border-r border-border bg-muted/35 p-10 lg:flex">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <ReceiptIndianRupee className="size-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-foreground">
              HisaabPro
            </span>
          </Link>

          <div className="mt-12 space-y-4">
            <Badge variant="secondary" className="gap-1.5 px-2.5 py-1 text-xs">
              <ShieldCheck
                className="size-3.5 text-primary"
                aria-hidden="true"
              />
              Built for Indian businesses
            </Badge>
            <h1 className="text-3xl leading-tight font-semibold tracking-tight text-foreground">
              Invoicing, GST, and WhatsApp collections without the bloat.
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Replace scattered spreadsheets and manual follow-ups with exact
              INR billing and instant read-only invoice links.
            </p>
          </div>

          <ul className="mt-10 space-y-3.5 text-sm text-foreground/90">
            {HIGHLIGHTS.map((item) => (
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

        <div className="space-y-3 border-t border-border pt-6">
          <div className="rounded-lg border border-border bg-card p-3.5 text-xs">
            <p className="font-semibold text-foreground">
              Start free — up to 10 GST invoices/month
            </p>
            <p className="mt-1 text-muted-foreground">
              No card required. Upgrade to Pro (₹499/mo) anytime for unlimited
              billing and CSV exports.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Encrypted workspace isolation keeps your invoices, GST records, and
            customer data private.
          </p>
        </div>
      </aside>

      <main className="flex flex-col items-center justify-center bg-background px-4 py-10 sm:px-8">
        <div className="mb-6 flex items-center justify-center lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <ReceiptIndianRupee className="size-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-foreground">
              HisaabPro
            </span>
          </Link>
        </div>

        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
