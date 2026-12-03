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
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  calculateInvoiceTotals,
  calculateLineItem,
  computeLineSubtotalPaise,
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
  initialCustomerId?: string;
  signatureUnlocked?: boolean;
  showBranding?: boolean;
}

function addDaysIso(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day) + Math.max(0, days) * 86_400_000;
  return new Date(utc).toISOString().slice(0, 10);
}

type ParsedRupeeResult =
  | { kind: "ok"; paise: number }
  | { kind: "partial"; paise: number }
  | { kind: "invalid"; error: string };

function tryParseRupeeInput(raw: string): ParsedRupeeResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "ok", paise: 0 };
  }

  const cleaned = trimmed.replace(/₹/g, "").replace(/,/g, "").trim();
  if (!cleaned) {
    return { kind: "ok", paise: 0 };
  }

  // Handle incomplete decimal mid-typing (e.g. "1250." or ".") without zeroing totals.
  if (cleaned === ".") {
    return { kind: "partial", paise: 0 };
  }

  if (cleaned.endsWith(".") && /^\d+\.$/.test(cleaned)) {
    try {
      const parsed = rupeesToPaise(cleaned.slice(0, -1));
      return parsed >= 0
        ? { kind: "partial", paise: parsed }
        : { kind: "invalid", error: "Amount cannot be negative" };
    } catch {
      return { kind: "invalid", error: "Enter a valid amount" };
    }
  }

  if (cleaned.startsWith("-")) {
    return { kind: "invalid", error: "Amount cannot be negative" };
  }

  try {
    const parsed = rupeesToPaise(cleaned);
    if (parsed < 0) {
      return { kind: "invalid", error: "Amount cannot be negative" };
    }
    return { kind: "ok", paise: parsed };
  } catch {
    return { kind: "invalid", error: "Enter a valid rupee amount" };
  }
}

function RupeeInput({
  id,
  valuePaise,
  onPaiseChange,
  onValidityChange,
  "aria-invalid": ariaInvalid,
  className,
}: {
  id: string;
  valuePaise: number;
  onPaiseChange: (paise: number) => void;
  onValidityChange?: (error: string | null) => void;
  "aria-invalid"?: boolean;
  className?: string;
}) {
  const [draftText, setDraftText] = React.useState(() =>
    paiseToRupeesInput(valuePaise),
  );
  const [focused, setFocused] = React.useState(false);
  const [parseError, setParseError] = React.useState<string | null>(null);

  const displayedValue = focused ? draftText : paiseToRupeesInput(valuePaise);

  const handleFocus = () => {
    setDraftText(paiseToRupeesInput(valuePaise));
    setParseError(null);
    setFocused(true);
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    setDraftText(raw);
    const res = tryParseRupeeInput(raw);
    if (res.kind === "invalid") {
      setParseError(res.error);
      onValidityChange?.(res.error);
      return;
    }
    setParseError(null);
    onValidityChange?.(null);
    onPaiseChange(res.paise);
  };

  const handleBlur = () => {
    setFocused(false);
    const res = tryParseRupeeInput(draftText);
    setParseError(null);
    onValidityChange?.(null);
    if (res.kind !== "invalid" && res.paise !== valuePaise) {
      onPaiseChange(res.paise);
    }
  };

  return (
    <div className="space-y-1">
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        aria-invalid={Boolean(ariaInvalid || parseError)}
        className={className}
        value={displayedValue}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
      />
      {parseError ? (
        <p className="text-xs text-destructive">{parseError}</p>
      ) : null}
    </div>
  );
}

