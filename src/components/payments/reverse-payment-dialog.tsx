"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { AlertCircle, Loader2, RotateCcw, X } from "lucide-react";
import { reversePaymentAction } from "@/actions/payments";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatINR } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment";
import type { PaymentMethod, PaymentRow } from "@/types/database";

export interface ReversePaymentTarget {
  id: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  payment_date: string;
  invoice_number?: string | null;
  transaction_reference?: string | null;
}

export interface ReversePaymentDialogProps {
  payment: ReversePaymentTarget | null;
  /** Controlled mode callback (used on `/payments` table) */
  onClose?: () => void;
  /** Trigger mode (used inside Server Components like `/invoices/[id]`) */
  showTrigger?: boolean;
  onSuccess?: (payment: PaymentRow) => void;
}

/**
 * Confirmation dialog requiring a mandatory reversal reason before reversing a valid payment.
 * Preserves full audit history without deleting records.
 */
export function ReversePaymentDialog({
  payment,
  onClose,
  showTrigger = false,
  onSuccess,
}: ReversePaymentDialogProps) {
  const router = useRouter();
  const [localOpen, setLocalOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [isPending, setIsPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const isOpen = showTrigger ? localOpen && Boolean(payment) : Boolean(payment);

  function handleOpenTrigger() {
    setReason("");
    setError(null);
    setLocalOpen(true);
  }

  function handleClose() {
    if (isPending) {
      return;
    }
    setReason("");
    setError(null);
    if (showTrigger) {
      setLocalOpen(false);
    }
    onClose?.();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment || isPending) {
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setError("Please enter a reversal reason of at least 3 characters.");
      return;
    }

    setIsPending(true);
    setError(null);

    try {
      const result = await reversePaymentAction({
        payment_id: payment.id,
        reason: trimmedReason,
      });

      if (!result.success || !result.payment) {
        setError(
          result.error ?? "Unable to reverse payment. Please try again.",
        );
        return;
      }

      setReason("");
      setError(null);
      if (showTrigger) {
        setLocalOpen(false);
      }
      onClose?.();
      router.refresh();
      onSuccess?.(result.payment);
    } catch {
      setError("Something went wrong while reversing this payment.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <>
      {showTrigger && payment ? (
        <button
          type="button"
          onClick={handleOpenTrigger}
          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700"
        >
          <RotateCcw className="size-3" />
          Reverse
        </button>
      ) : null}

      <Dialog.Root
        open={isOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            handleClose();
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-6 shadow-xl outline-none transition-all duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
                  <RotateCcw className="size-4" />
                </span>
                <div>
                  <Dialog.Title className="text-base font-semibold text-slate-950">
                    Reverse Payment?
                  </Dialog.Title>
                  <Dialog.Description className="mt-1 text-xs leading-relaxed text-slate-600">
                    This marks the payment as reversed in your audit trail and
                    restores the outstanding balance on{" "}
                    <span className="font-mono font-semibold text-slate-900">
                      {payment?.invoice_number ?? "this invoice"}
                    </span>
                    .
                  </Dialog.Description>
                </div>
              </div>

              <Dialog.Close
                disabled={isPending}
                aria-label="Close confirmation"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-50"
              >
                <X className="size-4" />
              </Dialog.Close>
            </div>

            {payment ? (
              <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs">
                <div className="space-y-0.5">
                  <p className="font-medium text-slate-900">
                    {PAYMENT_METHOD_LABELS[payment.payment_method]}
                    {payment.transaction_reference
                      ? ` • ${payment.transaction_reference}`
                      : ""}
                  </p>
                  <p className="text-slate-500">{payment.payment_date}</p>
                </div>
                <p className="text-sm font-semibold text-slate-950 tabular-nums">
                  {formatINR(payment.amount_paise)}
                </p>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="reversal-reason">
                  Reversal Reason <span className="text-rose-600">*</span>
                </Label>
                <textarea
                  id="reversal-reason"
                  rows={3}
                  maxLength={500}
                  disabled={isPending}
                  placeholder="e.g. Cheque bounced, duplicate entry, or customer refund issued"
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (error) {
                      setError(null);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-rose-500 focus:ring-3 focus:ring-rose-500/15 disabled:cursor-not-allowed disabled:bg-slate-50"
                />
              </div>

              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <p>{error}</p>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClose}
                  disabled={isPending}
                >
                  Keep Payment
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="bg-rose-600 text-white hover:bg-rose-700"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="mr-1.5 size-4 animate-spin" />
                      Reversing...
                    </>
                  ) : (
                    "Confirm Reversal"
                  )}
                </Button>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
