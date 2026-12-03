"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  IndianRupee,
  Link2,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Printer,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  cancelInvoiceAction,
  deleteDraftInvoiceAction,
  duplicateInvoiceAction,
  finalizeDraftByIdAction,
  regenerateShareTokenAction,
} from "@/actions/invoices";
import { toast } from "sonner";
import {
  notifyPlanLimitReached,
  UpgradePlanLink,
} from "@/components/billing/plan-limit-alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { EffectiveInvoiceStatus } from "@/types/database";

export interface InvoiceDetailActionsProps {
  invoiceId: string;
  invoiceNumber: string | null;
  status: EffectiveInvoiceStatus;
  amountPaidPaise: number;
  hasCustomer: boolean;
  shareToken?: string | null;
  recordPaymentSlot?: React.ReactNode;
  whatsappShareSlot?: React.ReactNode;
}

/**
 * Contextual action bar for `/invoices/[id]` handling draft editing/finalization,
 * duplication, payment-guarded cancellation, share-link copy/regeneration, PDF download, and print.
 */
export function InvoiceDetailActions({
  invoiceId,
  invoiceNumber,
  status,
  amountPaidPaise,
  hasCustomer,
  shareToken = null,
  recordPaymentSlot,
  whatsappShareSlot,
}: InvoiceDetailActionsProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [planLimitReached, setPlanLimitReached] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [tokenOverride, setTokenOverride] = React.useState<{
    fromProp: string | null;
    token: string | null;
  } | null>(null);
  const [confirmMode, setConfirmMode] = React.useState<
    "cancel" | "delete" | "regenerate" | null
  >(null);

  const activeShareToken =
    tokenOverride && tokenOverride.fromProp === shareToken
      ? tokenOverride.token
      : shareToken;

  const isDraft = status === "draft";
  const isPaid = status === "paid";
  const isCancelled = status === "cancelled";
  const canCancel = !isDraft && !isCancelled;

  const handleFinalize = async () => {
    setErrorMessage(null);
    setPlanLimitReached(false);
    setBusyAction("finalize");
    try {
      const result = await finalizeDraftByIdAction(invoiceId);
      if (!result.success) {
        const message = result.error ?? "Unable to finalize invoice.";
        setErrorMessage(message);
        if (result.code === "PLAN_LIMIT_REACHED") {
          setPlanLimitReached(true);
          notifyPlanLimitReached(message, () => router.push("/pricing"));
        }
        return;
      }
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicate = async () => {
    setErrorMessage(null);
    setPlanLimitReached(false);
    setBusyAction("duplicate");
    try {
      const result = await duplicateInvoiceAction(invoiceId);
      if (!result.success || !result.invoiceId) {
        setErrorMessage(result.error ?? "Unable to duplicate invoice.");
        return;
      }
      router.push(`/invoices/${result.invoiceId}/edit`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelInvoice = async () => {
    setErrorMessage(null);
    setPlanLimitReached(false);
    setBusyAction("cancel");
    try {
      const result = await cancelInvoiceAction(invoiceId);
      if (!result.success) {
        setErrorMessage(result.error ?? "Unable to cancel invoice.");
        setConfirmMode(null);
        return;
      }
      setConfirmMode(null);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteDraft = async () => {
    setErrorMessage(null);
    setPlanLimitReached(false);
    setBusyAction("delete");
    try {
      const result = await deleteDraftInvoiceAction(invoiceId);
      if (!result.success) {
        setErrorMessage(result.error ?? "Unable to delete draft.");
        setConfirmMode(null);
        return;
      }
      router.push("/invoices");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyShareLink = async () => {
    if (!activeShareToken) {
      return;
    }
    setErrorMessage(null);
    try {
      const shareUrl = `${window.location.origin}/i/${activeShareToken}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      toast.success("Public invoice link copied");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setErrorMessage("Unable to copy share link to clipboard.");
    }
  };

  const handleRegenerateShareLink = async () => {
    setErrorMessage(null);
    setPlanLimitReached(false);
    setBusyAction("regenerate");
    try {
      const result = await regenerateShareTokenAction(invoiceId);
      if (!result.success) {
        setErrorMessage(result.error ?? "Unable to regenerate share link.");
        setConfirmMode(null);
        return;
      }
      setTokenOverride({
        fromProp: shareToken,
        token: result.shareToken ?? result.invoice?.share_token ?? null,
      });
      setCopiedLink(false);
      setConfirmMode(null);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-3 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {isDraft ? (
          <>
            <Link
              href={`/invoices/${invoiceId}/edit`}
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "h-10 cursor-pointer bg-card px-3 sm:h-9",
              )}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit Draft
            </Link>

            <Button
              type="button"
              disabled={busyAction !== null || !hasCustomer}
              onClick={handleFinalize}
              className="h-10 cursor-pointer px-3.5 shadow-xs sm:h-9"
              title={
                !hasCustomer
                  ? "Edit draft to select a customer before finalizing"
                  : undefined
              }
            >
              {busyAction === "finalize" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileCheck2 className="size-4" aria-hidden="true" />
              )}
              Finalize &amp; Issue
            </Button>
          </>
        ) : null}

        {!isDraft && !isCancelled && !isPaid ? (
          recordPaymentSlot ?? (
            <Button
              type="button"
              variant="outline"
              disabled
              className="h-10 sm:h-9"
              title="Payment recording is unavailable for this invoice"
            >
              <IndianRupee className="mr-1.5 size-4" />
              Record Payment
            </Button>
          )
        ) : null}

        {!isDraft && !isCancelled ? (
          whatsappShareSlot ?? (
            <Button
              type="button"
              variant="outline"
              disabled
              className="h-10 sm:h-9"
              title="WhatsApp sharing is unavailable for this invoice"
            >
              <MessageCircle className="mr-1.5 size-4" />
              Share WhatsApp
            </Button>
          )
        ) : null}

        {!isDraft ? (
          <>
            <a
              href={`/api/invoices/${invoiceId}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "h-10 cursor-pointer bg-card px-3 sm:h-9",
              )}
            >
              <Download className="size-4" aria-hidden="true" />
              Download PDF
            </a>

            {activeShareToken ? (
              <Button
                type="button"
                variant="outline"
                disabled={busyAction !== null}
                onClick={handleCopyShareLink}
                className="h-10 cursor-pointer bg-card px-3 sm:h-9"
              >
                {copiedLink ? (
                  <Check
                    className="size-4 text-emerald-600"
                    aria-hidden="true"
                  />
                ) : (
                  <Link2 className="size-4" aria-hidden="true" />
                )}
                {copiedLink ? "Link Copied" : "Copy Link"}
              </Button>
            ) : null}
          </>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="More actions"
            disabled={busyAction !== null}
            className={cn(
              buttonVariants({ variant: "outline", size: "default" }),
              "h-10 cursor-pointer bg-card px-3 sm:h-9",
            )}
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
            <span>More actions</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {!isDraft ? (
              <>
                <DropdownMenuItem
                  onClick={() => window.print()}
                  className="cursor-pointer"
                >
                  <Printer className="size-4" aria-hidden="true" />
                  Print
                </DropdownMenuItem>
                {activeShareToken ? (
                  <DropdownMenuItem
                    render={
                      <a
                        href={`/i/${activeShareToken}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    }
                    className="cursor-pointer"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Public View
                  </DropdownMenuItem>
                ) : null}
              </>
            ) : null}

            <DropdownMenuItem
              disabled={busyAction !== null}
              onClick={handleDuplicate}
              className="cursor-pointer"
            >
              {busyAction === "duplicate" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              Duplicate
            </DropdownMenuItem>

            {!isDraft ? (
              <DropdownMenuItem
                disabled={busyAction !== null}
                onClick={() => {
                  setErrorMessage(null);
                  setConfirmMode("regenerate");
                }}
                className="cursor-pointer"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Regenerate Link
              </DropdownMenuItem>
            ) : null}

            {canCancel || isDraft ? <DropdownMenuSeparator /> : null}

            {canCancel ? (
              <DropdownMenuItem
                variant="destructive"
                disabled={busyAction !== null}
                onClick={() => {
                  setErrorMessage(null);
                  setConfirmMode("cancel");
                }}
                className="cursor-pointer"
              >
                <Ban className="size-4" aria-hidden="true" />
                Cancel Invoice
              </DropdownMenuItem>
            ) : null}

            {isDraft ? (
              <DropdownMenuItem
                variant="destructive"
                disabled={busyAction !== null}
                onClick={() => {
                  setErrorMessage(null);
                  setConfirmMode("delete");
                }}
                className="cursor-pointer"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete Draft
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Inline confirmation banner */}
      {confirmMode === "cancel" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-amber-900">
            <p className="font-semibold">
              Cancel invoice {invoiceNumber ?? ""}?
            </p>
            <p className="text-xs text-amber-800">
              {amountPaidPaise > 0
                ? "This invoice has recorded payments. Cancelling will be blocked until payments are reversed."
                : "Cancelled invoices remain in your records as immutable voided documents."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={() => setConfirmMode(null)}
              className="cursor-pointer bg-white"
            >
              Keep Invoice
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busyAction !== null}
              onClick={handleCancelInvoice}
              className="cursor-pointer bg-destructive text-white hover:bg-destructive/90"
            >
              {busyAction === "cancel" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Confirm Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {confirmMode === "delete" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-destructive">
            <p className="font-semibold">Delete this draft invoice?</p>
            <p className="text-xs text-destructive/85">
              This permanently removes the unnumbered draft and its line items.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={() => setConfirmMode(null)}
              className="cursor-pointer bg-card"
            >
              Keep Draft
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busyAction !== null}
              onClick={handleDeleteDraft}
              className="cursor-pointer bg-destructive text-white hover:bg-destructive/90"
            >
              {busyAction === "delete" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Confirm Delete
            </Button>
          </div>
        </div>
      ) : null}

      {confirmMode === "regenerate" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-amber-900">
            <p className="font-semibold">Regenerate public share link?</p>
            <p className="text-xs text-amber-800">
              This immediately revokes the previous share link. Anyone opening
              the old URL will see an unavailable notice.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={() => setConfirmMode(null)}
              className="cursor-pointer bg-white"
            >
              Keep Current Link
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busyAction !== null}
              onClick={handleRegenerateShareLink}
              className="cursor-pointer bg-amber-700 text-white hover:bg-amber-800"
            >
              {busyAction === "regenerate" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Confirm Regenerate
            </Button>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          {planLimitReached ? <UpgradePlanLink /> : null}
        </div>
      ) : null}
    </div>
  );
}
