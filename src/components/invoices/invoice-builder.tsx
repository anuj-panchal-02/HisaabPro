"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  FileCheck2,
  Loader2,
  PenLine,
  Plus,
  Save,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { finalizeInvoiceAction, saveDraftInvoice } from "@/actions/invoices";
import {
  notifyPlanLimitReached,
  UpgradePlanLink,
} from "@/components/billing/plan-limit-alert";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import {
  InvoicePreview,
  type InvoicePreviewItem,
} from "@/components/invoices/invoice-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  calculateInvoiceTotals,
  type InvoiceTotalsCalculation,
} from "@/lib/billing/calculations";
import { getTodayIstDate } from "@/lib/billing/status";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/format";
import {
  GST_RATE_OPTIONS,
  invoiceFormSchema,
  suggestTaxType,
  type InvoiceFormInput,
} from "@/lib/schemas/invoice";
import { cn } from "@/lib/utils";
import type {
  Business,
  BusinessSettingsRow,
  Customer,
  InvoiceItemRow,
  InvoiceRow,
  TaxType,
} from "@/types/database";

export interface InvoiceBuilderProps {
  business: Business;
  customers: Customer[];
  settings: BusinessSettingsRow | null;
  initialInvoice?: InvoiceRow;
  initialItems?: InvoiceItemRow[];
}

function addDaysIso(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day) + Math.max(0, days) * 86_400_000;
  return new Date(utc).toISOString().slice(0, 10);
}

