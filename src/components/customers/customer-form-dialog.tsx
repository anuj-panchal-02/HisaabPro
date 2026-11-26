"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Loader2, UserPlus, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { createCustomer, updateCustomer } from "@/actions/customers";
import {
  notifyPlanLimitReached,
  UpgradePlanLink,
} from "@/components/billing/plan-limit-alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INDIAN_STATES } from "@/lib/schemas/business";
import { customerSchema, type CustomerInput } from "@/lib/schemas/customer";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/database";

export interface CustomerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer?: Customer | null;
  onSuccess?: (customer: Customer) => void;
}

const CUSTOMER_FIELD_KEYS = new Set<keyof CustomerInput>([
  "name",
  "business_name",
  "email",
  "phone",
  "billing_address",
  "state",
  "pincode",
  "gstin",
  "notes",
]);

function getDefaultValues(customer?: Customer | null): CustomerInput {
  return {
    name: customer?.name ?? "",
    business_name: customer?.business_name ?? "",
    email: customer?.email ?? "",
    phone: customer?.phone ?? "",
    billing_address: customer?.billing_address ?? "",
    state: customer?.state ?? "",
    pincode: customer?.pincode ?? "",
    gstin: customer?.gstin ?? "",
    notes: customer?.notes ?? "",
  };
}

/**
 * Reusable modal dialog for creating or editing a customer.
 * Designed for standalone use on `/customers` and `/customers/[id]` as well as
 * inline "+ New Customer" creation inside the Invoice Builder without losing draft state.
 */
