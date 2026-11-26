"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { AlertCircle, Archive, Loader2, RotateCcw, X } from "lucide-react";
import { archiveCustomer, restoreCustomer } from "@/actions/customers";
import {
  notifyPlanLimitReached,
  UpgradePlanLink,
} from "@/components/billing/plan-limit-alert";
import { Button } from "@/components/ui/button";
import type { Customer } from "@/types/database";

export interface CustomerArchiveDialogProps {
  customer: Pick<Customer, "id" | "name" | "business_name" | "archived_at"> | null;
  onClose: () => void;
  onSuccess: (customer: Customer) => void;
  onPlanLimitReached?: (message: string) => void;
}

/**
 * Confirmation modal for soft-archiving an active customer or restoring an archived customer.
 * Preserves all linked historical invoices and ledgers.
 */
export function CustomerArchiveDialog({
  customer,
  onClose,
  onSuccess,
  onPlanLimitReached,
}: CustomerArchiveDialogProps) {
  const router = useRouter();
  const [isPending, setIsPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [planLimitReached, setPlanLimitReached] = React.useState(false);

  const isArchived = Boolean(customer?.archived_at);

  function handleClose() {
    setError(null);
    setPlanLimitReached(false);
    onClose();
  }

  async function handleConfirm() {
    if (!customer) return;
    setIsPending(true);
    setError(null);
    setPlanLimitReached(false);

    try {
      const result = isArchived
        ? await restoreCustomer(customer.id)
        : await archiveCustomer(customer.id);

      if (!result.success || !result.customer) {
        const message =
          result.error ??
          `Unable to ${isArchived ? "restore" : "archive"} customer. Please try again.`;
        setError(message);
        if (result.code === "PLAN_LIMIT_REACHED") {
          setPlanLimitReached(true);
          onPlanLimitReached?.(message);
          notifyPlanLimitReached(message, () => {
            handleClose();
            router.push("/pricing");
          });
        }
        return;
      }

      handleClose();
      onSuccess(result.customer);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Dialog.Root
      open={Boolean(customer)}
      onOpenChange={(open) => {
        if (!open && !isPending) {
          handleClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-6 shadow-xl outline-none transition-all duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                className={
                  isArchived
                    ? "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"
                    : "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"
                }
              >
                {isArchived ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
              </span>
              <div>
                <Dialog.Title className="text-base font-semibold text-slate-950">
                  {isArchived ? "Restore Customer?" : "Archive Customer?"}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm leading-relaxed text-slate-600">
                  {isArchived ? (
                    <>
                      <span className="font-medium text-slate-900">
                        {customer?.business_name || customer?.name}
                      </span>{" "}
                      will appear in active customer lists and can be selected on new invoices again.
                    </>
                  ) : (
                    <>
                      <span className="font-medium text-slate-900">
                        {customer?.business_name || customer?.name}
                      </span>{" "}
                      will be moved to Archived and hidden from new invoice selection. All existing
                      invoices, payments, and ledger history remain preserved.
                    </>
                  )}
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

          {error ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <p>{error}</p>
              </div>
              {planLimitReached ? (
                <UpgradePlanLink onClick={handleClose} />
              ) : null}
            </div>
          ) : null}

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={isPending}
              className={
                isArchived
                  ? "bg-indigo-600 text-white hover:bg-indigo-700"
                  : "bg-amber-600 text-white hover:bg-amber-700"
              }
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {isArchived ? "Restoring..." : "Archiving..."}
                </>
              ) : isArchived ? (
                "Restore Customer"
              ) : (
                "Archive Customer"
              )}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