function buildDefaultValues(
  businessState: string | null | undefined,
  customers: Customer[],
  settings: BusinessSettingsRow | null,
  initialInvoice?: InvoiceRow,
  initialItems?: InvoiceItemRow[],
  initialCustomerId?: string,
): InvoiceFormInput {
  const todayIst = getTodayIstDate();
  const defaultDueDays = settings?.invoice_preferences?.default_due_days ?? 15;
  const gstEnabled = settings?.tax_preferences?.gst_enabled ?? true;
  const matchedCustomer = initialCustomerId
    ? customers.find((customer) => customer.id === initialCustomerId)
    : undefined;
  const defaultTaxType: TaxType = matchedCustomer
    ? suggestTaxType(businessState, matchedCustomer.state, gstEnabled)
    : gstEnabled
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
    customer_id: matchedCustomer?.id ?? "",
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
    // Non-destructive fallback: preserve valid items & clamp only offending values
    // so editing one line discount doesn't wipe the entire live invoice preview.
    const normalizedItems = safeItems.map((item) => {
      const maxSubtotal = computeLineSubtotalPaise(
        item.quantity,
        item.unitPricePaise,
      );
      return {
        ...item,
        discountPaise: Math.min(item.discountPaise, maxSubtotal),
      };
    });

    try {
      const fallbackLineCalcs = normalizedItems.map((item) =>
        calculateLineItem(
          {
            quantity: item.quantity,
            unitPricePaise: item.unitPricePaise,
            discountPaise: item.discountPaise,
            taxRateBps: item.taxRateBps,
          },
          values.tax_type,
        ),
      );

      let sub = 0;
      let tax = 0;
      for (const line of fallbackLineCalcs) {
        sub += line.taxablePaise;
        tax += line.taxPaise;
      }
      const clampedDiscount = Math.min(safeDiscount, sub + tax);
      const totals = calculateInvoiceTotals(
        normalizedItems.map((item) => ({
          quantity: item.quantity,
          unitPricePaise: item.unitPricePaise,
          discountPaise: item.discountPaise,
          taxRateBps: item.taxRateBps,
        })),
        values.tax_type,
        clampedDiscount,
        safeCharges,
      );

      const previewItems: InvoicePreviewItem[] = normalizedItems.map(
        (item, idx) => {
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
        },
      );

      return {
        totals,
        previewItems,
        calculationError:
          error instanceof Error ? error.message : "Invalid invoice totals",
      };
    } catch {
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
  initialCustomerId,
  signatureUnlocked = false,
  showBranding = true,
}: InvoiceBuilderProps) {
  const router = useRouter();
  const isEditing = Boolean(initialInvoice);
  const gstEnabled = settings?.tax_preferences?.gst_enabled ?? true;
  const defaultTaxRateBps = gstEnabled
    ? (settings?.tax_preferences?.default_tax_rate_bps ?? 1800)
    : 0;

  const errorBannerRef = React.useRef<HTMLDivElement | null>(null);
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerDialogOpen, setCustomerDialogOpen] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<"edit" | "preview">("edit");
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [planLimitReached, setPlanLimitReached] = React.useState(false);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = React.useState<
    "draft" | "finalize" | null
  >(null);

  React.useEffect(() => {
    if (serverError) {
      errorBannerRef.current?.focus();
    }
  }, [serverError]);

  const defaultValues = React.useMemo(
    () =>
      buildDefaultValues(
        business.state,
        initialCustomers,
        settings,
        initialInvoice,
        initialItems,
        initialCustomerId,
      ),
    [
      business.state,
      initialCustomers,
      settings,
      initialInvoice,
      initialItems,
      initialCustomerId,
    ],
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
            className={cn(
              buttonVariants({ variant: "outline", size: "icon" }),
              "size-9 cursor-pointer bg-card text-muted-foreground hover:text-foreground",
            )}
            aria-label="Back to invoices"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {isEditing ? "Edit Draft Invoice" : "New Invoice"}
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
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
            className="h-10 cursor-pointer bg-card sm:h-9"
          >
            {submittingMode === "draft" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            Save Draft
          </Button>

          <Button
            type="button"
            disabled={isBusy}
            onClick={onFinalize}
            className="h-10 cursor-pointer shadow-xs sm:h-9"
          >
            {submittingMode === "finalize" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileCheck2 className="size-4" aria-hidden="true" />
            )}
            Finalize &amp; Issue
          </Button>
        </div>
      </div>

      {/* Feedback banners */}
      {serverError ? (
        <div
          ref={errorBannerRef}
          tabIndex={-1}
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive focus-visible:ring-2 focus-visible:ring-destructive focus-visible:outline-none"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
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
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{calculationError}</span>
        </div>
      ) : null}

      {savedMessage ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{savedMessage}</span>
        </div>
      ) : null}

      {/* Mobile Edit / Preview Switcher */}
      <div className="flex rounded-lg border border-border bg-muted p-1 xl:hidden">
        <button
          type="button"
          aria-pressed={mobileTab === "edit"}
          onClick={() => setMobileTab("edit")}
          className={cn(
            "flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            mobileTab === "edit"
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <PenLine className="size-4" aria-hidden="true" />
          Edit Details
        </button>
        <button
          type="button"
          aria-pressed={mobileTab === "preview"}
          onClick={() => setMobileTab("preview")}
          className={cn(
            "flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            mobileTab === "preview"
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Eye className="size-4" aria-hidden="true" />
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
          <Card className="border-border bg-card">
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
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
                  >
                    <UserPlus className="size-3.5" aria-hidden="true" />
                    + New Customer
                  </button>
                </div>
                <Select
                  id="customer_id"
                  value={watchedValues.customer_id ?? ""}
                  onChange={(e) => handleCustomerSelection(e.target.value)}
                  aria-invalid={Boolean(errors.customer_id)}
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
                </Select>
                {errors.customer_id ? (
                  <p className="text-xs text-destructive">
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
                    aria-invalid={Boolean(errors.invoice_date)}
                    {...register("invoice_date")}
                  />
                  {errors.invoice_date ? (
                    <p className="text-xs text-destructive">
                      {errors.invoice_date.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="due_date">Due Date</Label>
                  <Input
                    id="due_date"
                    type="date"
                    aria-invalid={Boolean(errors.due_date)}
                    {...register("due_date")}
                  />
                  {errors.due_date ? (
                    <p className="text-xs text-destructive">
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
                <Select id="tax_type" {...register("tax_type")}>
                  <option value="cgst_sgst">
                    CGST + SGST (Intra-state — same state)
                  </option>
                  <option value="igst">
                    IGST (Inter-state — different state)
                  </option>
                  <option value="none">No GST / Exempt</option>
                </Select>
                {selectedCustomer?.state && business.state ? (
                  <p className="text-[11px] text-muted-foreground">
                    Business: {business.state} • Customer:{" "}
                    {selectedCustomer.state}
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Line Items */}
          <Card className="border-border bg-card">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Line Items</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer bg-card"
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
                <Plus className="size-3.5" aria-hidden="true" />
                Add Item
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {errors.items?.root ? (
                <p className="text-xs text-destructive">
                  {errors.items.root.message}
                </p>
              ) : null}

              {fields.map((field, index) => {
                const itemErrors = errors.items?.[index];
                const lineCalc = totals.items[index];
                return (
                  <div
                    key={field.id}
                    className="space-y-3 rounded-lg border border-border bg-muted/35 p-3.5"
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
                            aria-invalid={Boolean(itemErrors?.name)}
                            className="bg-card"
                            {...register(`items.${index}.name`)}
                          />
                          {itemErrors?.name ? (
                            <p className="text-xs text-destructive">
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
                            className="bg-card"
                            {...register(`items.${index}.description`)}
                          />
                        </div>
                      </div>

                      {fields.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => remove(index)}
                          className="mt-6 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Remove item ${index + 1}`}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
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
                          aria-invalid={Boolean(itemErrors?.quantity)}
                          className="bg-card tabular-nums"
                          {...register(`items.${index}.quantity`, {
                            valueAsNumber: true,
                          })}
                        />
                        {itemErrors?.quantity ? (
                          <p className="text-xs text-destructive">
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
                        <RupeeInput
                          id={`items.${index}.unit_price`}
                          className="bg-card tabular-nums"
                          valuePaise={
                            watchedValues.items?.[index]?.unit_price_paise ??
                            field.unit_price_paise
                          }
                          aria-invalid={Boolean(itemErrors?.unit_price_paise)}
                          onPaiseChange={(paise) => {
                            setValue(
                              `items.${index}.unit_price_paise`,
                              paise,
                              { shouldValidate: true },
                            );
                          }}
                        />
                        {itemErrors?.unit_price_paise ? (
                          <p className="text-xs text-destructive">
                            {itemErrors.unit_price_paise.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <Label
                          htmlFor={`items.${index}.discount`}
                          className="text-xs"
                        >
                          Disc (₹)
                        </Label>
                        <RupeeInput
                          id={`items.${index}.discount`}
                          aria-invalid={Boolean(itemErrors?.discount_paise)}
                          className="bg-card tabular-nums"
                          valuePaise={
                            watchedValues.items?.[index]?.discount_paise ??
                            field.discount_paise
                          }
                          onPaiseChange={(paise) => {
                            setValue(
                              `items.${index}.discount_paise`,
                              paise,
                              { shouldValidate: true },
                            );
                          }}
                        />
                        {itemErrors?.discount_paise ? (
                          <p className="text-xs text-destructive">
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
                        <Select
                          id={`items.${index}.tax_rate_bps`}
                          disabled={watchedValues.tax_type === "none"}
                          className="px-2.5"
                          {...register(`items.${index}.tax_rate_bps`, {
                            valueAsNumber: true,
                          })}
                        >
                          {GST_RATE_OPTIONS.map((opt) => (
                            <option key={opt.bps} value={opt.bps}>
                              {watchedValues.tax_type === "none"
                                ? "0% (No GST)"
                                : opt.label}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="col-span-2 flex flex-col justify-end sm:col-span-1 sm:text-right">
                        <span className="text-[11px] text-muted-foreground">
                          Line Total
                        </span>
                        <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                          {lineCalc ? formatINR(lineCalc.lineTotalPaise) : "₹0.00"}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Compact Totals Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/25 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
                  <span>
                    Taxable{" "}
                    <strong className="font-mono font-medium text-foreground tabular-nums">
                      {formatINR(totals.subtotalPaise)}
                    </strong>
                  </span>
                  <span>
                    GST{" "}
                    <strong className="font-mono font-medium text-foreground tabular-nums">
                      {formatINR(totals.taxPaise)}
                    </strong>
                  </span>
                  {totals.discountPaise > 0 ? (
                    <span className="text-emerald-700">
                      Disc{" "}
                      <strong className="font-mono font-medium tabular-nums">
                        -{formatINR(totals.discountPaise)}
                      </strong>
                    </span>
                  ) : null}
                  {totals.additionalChargesPaise > 0 ? (
                    <span>
                      Charges{" "}
                      <strong className="font-mono font-medium text-foreground tabular-nums">
                        +{formatINR(totals.additionalChargesPaise)}
                      </strong>
                    </span>
                  ) : null}
                </div>
                <div className="text-sm font-semibold text-foreground">
                  Grand Total{" "}
                  <span className="ml-1 font-mono text-primary tabular-nums">
                    {formatINR(totals.totalPaise)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Adjustments, Notes & Terms */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Adjustments &amp; Notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="overall_discount">
                    Overall Discount (Post-tax ₹)
                  </Label>
                  <RupeeInput
                    id="overall_discount"
                    aria-invalid={Boolean(errors.discount_paise)}
                    className="tabular-nums"
                    valuePaise={
                      watchedValues.discount_paise ??
                      defaultValues.discount_paise
                    }
                    onPaiseChange={(paise) => {
                      setValue("discount_paise", paise, {
                        shouldValidate: true,
                      });
                    }}
                  />
                  {errors.discount_paise ? (
                    <p className="text-xs text-destructive">
                      {errors.discount_paise.message}
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Line discounts reduce GST taxable value; overall discount
                      deducts after tax.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="additional_charges">
                    Additional Charges (₹)
                  </Label>
                  <RupeeInput
                    id="additional_charges"
                    aria-invalid={Boolean(errors.additional_charges_paise)}
                    className="tabular-nums"
                    valuePaise={
                      watchedValues.additional_charges_paise ??
                      defaultValues.additional_charges_paise
                    }
                    onPaiseChange={(paise) => {
                      setValue("additional_charges_paise", paise, {
                        shouldValidate: true,
                      });
                    }}
                  />
                  {errors.additional_charges_paise ? (
                    <p className="text-xs text-destructive">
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
                    className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="terms">Terms &amp; Conditions</Label>
                  <textarea
                    id="terms"
                    rows={3}
                    placeholder="Payment due within 15 days."
                    {...register("terms")}
                    className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Live Preview */}
        <div
          className={cn(
            "xl:sticky xl:top-20 xl:col-span-5 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto",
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
            signatureUrl={
              signatureUnlocked
                ? (settings?.invoice_preferences?.signature_url ?? null)
                : null
            }
            showBranding={showBranding}
          />
        </div>
      </div>

      {/* Sticky Bottom Action Bar */}
      <div
        data-slot="invoice-sticky-actions"
        className="sticky bottom-[4.5rem] z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-md backdrop-blur md:bottom-4"
      >
        <div className="text-sm font-medium text-muted-foreground">
          Grand Total{" "}
          <span className="ml-1 font-mono font-semibold text-foreground tabular-nums">
            {formatINR(totals.totalPaise)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={onSaveDraft}
            className="h-10 cursor-pointer bg-card sm:h-9"
          >
            {submittingMode === "draft" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            Save Draft
          </Button>
          <Button
            type="button"
            disabled={isBusy}
            onClick={onFinalize}
            className="h-10 cursor-pointer shadow-xs sm:h-9"
          >
            {submittingMode === "finalize" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileCheck2 className="size-4" aria-hidden="true" />
            )}
            Finalize &amp; Issue
          </Button>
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
