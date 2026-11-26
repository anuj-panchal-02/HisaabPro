"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { AlertCircle, IndianRupee, Loader2, Plus, X } from "lucide-react";
import { recordPaymentAction } from "@/actions/payments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getTodayIstDate } from "@/lib/billing/status";
import { formatINR, paiseToRupeesInput } from "@/lib/format";
import type { PayableInvoiceOption } from "@/lib/queries/payments";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  parsePaymentRupeesToPaise,
} from "@/lib/schemas/payment";
import { cn } from "@/lib/utils";
import type { PaymentMethod, PaymentRow } from "@/types/database";

export interface RecordPaymentDialogProps {
  /** Bound invoice mode */
  invoiceId?: string;
  invoiceNumber?: string | null;
  outstandingPaise?: number;
  /** Selectable invoice mode (e.g. from /payments) */
  payableInvoices?: PayableInvoiceOption[];
  /** Controlled open state (optional) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Trigger customization when using built-in trigger button */
  triggerLabel?: string;
  triggerVariant?: "default" | "outline";
  triggerClassName?: string;
  hideTrigger?: boolean;
  onSuccess?: (payment: PaymentRow) => void;
}

interface RecordPaymentFormProps {
  invoiceId?: string;
  invoiceNumber?: string | null;
  outstandingPaise?: number;
  payableInvoices: PayableInvoiceOption[];
  isPending: boolean;
  setIsPending: (pending: boolean) => void;
  onClose: () => void;
  onSuccess?: (payment: PaymentRow) => void;
}

