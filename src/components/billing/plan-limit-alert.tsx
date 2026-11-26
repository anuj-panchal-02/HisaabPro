"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Triggers a sonner error toast with a direct Upgrade to Pro action when a Free plan limit is hit.
 */
export function notifyPlanLimitReached(
  message: string,
  onUpgradeNavigate: () => void,
): void {
  toast.error(message, {
    action: {
      label: "Upgrade to Pro",
      onClick: onUpgradeNavigate,
    },
  });
}

/**
 * Inline upgrade CTA link rendered inside plan-limit error banners.
 */
export function UpgradePlanLink({
  onClick,
  className,
}: {
  onClick?: () => void;
  className?: string;
}) {
  return (
    <Link
      href="/pricing"
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90",
        className,
      )}
    >
      Upgrade to Pro
      <ArrowUpRight className="size-3.5" />
    </Link>
  );
}
