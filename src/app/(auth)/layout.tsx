import type { ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, ReceiptIndianRupee } from "lucide-react";

const HIGHLIGHTS = [
  "Create GST-ready INR invoices in under 60 seconds",
  "Download crisp PDFs and share via WhatsApp click-to-chat",
  "Track full or partial payments with real-time overdue status",
] as const;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[440px_1fr]">
      <aside className="hidden flex-col justify-between bg-slate-950 p-10 text-slate-100 lg:flex">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <ReceiptIndianRupee className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-white">
              HisaabPro
            </span>
          </Link>

          <div className="mt-14 space-y-4">
            <p className="text-xs font-medium tracking-wider text-indigo-400 uppercase">
              Built for Indian businesses
            </p>
            <h1 className="text-3xl leading-tight font-semibold tracking-tight text-white">
              Invoicing, GST, and WhatsApp collections without the bloat.
            </h1>
            <p className="text-sm leading-relaxed text-slate-400">
              Replace scattered spreadsheets and manual follow-ups with accurate INR billing and instant customer links.
            </p>
          </div>

          <ul className="mt-10 space-y-3.5 text-sm text-slate-300">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-indigo-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-slate-500">
          Multi-tenant workspace isolation powered by Supabase Auth &amp; Row Level Security.
        </p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="mb-6 flex items-center justify-center lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <ReceiptIndianRupee className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-slate-950">
              HisaabPro
            </span>
          </Link>
        </div>

        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
