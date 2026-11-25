import { cn } from "@/lib/utils";
import type { EffectiveInvoiceStatus } from "@/types/database";

const STATUS_STYLES: Record<
  EffectiveInvoiceStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  draft: {
    label: "Draft",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
    dotClass: "bg-slate-400",
  },
  sent: {
    label: "Sent",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
    dotClass: "bg-blue-500",
  },
  partially_paid: {
    label: "Partially Paid",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    dotClass: "bg-amber-500",
  },
  paid: {
    label: "Paid",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dotClass: "bg-emerald-500",
  },
  overdue: {
    label: "Overdue",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    dotClass: "bg-rose-500",
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "border-zinc-200 bg-zinc-100 text-zinc-500",
    dotClass: "bg-zinc-400",
  },
};

export interface StatusBadgeProps {
  status: EffectiveInvoiceStatus;
  className?: string;
}

/**
 * Displays a semantic status pill for an invoice's effective status.
 */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = STATUS_STYLES[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        config.badgeClass,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 rounded-full", config.dotClass)}
      />
      {config.label}
    </span>
  );
}
