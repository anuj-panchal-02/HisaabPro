import { CheckCircle2, FileText, MessageCircle, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

const PREVIEW_ITEMS = [
  {
    name: "Brand Identity & UI Retainer",
    hsn: "998314",
    qty: "1",
    rate: "₹15,000.00",
    amount: "₹15,000.00",
  },
  {
    name: "GST Template & Setup Fee",
    hsn: "998313",
    qty: "1",
    rate: "₹5,000.00",
    amount: "₹5,000.00",
  },
] as const;

/**
 * Static visual GST invoice and WhatsApp collection preview rendered in the landing hero.
 */
export function LandingInvoicePreview() {
  return (
    <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
      <div
        aria-hidden="true"
        className="absolute -inset-3 -z-10 rounded-3xl bg-gradient-to-br from-primary/10 via-muted/60 to-emerald-500/10 blur-xl"
      />

      <Card className="gap-0 overflow-hidden border-border/90 bg-card py-0 shadow-md">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-4">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold tracking-tight text-foreground">
                INV-2026-042
              </span>
              <Badge variant="warning">Balance Due</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Issued 26 Nov 2026 · Due 03 Dec 2026 (IST)
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground">
            <FileText className="size-3.5 text-primary" aria-hidden="true" />
            A4 Tax Invoice
          </div>
        </CardHeader>

        <CardContent className="space-y-5 p-5">
          {/* Seller & Buyer Snapshot */}
          <div className="grid gap-3 rounded-lg border border-border/80 bg-muted/25 p-3.5 text-xs sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <p className="font-medium tracking-wide text-muted-foreground uppercase">
                From
              </p>
              <p className="font-semibold text-foreground">
                Kaveri Design Studio
              </p>
              <p className="font-mono text-[11px] text-muted-foreground">
                GSTIN 27AABCK8910M1Z2
              </p>
            </div>
            <div className="min-w-0 space-y-1">
              <p className="font-medium tracking-wide text-muted-foreground uppercase">
                Bill To
              </p>
              <p className="font-semibold text-foreground">
                Mehta Electronics Pvt Ltd
              </p>
              <p className="font-mono text-[11px] text-muted-foreground">
                Maharashtra (Intra-state CGST+SGST)
              </p>
            </div>
          </div>

          {/* Line Items */}
          <div className="overflow-hidden rounded-lg border border-border/80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Item / SAC</th>
                  <th className="px-3 py-2 text-right font-medium">Qty</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-background">
                {PREVIEW_ITEMS.map((item) => (
                  <tr key={item.name}>
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-foreground">{item.name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        SAC {item.hsn} · 18% GST
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                      {item.qty}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-medium tabular-nums text-foreground">
                      {item.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tax & Balance Summary */}
          <div className="space-y-2 border-t border-border pt-4 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Taxable Subtotal</span>
              <span className="font-mono tabular-nums text-foreground">
                ₹20,000.00
              </span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>CGST (9%) + SGST (9%)</span>
              <span className="font-mono tabular-nums text-foreground">
                ₹3,600.00
              </span>
            </div>
            <div className="flex items-center justify-between text-emerald-700">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Partial Payment Recorded (UPI)
              </span>
              <span className="font-mono font-medium tabular-nums">
                - ₹10,000.00
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-dashed border-border pt-2.5 text-sm font-semibold text-foreground">
              <span>Balance Payable</span>
              <span className="font-mono text-base tabular-nums text-primary">
                ₹13,600.00
              </span>
            </div>
          </div>

          {/* WhatsApp Reminder Footer Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-emerald-900">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
                <MessageCircle className="size-3.5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold">WhatsApp Reminder Ready</p>
                <p className="text-[11px] text-emerald-800">
                  Pre-filled ₹13,600.00 follow-up + read-only invoice link
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Logged
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
