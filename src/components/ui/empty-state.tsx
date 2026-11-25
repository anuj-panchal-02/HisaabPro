import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable calm empty-state container for new accounts or empty lists.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center",
        compact ? "px-4 py-8" : "px-6 py-12 sm:px-10",
        className,
      )}
    >
      {icon ? (
        <div
          className={cn(
            "mb-3 flex items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200/80",
            compact ? "size-10" : "size-12",
          )}
        >
          {icon}
        </div>
      ) : null}

      <h3
        className={cn(
          "font-semibold tracking-tight text-slate-900",
          compact ? "text-sm" : "text-base sm:text-lg",
        )}
      >
        {title}
      </h3>
      <p
        className={cn(
          "mt-1 max-w-md text-slate-500",
          compact ? "text-xs leading-relaxed" : "text-sm leading-relaxed",
        )}
      >
        {description}
      </p>

      {action || secondaryAction ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