function parseRupeeInputToPaise(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  try {
    const parsed = rupeesToPaise(trimmed);
    return parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function buildDefaultValues(
  settings: BusinessSettingsRow | null,
  initialInvoice?: InvoiceRow,
  initialItems?: InvoiceItemRow[],
): InvoiceFormInput {
  const todayIst = getTodayIstDate();
  const defaultDueDays = settings?.invoice_preferences?.default_due_days ?? 15;
  const gstEnabled = settings?.tax_preferences?.gst_enabled ?? true;
  const defaultTaxType: TaxType = gstEnabled
    ? (settings?.tax_preferences?.default_tax_type ?? "cgst_sgst")
    : "none";
  const defaultTaxRateBps = gstEnabled
    ? (settings?.tax_preferences?.default_tax_rate_bps ?? 1800)
    : 0;

  if (initialInvoice) {
    return {
      customer_id: initialInvoice.customer_id ?? "",
      reference_number: initialInvoice.reference_number ?? "",
      invoice_date: initialInvoice.invoice_date,
      due_date: initialInvoice.due_date,
      tax_type: initialInvoice.tax_type,
      discount_paise: initialInvoice.discount_paise,
      additional_charges_paise: initialInvoice.additional_charges_paise,
      notes: initialInvoice.notes ?? "",
      terms: initialInvoice.terms ?? "",
      items:
        initialItems && initialItems.length > 0
          ? initialItems.map((item) => ({
              name: item.name,
              description: item.description ?? "",
              quantity: item.quantity,
              unit_price_paise: item.unit_price_paise,
              discount_paise: item.discount_paise,
              tax_rate_bps: item.tax_rate_bps,
            }))
          : [
              {
                name: "",
                description: "",
                quantity: 1,
                unit_price_paise: 0,
                discount_paise: 0,
                tax_rate_bps: defaultTaxRateBps,
              },
            ],
    };
  }

  return {
    customer_id: "",
    reference_number: "",
    invoice_date: todayIst,
    due_date: addDaysIso(todayIst, defaultDueDays),
    tax_type: defaultTaxType,
    discount_paise: 0,
    additional_charges_paise: 0,
    notes: settings?.invoice_preferences?.default_notes ?? "",
    terms: settings?.invoice_preferences?.default_terms ?? "",
    items: [
      {
        name: "",
        description: "",
        quantity: 1,
        unit_price_paise: 0,
        discount_paise: 0,
        tax_rate_bps: defaultTaxRateBps,
      },
    ],
  };
}

function safeComputeTotals(values: InvoiceFormInput): {
  totals: InvoiceTotalsCalculation;
  previewItems: InvoicePreviewItem[];
  calculationError: string | null;
} {
  const safeItems = values.items.map((item) => ({
    name: item.name,
    description: item.description,
    quantity:
      Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0,
    unitPricePaise:
      Number.isSafeInteger(item.unit_price_paise) && item.unit_price_paise >= 0
        ? item.unit_price_paise
        : 0,
    discountPaise:
      Number.isSafeInteger(item.discount_paise) && item.discount_paise >= 0
        ? item.discount_paise
        : 0,
    taxRateBps:
      Number.isSafeInteger(item.tax_rate_bps) &&
      item.tax_rate_bps >= 0 &&
      item.tax_rate_bps <= 10_000
        ? item.tax_rate_bps
        : 0,
  }));

  const safeDiscount =
    Number.isSafeInteger(values.discount_paise) && values.discount_paise >= 0
      ? values.discount_paise
      : 0;
  const safeCharges =
    Number.isSafeInteger(values.additional_charges_paise) &&
    values.additional_charges_paise >= 0
      ? values.additional_charges_paise
      : 0;

  try {
    const totals = calculateInvoiceTotals(
      safeItems.map((item) => ({
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        discountPaise: item.discountPaise,
        taxRateBps: item.taxRateBps,
      })),
      values.tax_type,
      safeDiscount,
      safeCharges,
    );

    const previewItems: InvoicePreviewItem[] = safeItems.map((item, idx) => {
      const calc = totals.items[idx];
      return {
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unit_price_paise: item.unitPricePaise,
        discount_paise: calc.discountPaise,
        taxable_paise: calc.taxablePaise,
        tax_rate_bps: calc.taxRateBps,
        tax_paise: calc.taxPaise,
        line_total_paise: calc.lineTotalPaise,
      };
    });

    return { totals, previewItems, calculationError: null };
  } catch (error) {
    return {
      totals: {
        items: [],
        subtotalPaise: 0,
        taxPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        discountPaise: 0,
        additionalChargesPaise: 0,
        totalPaise: 0,
      },
      previewItems: [],
      calculationError:
        error instanceof Error ? error.message : "Invalid invoice totals",
    };
  }
}

/**
 * Split-screen invoice builder supporting draft persistence, live INR/GST preview,
 * inline customer creation, and atomic finalization.
 */
export function InvoiceBuilder({
  business,
  customers: initialCustomers,
  settings,
  initialInvoice,
  initialItems,
}: InvoiceBuilderProps) {
  const router = useRouter();
  const isEditing = Boolean(initialInvoice);
  const gstEnabled = settings?.tax_preferences?.gst_enabled ?? true;
  const defaultTaxRateBps = gstEnabled
    ? (settings?.tax_preferences?.default_tax_rate_bps ?? 1800)
    : 0;

  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerDialogOpen, setCustomerDialogOpen] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<"edit" | "preview">("edit");
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [planLimitReached, setPlanLimitReached] = React.useState(false);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = React.useState<
    "draft" | "finalize" | null
  >(null);

  const defaultValues = React.useMemo(
    () => buildDefaultValues(settings, initialInvoice, initialItems),
    [settings, initialInvoice, initialItems],
  );

  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<InvoiceFormInput>({
    resolver: zodResolver(invoiceFormSchema),
    defaultValues,
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  const watchedValues = useWatch({
    control,
    defaultValue: defaultValues,
  }) as InvoiceFormInput;
  const selectedCustomer =
    customers.find((c) => c.id === watchedValues.customer_id) ?? null;

  const { totals, previewItems, calculationError } =
    safeComputeTotals(watchedValues);

  const handleCustomerSelection = (customerId: string) => {
    setValue("customer_id", customerId, { shouldValidate: true });
    const found = customers.find((c) => c.id === customerId);
    if (found) {
      const suggested = suggestTaxType(business.state, found.state, gstEnabled);
      setValue("tax_type", suggested, { shouldValidate: true });
    }
  };

  const handleInlineCustomerCreated = (newCustomer: Customer) => {
    setCustomers((prev) =>
      [newCustomer, ...prev].sort((a, b) => a.name.localeCompare(b.name)),
    );
    setValue("customer_id", newCustomer.id, { shouldValidate: true });
    const suggested = suggestTaxType(
      business.state,
      newCustomer.state,
      gstEnabled,
    );
    setValue("tax_type", suggested, { shouldValidate: true });
  };

  const onSaveDraft = handleSubmit(async (data) => {
    setServerError(null);
    setPlanLimitReached(false);
    setSavedMessage(null);
    setSubmittingMode("draft");

    try {
      const result = await saveDraftInvoice(data, initialInvoice?.id);
      if (!result.success || !result.invoiceId) {
        setServerError(result.error ?? "Unable to save draft invoice.");
        return;
      }

      setSavedMessage("Draft saved.");
      if (!isEditing) {
        router.replace(`/invoices/${result.invoiceId}/edit`);
      }
      router.refresh();
    } finally {
      setSubmittingMode(null);
    }
  });

  const onFinalize = handleSubmit(async (data) => {
    setServerError(null);
    setPlanLimitReached(false);
    setSavedMessage(null);

    if (!data.customer_id) {
      setServerError("Please select a customer before finalizing this invoice.");
      return;
    }

    setSubmittingMode("finalize");
    try {
      const result = await finalizeInvoiceAction(data, initialInvoice?.id);
      if (!result.success || !result.invoiceId) {
        const message = result.error ?? "Unable to finalize invoice.";
        setServerError(message);
        if (result.code === "PLAN_LIMIT_REACHED") {
          setPlanLimitReached(true);
          notifyPlanLimitReached(message, () => router.push("/pricing"));
        }
        return;
      }

      router.push(`/invoices/${result.invoiceId}`);
      router.refresh();
    } finally {
      setSubmittingMode(null);
    }
  });

  const isBusy = submittingMode !== null;

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href={isEditing && initialInvoice ? `/invoices/${initialInvoice.id}` : "/invoices"}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            aria-label="Back to invoices"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {isEditing ? "Edit Draft Invoice" : "New Invoice"}
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              {isEditing
                ? "Update line items or customer details before issuing."
                : "Drafts remain unnumbered until you finalize and issue."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={onSaveDraft}
          >
            {submittingMode === "draft" ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 size-4" />
            )}
            Save Draft
          </Button>

          <Button type="button" disabled={isBusy} onClick={onFinalize}>
            {submittingMode === "finalize" ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <FileCheck2 className="mr-1.5 size-4" />
            )}
            Finalize &amp; Issue
          </Button>
        </div>
      </div>

      {/* Feedback banners */}
      {serverError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{serverError}</span>
          </div>
          {planLimitReached ? <UpgradePlanLink /> : null}
        </div>
      ) : null}

      {calculationError && !serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{calculationError}</span>
        </div>
      ) : null}

      {savedMessage ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{savedMessage}</span>
        </div>
      ) : null}

      {/* Mobile Edit / Preview Switcher */}
      <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-1 xl:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("edit")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            mobileTab === "edit"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900",
          )}
        >
          <PenLine className="size-4" />
          Edit Details
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("preview")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            mobileTab === "preview"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Eye className="size-4" />
          Live Preview
        </button>
      </div>

      {/* Split-Screen Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
        {/* Left: Form */}
        <div
          className={cn(
            "space-y-5 xl:col-span-7",
            mobileTab === "preview" ? "hidden xl:block" : "block",
          )}
        >
          {/* Customer & Invoice Metadata */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Customer &amp; Dates</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="customer_id">Customer</Label>
                  <button
                    type="button"
                    onClick={() => setCustomerDialogOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    <UserPlus className="size-3.5" />
                    + New Customer
                  </button>
                </div>
                <select
                  id="customer_id"
                  value={watchedValues.customer_id ?? ""}
                  onChange={(e) => handleCustomerSelection(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option value="">Select a customer (optional for draft)</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.business_name
                        ? `${customer.business_name} (${customer.name})`
                        : customer.name}
                      {customer.state ? ` — ${customer.state}` : ""}
                    </option>
                  ))}
                </select>
                {errors.customer_id ? (
                  <p className="text-xs text-rose-600">
                    {errors.customer_id.message}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="invoice_date">Invoice Date</Label>
                  <Input
                    id="invoice_date"
                    type="date"
                    {...register("invoice_date")}
                  />
                  {errors.invoice_date ? (
                    <p className="text-xs text-rose-600">
                      {errors.invoice_date.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="due_date">Due Date</Label>
                  <Input id="due_date" type="date" {...register("due_date")} />
                  {errors.due_date ? (
                    <p className="text-xs text-rose-600">
                      {errors.due_date.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reference_number">Reference #</Label>
                  <Input
                    id="reference_number"
                    placeholder="PO / Order ref"
                    {...register("reference_number")}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tax_type">GST Mode</Label>
                <select
                  id="tax_type"
                  {...register("tax_type")}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option value="cgst_sgst">
                    CGST + SGST (Intra-state — same state)
                  </option>
                  <option value="igst">
                    IGST (Inter-state — different state)
                  </option>
                  <option value="none">No GST / Exempt</option>
                </select>
                {selectedCustomer?.state && business.state ? (
                  <p className="text-[11px] text-slate-500">
                    Business: {business.state} • Customer:{" "}
                    {selectedCustomer.state}
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Line Items */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Line Items</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  append({
                    name: "",
                    description: "",
                    quantity: 1,
                    unit_price_paise: 0,
                    discount_paise: 0,
                    tax_rate_bps: defaultTaxRateBps,
                  })
                }
              >
                <Plus className="mr-1 size-3.5" />
                Add Item
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {errors.items?.root ? (
                <p className="text-xs text-rose-600">
                  {errors.items.root.message}
                </p>
              ) : null}

              {fields.map((field, index) => {
                const itemErrors = errors.items?.[index];
                const lineCalc = totals.items[index];
                return (
                  <div
                    key={field.id}
                    className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label
                            htmlFor={`items.${index}.name`}
                            className="text-xs"
                          >
                            Item Name *
                          </Label>
                          <Input
                            id={`items.${index}.name`}
                            placeholder="e.g. Web Design Retainer"
                            {...register(`items.${index}.name`)}
                          />
                          {itemErrors?.name ? (
                            <p className="text-xs text-rose-600">
                              {itemErrors.name.message}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1">
                          <Label
                            htmlFor={`items.${index}.description`}
                            className="text-xs"
                          >
                            Description
                          </Label>
                          <Input
                            id={`items.${index}.description`}
                            placeholder="Optional HSN/SAC or details"
                            {...register(`items.${index}.description`)}
                          />
                        </div>
                      </div>

                      {fields.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => remove(index)}
                          className="mt-6 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove item ${index + 1}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      <div className="space-y-1">
                        <Label
                          htmlFor={`items.${index}.quantity`}
                          className="text-xs"
                        >
                          Qty
                        </Label>
                        <Input
                          id={`items.${index}.quantity`}
                          type="number"
                          step="0.001"
                          min="0.001"
                          {...register(`items.${index}.quantity`, {
                            valueAsNumber: true,
                          })}
                        />
                        {itemErrors?.quantity ? (
                          <p className="text-xs text-rose-600">
                            {itemErrors.quantity.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <Label
                          htmlFor={`items.${index}.unit_price`}
                          className="text-xs"
                        >
                          Rate (₹)
                        </Label>
                        <Input
                          id={`items.${index}.unit_price`}
                          type="text"
                          inputMode="decimal"
                          defaultValue={paiseToRupeesInput(
                            field.unit_price_paise,
                          )}
                          onChange={(e) => {
                            setValue(
                              `items.${index}.unit_price_paise`,
                              parseRupeeInputToPaise(e.target.value),
                              { shouldValidate: true },
                            );
                          }}
                        />
                      </div>

                      <div className="space-y-1">
                        <Label
                          htmlFor={`items.${index}.discount`}
                          className="text-xs"
                        >
                          Disc (₹)
                        </Label>
                        <Input
                          id={`items.${index}.discount`}
                          type="text"
                          inputMode="decimal"
                          defaultValue={paiseToRupeesInput(field.discount_paise)}
                          onChange={(e) => {
                            setValue(
                              `items.${index}.discount_paise`,
                              parseRupeeInputToPaise(e.target.value),
                              { shouldValidate: true },
                            );
                          }}
                        />
                        {itemErrors?.discount_paise ? (
                          <p className="text-xs text-rose-600">
                            {itemErrors.discount_paise.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <Label
                          htmlFor={`items.${index}.tax_rate_bps`}
                          className="text-xs"
                        >
                          GST %
                        </Label>
                        <select
                          id={`items.${index}.tax_rate_bps`}
                          disabled={watchedValues.tax_type === "none"}
                          {...register(`items.${index}.tax_rate_bps`, {
                            valueAsNumber: true,
                          })}
                          className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          {GST_RATE_OPTIONS.map((opt) => (
                            <option key={opt.bps} value={opt.bps}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-2 flex flex-col justify-end sm:col-span-1 sm:text-right">
                        <span className="text-[11px] text-slate-400">
                          Line Total
                        </span>
                        <span className="text-sm font-semibold text-slate-900 tabular-nums">
                          {lineCalc ? formatINR(lineCalc.lineTotalPaise) : "₹0.00"}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Adjustments, Notes & Terms */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Adjustments &amp; Notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="overall_discount">Overall Discount (₹)</Label>
                  <Input
                    id="overall_discount"
                    type="text"
                    inputMode="decimal"
                    defaultValue={paiseToRupeesInput(
                      defaultValues.discount_paise,
                    )}
                    onChange={(e) => {
                      setValue(
                        "discount_paise",
                        parseRupeeInputToPaise(e.target.value),
                        { shouldValidate: true },
                      );
                    }}
                  />
                  {errors.discount_paise ? (
                    <p className="text-xs text-rose-600">
                      {errors.discount_paise.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="additional_charges">
                    Additional Charges (₹)
                  </Label>
                  <Input
                    id="additional_charges"
                    type="text"
                    inputMode="decimal"
                    defaultValue={paiseToRupeesInput(
                      defaultValues.additional_charges_paise,
                    )}
                    onChange={(e) => {
                      setValue(
                        "additional_charges_paise",
                        parseRupeeInputToPaise(e.target.value),
                        { shouldValidate: true },
                      );
                    }}
                  />
                  {errors.additional_charges_paise ? (
                    <p className="text-xs text-rose-600">
                      {errors.additional_charges_paise.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="notes">Notes</Label>
                  <textarea
                    id="notes"
                    rows={3}
                    placeholder="Thank you for your business!"
                    {...register("notes")}
                    className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="terms">Terms &amp; Conditions</Label>
                  <textarea
                    id="terms"
                    rows={3}
                    placeholder="Payment due within 15 days."
                    {...register("terms")}
                    className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Live Preview */}
        <div
          className={cn(
            "xl:sticky xl:top-6 xl:col-span-5",
            mobileTab === "edit" ? "hidden xl:block" : "block",
          )}
        >
          <InvoicePreview
            business={business}
            customer={selectedCustomer}
            invoiceNumber={initialInvoice?.invoice_number ?? null}
            referenceNumber={watchedValues.reference_number}
            invoiceDate={watchedValues.invoice_date}
            dueDate={watchedValues.due_date}
            status="draft"
            taxType={watchedValues.tax_type}
            items={previewItems}
            subtotalPaise={totals.subtotalPaise}
            taxPaise={totals.taxPaise}
            cgstPaise={totals.cgstPaise}
            sgstPaise={totals.sgstPaise}
            igstPaise={totals.igstPaise}
            discountPaise={totals.discountPaise}
            additionalChargesPaise={totals.additionalChargesPaise}
            totalPaise={totals.totalPaise}
            notes={watchedValues.notes}
            terms={watchedValues.terms}
            paymentInformation={settings?.payment_information}
          />
        </div>
      </div>

      {/* Inline + New Customer Dialog */}
      <CustomerFormDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onSuccess={handleInlineCustomerCreated}
      />
    </div>
  );
}