export function CustomerFormDialog({
  open,
  onOpenChange,
  customer,
  onSuccess,
}: CustomerFormDialogProps) {
  const router = useRouter();
  const isEditing = Boolean(customer);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [planLimitReached, setPlanLimitReached] = React.useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: getDefaultValues(customer),
  });

  React.useEffect(() => {
    if (open) {
      reset(getDefaultValues(customer));
    }
  }, [open, customer, reset]);

  function handleOpenChange(nextOpen: boolean) {
    if (!isSubmitting) {
      if (!nextOpen) {
        setServerError(null);
        setPlanLimitReached(false);
      }
      onOpenChange(nextOpen);
    }
  }

  async function onSubmit(values: CustomerInput) {
    setServerError(null);
    setPlanLimitReached(false);

    try {
      const result = customer
        ? await updateCustomer(customer.id, values)
        : await createCustomer(values);

      if (!result.success || !result.customer) {
        if (result.fieldErrors) {
          for (const [field, messages] of Object.entries(result.fieldErrors)) {
            const firstMessage = messages[0];
            if (firstMessage && CUSTOMER_FIELD_KEYS.has(field as keyof CustomerInput)) {
              setError(field as keyof CustomerInput, {
                type: "server",
                message: firstMessage,
              });
            }
          }
        }
        const message = result.error ?? "Unable to save customer. Please try again.";
        setServerError(message);
        if (result.code === "PLAN_LIMIT_REACHED") {
          setPlanLimitReached(true);
          notifyPlanLimitReached(message, () => {
            onOpenChange(false);
            router.push("/pricing");
          });
        }
        return;
      }

      setServerError(null);
      setPlanLimitReached(false);
      onOpenChange(false);
      onSuccess?.(result.customer);
    } catch {
      setServerError("Something went wrong while saving customer details. Please try again.");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl outline-none transition-all duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-6 py-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <UserPlus className="size-4" />
              </span>
              <div>
                <Dialog.Title className="text-base font-semibold text-slate-950">
                  {isEditing ? "Edit Customer" : "New Customer"}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-slate-500">
                  {isEditing
                    ? "Update contact, GSTIN, and billing address details. Finalized historical invoices remain unchanged."
                    : "Save a buyer profile for fast GST invoicing and WhatsApp payment reminders."}
                </Dialog.Description>
              </div>
            </div>

            <Dialog.Close
              disabled={isSubmitting}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <form
            onSubmit={(event) => {
              // Prevent bubbling through React portals when opened inside another form (e.g. Invoice Builder).
              event.stopPropagation();
              void handleSubmit(onSubmit)(event);
            }}
            className="flex flex-1 flex-col overflow-hidden"
            noValidate
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {serverError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <p>{serverError}</p>
                  </div>
                  {planLimitReached ? (
                    <UpgradePlanLink onClick={() => onOpenChange(false)} />
                  ) : null}
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="customer-name">
                    Customer Name <span className="text-rose-600">*</span>
                  </Label>
                  <Input
                    id="customer-name"
                    placeholder="e.g. Rajesh Sharma"
                    aria-invalid={Boolean(errors.name)}
                    disabled={isSubmitting}
                    {...register("name")}
                  />
                  {errors.name ? (
                    <p className="text-xs text-rose-600">{errors.name.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customer-business-name">Business / Company Name</Label>
                  <Input
                    id="customer-business-name"
                    placeholder="e.g. Sharma Traders Pvt Ltd"
                    aria-invalid={Boolean(errors.business_name)}
                    disabled={isSubmitting}
                    {...register("business_name")}
                  />
                  {errors.business_name ? (
                    <p className="text-xs text-rose-600">{errors.business_name.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customer-phone">Phone / WhatsApp Number</Label>
                  <Input
                    id="customer-phone"
                    type="tel"
                    placeholder="e.g. 9876543210 or +91 98765 43210"
                    aria-invalid={Boolean(errors.phone)}
                    disabled={isSubmitting}
                    {...register("phone")}
                  />
                  {errors.phone ? (
                    <p className="text-xs text-rose-600">{errors.phone.message}</p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Normalized for WhatsApp click-to-chat reminders.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customer-email">Email Address</Label>
                  <Input
                    id="customer-email"
                    type="email"
                    placeholder="accounts@company.in"
                    aria-invalid={Boolean(errors.email)}
                    disabled={isSubmitting}
                    {...register("email")}
                  />
                  {errors.email ? (
                    <p className="text-xs text-rose-600">{errors.email.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customer-state">State / Union Territory</Label>
                  <select
                    id="customer-state"
                    aria-invalid={Boolean(errors.state)}
                    disabled={isSubmitting}
                    className={cn(
                      "flex h-9 w-full rounded-lg border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow]",
                      "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                      "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
                      "disabled:cursor-not-allowed disabled:opacity-50",
                    )}
                    {...register("state")}
                  >
                    <option value="">Select state (optional)</option>
                    {INDIAN_STATES.map((stateName) => (
                      <option key={stateName} value={stateName}>
                        {stateName}
                      </option>
                    ))}
                  </select>
                  {errors.state ? (
                    <p className="text-xs text-rose-600">{errors.state.message}</p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Used to auto-suggest CGST+SGST vs. IGST on invoices.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customer-pincode">PIN Code</Label>
                  <Input
                    id="customer-pincode"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="e.g. 400001"
                    aria-invalid={Boolean(errors.pincode)}
                    disabled={isSubmitting}
                    {...register("pincode")}
                  />
                  {errors.pincode ? (
                    <p className="text-xs text-rose-600">{errors.pincode.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customer-gstin">GSTIN (Optional)</Label>
                <Input
                  id="customer-gstin"
                  maxLength={15}
                  placeholder="27AABCU9603R1ZM"
                  className="font-mono uppercase"
                  aria-invalid={Boolean(errors.gstin)}
                  disabled={isSubmitting}
                  {...register("gstin")}
                />
                {errors.gstin ? (
                  <p className="text-xs text-rose-600">{errors.gstin.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customer-address">Billing Address</Label>
                <textarea
                  id="customer-address"
                  rows={2}
                  placeholder="Street, locality, city"
                  aria-invalid={Boolean(errors.billing_address)}
                  disabled={isSubmitting}
                  className={cn(
                    "flex w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground",
                    "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                    "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
                    "disabled:cursor-not-allowed disabled:opacity-50",
                  )}
                  {...register("billing_address")}
                />
                {errors.billing_address ? (
                  <p className="text-xs text-rose-600">{errors.billing_address.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customer-notes">Internal Notes</Label>
                <textarea
                  id="customer-notes"
                  rows={2}
                  placeholder="Preferred payment cycle, contact notes, etc."
                  aria-invalid={Boolean(errors.notes)}
                  disabled={isSubmitting}
                  className={cn(
                    "flex w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground",
                    "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                    "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
                    "disabled:cursor-not-allowed disabled:opacity-50",
                  )}
                  {...register("notes")}
                />
                {errors.notes ? (
                  <p className="text-xs text-rose-600">{errors.notes.message}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/70 px-6 py-3.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {isEditing ? "Saving..." : "Creating..."}
                  </>
                ) : isEditing ? (
                  "Save Changes"
                ) : (
                  "Create Customer"
                )}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