function RecordPaymentForm({
  invoiceId,
  invoiceNumber,
  outstandingPaise,
  payableInvoices,
  isPending,
  setIsPending,
  onClose,
  onSuccess,
}: RecordPaymentFormProps) {
  const router = useRouter();
  const isBoundMode = Boolean(invoiceId);

  const initialInvoiceId = invoiceId ?? payableInvoices[0]?.id ?? "";
  const initialOutstanding = isBoundMode
    ? (outstandingPaise ?? 0)
    : (payableInvoices[0]?.outstanding_paise ?? 0);

  const [selectedInvoiceId, setSelectedInvoiceId] =
    React.useState<string>(initialInvoiceId);
  const [amountInput, setAmountInput] = React.useState<string>(() =>
    initialOutstanding > 0 ? paiseToRupeesInput(initialOutstanding) : "",
  );
  const [paymentMethod, setPaymentMethod] =
    React.useState<PaymentMethod>("upi");
  const [paymentDate, setPaymentDate] = React.useState<string>(() =>
    getTodayIstDate(),
  );
  const [transactionReference, setTransactionReference] =
    React.useState<string>("");
  const [notes, setNotes] = React.useState<string>("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, string[]>
  >({});

  const activeInvoice = React.useMemo(() => {
    if (isBoundMode && invoiceId) {
      return {
        id: invoiceId,
        invoice_number: invoiceNumber ?? "Invoice",
        outstanding_paise: outstandingPaise ?? 0,
      };
    }

    const match = payableInvoices.find((inv) => inv.id === selectedInvoiceId);
    if (!match) {
      return null;
    }

    return {
      id: match.id,
      invoice_number: match.invoice_number,
      outstanding_paise: match.outstanding_paise,
    };
  }, [
    isBoundMode,
    invoiceId,
    invoiceNumber,
    outstandingPaise,
    payableInvoices,
    selectedInvoiceId,
  ]);

  function handleInvoiceChange(nextInvoiceId: string) {
    setSelectedInvoiceId(nextInvoiceId);
    const nextMatch = payableInvoices.find((inv) => inv.id === nextInvoiceId);
    if (nextMatch) {
      setAmountInput(paiseToRupeesInput(nextMatch.outstanding_paise));
    }
    setErrorMessage(null);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.invoice_id;
      delete next.amount_paise;
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) {
      return;
    }

    setErrorMessage(null);
    setFieldErrors({});

    if (!activeInvoice) {
      setFieldErrors({ invoice_id: ["Please select an invoice to pay."] });
      setErrorMessage("Please select an invoice to record payment against.");
      return;
    }

    const parsedPaise = parsePaymentRupeesToPaise(amountInput);
    if (parsedPaise === null || parsedPaise <= 0) {
      const msg = "Payment amount must be greater than ₹0.00.";
      setFieldErrors({ amount_paise: [msg] });
      setErrorMessage(msg);
      return;
    }

    if (parsedPaise > activeInvoice.outstanding_paise) {
      const msg = `Payment amount cannot exceed remaining balance (${formatINR(activeInvoice.outstanding_paise)}).`;
      setFieldErrors({ amount_paise: [msg] });
      setErrorMessage(msg);
      return;
    }

    setIsPending(true);
    try {
      const result = await recordPaymentAction({
        invoice_id: activeInvoice.id,
        amount_paise: parsedPaise,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        transaction_reference: transactionReference,
        notes,
      });

      if (!result.success || !result.payment) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setErrorMessage(
          result.error ?? "Unable to record payment. Please try again.",
        );
        return;
      }

      onClose();
      router.refresh();
      onSuccess?.(result.payment);
    } catch {
      setErrorMessage("Something went wrong while recording the payment.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-1 flex-col overflow-hidden"
      noValidate
    >
      <div className="space-y-4 overflow-y-auto px-6 py-5">
        {!isBoundMode ? (
          <div className="space-y-1.5">
            <Label htmlFor="payment-invoice-select">
              Invoice <span className="text-rose-600">*</span>
            </Label>
            <select
              id="payment-invoice-select"
              value={selectedInvoiceId}
              disabled={isPending || payableInvoices.length === 0}
              onChange={(event) => handleInvoiceChange(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-50"
            >
              {payableInvoices.length === 0 ? (
                <option value="">No payable invoices available</option>
              ) : (
                payableInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_number} — {inv.customer_name} (Due:{" "}
                    {formatINR(inv.outstanding_paise)})
                  </option>
                ))
              )}
            </select>
            {fieldErrors.invoice_id?.[0] ? (
              <p className="text-xs text-rose-600">
                {fieldErrors.invoice_id[0]}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-sm">
            <div>
              <p className="text-xs text-slate-500">Invoice</p>
              <p className="font-mono font-semibold text-slate-900">
                {invoiceNumber ?? "Finalized Invoice"}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Outstanding Balance</p>
              <p className="font-semibold text-slate-900 tabular-nums">
                {formatINR(outstandingPaise ?? 0)}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="payment-amount">
                Amount (₹) <span className="text-rose-600">*</span>
              </Label>
              {activeInvoice && activeInvoice.outstanding_paise > 0 ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    setAmountInput(
                      paiseToRupeesInput(activeInvoice.outstanding_paise),
                    )
                  }
                  className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                >
                  Pay full ({formatINR(activeInvoice.outstanding_paise)})
                </button>
              ) : null}
            </div>
            <Input
              id="payment-amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={amountInput}
              disabled={isPending}
              onChange={(event) => {
                setAmountInput(event.target.value);
                setErrorMessage(null);
              }}
              className="tabular-nums"
            />
            {fieldErrors.amount_paise?.[0] ? (
              <p className="text-xs text-rose-600">
                {fieldErrors.amount_paise[0]}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-date">
              Payment Date <span className="text-rose-600">*</span>
            </Label>
            <Input
              id="payment-date"
              type="date"
              value={paymentDate}
              disabled={isPending}
              onChange={(event) => setPaymentDate(event.target.value)}
            />
            {fieldErrors.payment_date?.[0] ? (
              <p className="text-xs text-rose-600">
                {fieldErrors.payment_date[0]}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="payment-method">
              Payment Method <span className="text-rose-600">*</span>
            </Label>
            <select
              id="payment-method"
              value={paymentMethod}
              disabled={isPending}
              onChange={(event) =>
                setPaymentMethod(event.target.value as PaymentMethod)
              }
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-50"
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </select>
            {fieldErrors.payment_method?.[0] ? (
              <p className="text-xs text-rose-600">
                {fieldErrors.payment_method[0]}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-reference">
              Reference / UTR / Cheque #
            </Label>
            <Input
              id="payment-reference"
              type="text"
              maxLength={120}
              placeholder="e.g. UTR429812340"
              value={transactionReference}
              disabled={isPending}
              onChange={(event) => setTransactionReference(event.target.value)}
            />
            {fieldErrors.transaction_reference?.[0] ? (
              <p className="text-xs text-rose-600">
                {fieldErrors.transaction_reference[0]}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="payment-notes">Notes (Optional)</Label>
          <textarea
            id="payment-notes"
            rows={2}
            maxLength={500}
            placeholder="Optional internal note about this collection..."
            value={notes}
            disabled={isPending}
            onChange={(event) => setNotes(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-50"
          />
          {fieldErrors.notes?.[0] ? (
            <p className="text-xs text-rose-600">{fieldErrors.notes[0]}</p>
          ) : null}
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p>{errorMessage}</p>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/70 px-6 py-3.5">
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isPending || !activeInvoice}
          className="bg-indigo-600 text-white hover:bg-indigo-700"
        >
          {isPending ? (
            <>
              <Loader2 className="mr-1.5 size-4 animate-spin" />
              Recording...
            </>
          ) : (
            "Save Payment"
          )}
        </Button>
      </div>
    </form>
  );
}

/**
 * Modal dialog for recording a full or partial payment against a finalized invoice.
 * Supports both bound-invoice mode (on `/invoices/[id]`) and invoice-picker mode (on `/payments`).
 */
export function RecordPaymentDialog({
  invoiceId,
  invoiceNumber,
  outstandingPaise,
  payableInvoices = [],
  open: controlledOpen,
  onOpenChange,
  triggerLabel = "Record Payment",
  triggerVariant = "outline",
  triggerClassName,
  hideTrigger = false,
  onSuccess,
}: RecordPaymentDialogProps) {
  const isBoundMode = Boolean(invoiceId);
  const isControlled = controlledOpen !== undefined;

  const [internalOpen, setInternalOpen] = React.useState(false);
  const [isPending, setIsPending] = React.useState(false);
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setInternalOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange],
  );

  function handleOpenChange(nextOpen: boolean) {
    if (isPending) {
      return;
    }
    setOpen(nextOpen);
  }

  const triggerDisabled = isBoundMode
    ? (outstandingPaise ?? 0) <= 0
    : payableInvoices.length === 0;

  const triggerTitle = isBoundMode
    ? (outstandingPaise ?? 0) <= 0
      ? "This invoice is already fully paid"
      : "Record a payment against this invoice"
    : payableInvoices.length === 0
      ? "No unpaid or partially paid invoices available"
      : "Record a new invoice payment";

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      {!hideTrigger ? (
        <Button
          type="button"
          variant={triggerVariant}
          disabled={triggerDisabled}
          title={triggerTitle}
          onClick={() => setOpen(true)}
          className={cn(
            triggerVariant === "default" &&
              "bg-indigo-600 text-white hover:bg-indigo-700",
            triggerClassName,
          )}
        >
          {triggerVariant === "default" ? (
            <Plus className="size-4" />
          ) : (
            <IndianRupee className="mr-1.5 size-4" />
          )}
          {triggerLabel}
        </Button>
      ) : null}

      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl outline-none transition-all duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-6 py-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <IndianRupee className="size-4" />
              </span>
              <div>
                <Dialog.Title className="text-base font-semibold text-slate-950">
                  Record Payment
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-slate-500">
                  {isBoundMode
                    ? `Log a full or partial collection against ${invoiceNumber ?? "this invoice"}.`
                    : "Select an unpaid or partially paid invoice and record the payment received."}
                </Dialog.Description>
              </div>
            </div>

            <Dialog.Close
              disabled={isPending}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>

          {open ? (
            <RecordPaymentForm
              invoiceId={invoiceId}
              invoiceNumber={invoiceNumber}
              outstandingPaise={outstandingPaise}
              payableInvoices={payableInvoices}
              isPending={isPending}
              setIsPending={setIsPending}
              onClose={() => handleOpenChange(false)}
              onSuccess={onSuccess}
            />
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
