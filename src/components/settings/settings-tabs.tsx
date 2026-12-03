"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  CreditCard,
  Eraser,
  FileText,
  ImagePlus,
  Landmark,
  Loader2,
  Lock,
  LogOut,
  Mail,
  PenTool,
  Percent,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { signOut, updatePassword } from "@/actions/auth";
import {
  removeBusinessLogoAction,
  removeBusinessSignatureAction,
  updateBusinessProfileAction,
  updateBusinessSignatureAction,
  updateInvoicePreferencesAction,
  updatePaymentInfoAction,
  updateTaxSettingsAction,
  type BusinessActionResult,
} from "@/actions/business";
import { AuthAlert, PasswordInput } from "@/components/auth/auth-feedback";
import { BillingSettingsTab } from "@/components/billing/billing-settings-tab";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { canUseSignature } from "@/lib/billing/entitlements";
import type { BusinessBillingContext } from "@/lib/queries/billing";
import type { ResolvedBusinessSettings } from "@/lib/queries/settings";
import { resetPasswordSchema, type ResetPasswordInput } from "@/lib/schemas/auth";
import {
  ALLOWED_GST_RATE_BPS,
  businessProfileSchema,
  INDIAN_STATES,
  invoicePreferencesSchema,
  LOCKED_CURRENCY,
  paymentInformationSchema,
  taxPreferencesSchema,
  validateLogoFileMeta,
  type BusinessProfileInput,
  type InvoicePreferencesInput,
  type PaymentInformationInput,
  type TaxPreferencesInput,
} from "@/lib/schemas/business";
import { cn } from "@/lib/utils";
import type { Business, TaxType } from "@/types/database";
import { useForm, useWatch } from "react-hook-form";

export type SettingsTabId =
  | "profile"
  | "invoice"
  | "tax"
  | "payment"
  | "billing"
  | "account";

const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "profile", label: "Business Profile", icon: Building2 },
  { id: "invoice", label: "Invoice Preferences", icon: FileText },
  { id: "tax", label: "Tax Settings", icon: Percent },
  { id: "payment", label: "Payment Information", icon: Landmark },
  { id: "billing", label: "Billing", icon: CreditCard },
  { id: "account", label: "Account Settings", icon: ShieldCheck },
];

const TEXTAREA_CLASS_NAME =
  "flex min-h-[88px] w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20";

const GST_RATE_LABELS: Record<(typeof ALLOWED_GST_RATE_BPS)[number], string> = {
  0: "0% (Exempt / Nil)",
  500: "5% GST",
  1200: "12% GST",
  1800: "18% GST",
  2800: "28% GST",
};

const TAX_TYPE_LABELS: Record<TaxType, string> = {
  cgst_sgst: "CGST + SGST (Intra-state)",
  igst: "IGST (Inter-state)",
  none: "No Tax",
};

export interface SettingsTabsProps {
  business: Business;
  settings: ResolvedBusinessSettings;
  userEmail: string | null;
  billingContext?: BusinessBillingContext;
  checkoutStatus?: string | null;
  initialTab?: SettingsTabId;
}

const FALLBACK_BILLING_CONTEXT: BusinessBillingContext = {
  subscription: null,
  effectiveTier: "free",
  isWarningPastDue: false,
  finalizedInvoicesThisMonth: 0,
  activeCustomersCount: 0,
};

function applyServerFieldErrors<TField extends string>(
  fieldErrors: Record<string, string[]> | undefined,
  allowedFields: ReadonlySet<TField>,
  setError: (name: TField, error: { type: string; message: string }) => void,
): void {
  if (!fieldErrors) return;
  for (const [field, messages] of Object.entries(fieldErrors)) {
    const firstMessage = messages[0];
    if (firstMessage && allowedFields.has(field as TField)) {
      setError(field as TField, { type: "server", message: firstMessage });
    }
  }
}

function BusinessProfileTab({
  business,
  initialSignatureUrl,
  signatureUnlocked,
  onSaved,
}: {
  business: Business;
  initialSignatureUrl: string | null;
  signatureUnlocked: boolean;
  onSaved: () => void;
}) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [fileInputKey, setFileInputKey] = React.useState(0);
  const [savedLogoUrl, setSavedLogoUrl] = React.useState<string | null>(
    business.logo_url,
  );
  const [logoFile, setLogoFile] = React.useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = React.useState<string | null>(
    null,
  );
  const [logoError, setLogoError] = React.useState<string | null>(null);
  const [isRemovingLogo, setIsRemovingLogo] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  const profileFields = React.useMemo(
    () =>
      new Set<keyof BusinessProfileInput>([
        "business_name",
        "owner_name",
        "phone",
        "email",
        "address",
        "state",
        "pincode",
        "gstin",
        "currency",
      ]),
    [],
  );

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BusinessProfileInput>({
    resolver: zodResolver(businessProfileSchema),
    defaultValues: {
      business_name: business.business_name,
      owner_name: business.owner_name,
      phone: business.phone ?? "",
      email: business.email ?? "",
      address: business.address ?? "",
      state: business.state ?? "",
      pincode: business.pincode ?? "",
      gstin: business.gstin ?? "",
      currency: LOCKED_CURRENCY,
    },
  });

  React.useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  function clearStagedLogo() {
    setLogoFile(null);
    setLogoPreviewUrl(null);
    setLogoError(null);
    setFileInputKey((prev) => prev + 1);
  }

  function handleLogoSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      clearStagedLogo();
      return;
    }

    const metaError = validateLogoFileMeta({
      size: file.size,
      type: file.type,
    });
    if (metaError) {
      setLogoFile(null);
      setLogoPreviewUrl(null);
      setLogoError(metaError);
      event.target.value = "";
      return;
    }

    setLogoError(null);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  }

  async function handleRemoveSavedLogo() {
    setFeedback(null);
    setLogoError(null);
    setIsRemovingLogo(true);
    try {
      const result = await removeBusinessLogoAction();
      if (!result.success) {
        setFeedback({
          variant: "error",
          message: result.error ?? "Unable to remove logo.",
        });
        return;
      }
      clearStagedLogo();
      setSavedLogoUrl(null);
      setFeedback({
        variant: "success",
        message: result.message ?? "Business logo removed.",
      });
      onSaved();
    } finally {
      setIsRemovingLogo(false);
    }
  }

  async function onSubmit(values: BusinessProfileInput) {
    setFeedback(null);
    setLogoError(null);

    const formData = new FormData();
    formData.set("business_name", values.business_name);
    formData.set("owner_name", values.owner_name);
    formData.set("phone", values.phone);
    formData.set("state", values.state);
    formData.set("email", values.email ?? "");
    formData.set("address", values.address ?? "");
    formData.set("pincode", values.pincode ?? "");
    formData.set("gstin", (values.gstin ?? "").toUpperCase());
    formData.set("currency", LOCKED_CURRENCY);
    if (logoFile) {
      formData.set("logo", logoFile);
    }

    const result: BusinessActionResult =
      await updateBusinessProfileAction(formData);
    if (!result.success) {
      if (result.fieldErrors?.logo?.[0]) {
        setLogoError(result.fieldErrors.logo[0]);
      }
      applyServerFieldErrors(result.fieldErrors, profileFields, setError);
      setFeedback({
        variant: "error",
        message:
          result.error ??
          "Please review the highlighted fields and try again.",
      });
      return;
    }

    if (result.logoUrl !== undefined) {
      setSavedLogoUrl(result.logoUrl);
    }
    clearStagedLogo();
    setFeedback({
      variant: "success",
      message: result.message ?? "Business profile updated.",
    });
    onSaved();
  }

  const displayedLogo = logoPreviewUrl ?? savedLogoUrl;

  return (
    <div className="space-y-6">
      <Card>
      <CardHeader className="border-b border-border pb-4 sm:pb-5">
        <CardTitle>Business Profile</CardTitle>
        <CardDescription>
          Manage your business identity, GSTIN, address, and logo shown on
          invoices and PDFs.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          {feedback ? (
            <AuthAlert variant={feedback.variant} message={feedback.message} />
          ) : null}

          {/* Logo management */}
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              {displayedLogo ? (
                <Image
                  src={displayedLogo}
                  alt={business.business_name}
                  width={64}
                  height={64}
                  unoptimized
                  className="size-16 shrink-0 rounded-xl border border-border bg-card object-cover"
                />
              ) : (
                <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-border bg-card text-muted-foreground">
                  <Building2 className="size-7" />
                </div>
              )}

              <div className="space-y-1">
                <Label
                  htmlFor="settings-business-logo"
                  className="text-sm font-medium text-foreground"
                >
                  Business Logo
                </Label>
                <p className="text-xs text-muted-foreground">
                  PNG, JPG, or WebP up to 2 MB. Stored securely for your
                  workspace.
                </p>
                {logoFile ? (
                  <p className="text-xs font-medium text-primary">
                    Selected: {logoFile.name} (click Save Business Profile to
                    apply)
                  </p>
                ) : null}
                {logoError ? (
                  <p className="text-xs font-medium text-destructive">
                    {logoError}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                key={fileInputKey}
                ref={fileInputRef}
                id="settings-business-logo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoSelect}
                className="sr-only"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="size-4" />
                {displayedLogo ? "Replace logo" : "Upload logo"}
              </Button>

              {logoFile ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearStagedLogo}
                >
                  Cancel selection
                </Button>
              ) : null}

              {savedLogoUrl && !logoFile ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isRemovingLogo}
                  onClick={handleRemoveSavedLogo}
                  className="text-muted-foreground hover:text-destructive"
                >
                  {isRemovingLogo ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  Remove logo
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-business-name">
                Business name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="settings-business-name"
                aria-invalid={Boolean(errors.business_name)}
                {...register("business_name")}
              />
              {errors.business_name ? (
                <p className="text-xs text-destructive">
                  {errors.business_name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-owner-name">
                Owner / contact name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="settings-owner-name"
                aria-invalid={Boolean(errors.owner_name)}
                {...register("owner_name")}
              />
              {errors.owner_name ? (
                <p className="text-xs text-destructive">
                  {errors.owner_name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-phone">
                Phone number (WhatsApp){" "}
                <span className="text-destructive">*</span>
              </Label>
              <Input
                id="settings-phone"
                type="tel"
                aria-invalid={Boolean(errors.phone)}
                {...register("phone")}
              />
              {errors.phone ? (
                <p className="text-xs text-destructive">
                  {errors.phone.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-email">Business email</Label>
              <Input
                id="settings-email"
                type="email"
                aria-invalid={Boolean(errors.email)}
                {...register("email")}
              />
              {errors.email ? (
                <p className="text-xs text-destructive">
                  {errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="settings-address">Business address</Label>
              <Input
                id="settings-address"
                aria-invalid={Boolean(errors.address)}
                {...register("address")}
              />
              {errors.address ? (
                <p className="text-xs text-destructive">
                  {errors.address.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-state">
                State / Union Territory{" "}
                <span className="text-destructive">*</span>
              </Label>
              <Select
                id="settings-state"
                aria-invalid={Boolean(errors.state)}
                {...register("state")}
              >
                <option value="">Select state or union territory</option>
                {INDIAN_STATES.map((stateName) => (
                  <option key={stateName} value={stateName}>
                    {stateName}
                  </option>
                ))}
              </Select>
              {errors.state ? (
                <p className="text-xs text-destructive">
                  {errors.state.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-pincode">PIN code</Label>
              <Input
                id="settings-pincode"
                inputMode="numeric"
                maxLength={6}
                aria-invalid={Boolean(errors.pincode)}
                {...register("pincode")}
              />
              {errors.pincode ? (
                <p className="text-xs text-destructive">
                  {errors.pincode.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="settings-gstin">GSTIN</Label>
              <Input
                id="settings-gstin"
                maxLength={15}
                placeholder="27AABCU9603R1ZM (optional)"
                className="uppercase placeholder:normal-case"
                aria-invalid={Boolean(errors.gstin)}
                {...register("gstin")}
              />
              {errors.gstin ? (
                <p className="text-xs text-destructive">
                  {errors.gstin.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  15-character GST Identification Number displayed on tax
                  invoices.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-sm">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Lock className="size-4 text-muted-foreground" />
              <span>Workspace currency</span>
            </div>
            <Badge variant="outline" className="bg-card font-medium text-foreground">
              INR (₹)
            </Badge>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving profile...
                </>
              ) : (
                "Save Business Profile"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

      <AuthorisedSignatureCard
        businessName={business.business_name}
        initialSignatureUrl={initialSignatureUrl}
        signatureUnlocked={signatureUnlocked}
        onSaved={onSaved}
      />
    </div>
  );
}

function AuthorisedSignatureCard({
  businessName,
  initialSignatureUrl,
  signatureUnlocked,
  onSaved,
}: {
  businessName: string;
  initialSignatureUrl: string | null;
  signatureUnlocked: boolean;
  onSaved: () => void;
}) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [savedSignatureUrl, setSavedSignatureUrl] = React.useState<string | null>(
    initialSignatureUrl,
  );
  const [showDrawPad, setShowDrawPad] = React.useState(false);
  const [isDrawing, setIsDrawing] = React.useState(false);
  const [hasStroke, setHasStroke] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState<"upload" | "remove" | null>(
    null,
  );
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  async function uploadSignatureFile(file: File) {
    setFeedback(null);
    setBusyAction("upload");
    try {
      const fd = new FormData();
      fd.set("signature", file);
      const result = await updateBusinessSignatureAction(fd);
      if (!result.success) {
        setFeedback({
          variant: "error",
          message: result.error ?? "Unable to save signature.",
        });
        return;
      }
      setSavedSignatureUrl(result.signatureUrl ?? null);
      setShowDrawPad(false);
      setHasStroke(false);
      setFeedback({
        variant: "success",
        message: result.message ?? "Authorised signature updated.",
      });
      onSaved();
    } finally {
      setBusyAction(null);
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const metaErr = validateLogoFileMeta({ size: file.size, type: file.type });
    if (metaErr) {
      setFeedback({
        variant: "error",
        message: metaErr.replace(/logo/gi, "signature"),
      });
      return;
    }
    void uploadSignatureFile(file);
  }

  async function handleRemoveSignature() {
    setFeedback(null);
    setBusyAction("remove");
    try {
      const result = await removeBusinessSignatureAction();
      if (!result.success) {
        setFeedback({
          variant: "error",
          message: result.error ?? "Unable to remove signature.",
        });
        return;
      }
      setSavedSignatureUrl(null);
      setFeedback({
        variant: "success",
        message: result.message ?? "Authorised signature removed.",
      });
      onSaved();
    } finally {
      setBusyAction(null);
    }
  }

  function getCanvasCoords(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(event.pointerId);
    const { x, y } = getCanvasCoords(event);
    ctx.strokeStyle = "#09090B";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasStroke(true);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { x, y } = getCanvasCoords(event);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function handlePointerUp() {
    if (isDrawing) {
      setIsDrawing(false);
    }
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  }

  async function saveDrawnSignature() {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/png"),
    );
    if (!blob) {
      setFeedback({
        variant: "error",
        message: "Unable to export drawn signature. Please try again.",
      });
      return;
    }
    const file = new File([blob], "signature.png", { type: "image/png" });
    await uploadSignatureFile(file);
  }

  return (
    <Card>
      <CardHeader className="border-b border-border pb-4 sm:pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <span>Authorised Signature</span>
              <Badge variant={signatureUnlocked ? "default" : "secondary"}>
                Pro Feature
              </Badge>
            </CardTitle>
            <CardDescription className="mt-1">
              Print your digital signature above &ldquo;Authorised Signatory&rdquo;
              on invoice previews, shared links, and downloaded PDFs.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-6">
        {feedback ? (
          <AuthAlert variant={feedback.variant} message={feedback.message} />
        ) : null}

        {!signatureUnlocked ? (
          <div className="flex flex-col gap-4 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Lock className="size-4" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Unlock Digital Signature &amp; Remove HisaabPro Watermark
                </p>
                <p className="text-xs text-muted-foreground">
                  Free invoices carry a subtle HisaabPro watermark. Upgrade to Pro
                  to upload or draw your authorised signature and send clean,
                  white-label PDFs.
                </p>
              </div>
            </div>
            <Link
              href="/pricing"
              className={cn(buttonVariants({ size: "sm" }), "shrink-0")}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              Upgrade to Pro
            </Link>
          </div>
        ) : null}

        <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-16 w-44 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-white px-3 py-1.5">
              {savedSignatureUrl && signatureUnlocked ? (
                <Image
                  src={savedSignatureUrl}
                  alt={`${businessName} authorised signature`}
                  width={150}
                  height={48}
                  unoptimized
                  className="max-h-11 w-auto object-contain"
                />
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  No signature added
                </span>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                For {businessName}
              </p>
              <p className="text-xs text-muted-foreground">
                PNG, JPG, or WebP up to 2 MB (transparent PNG recommended), or
                draw directly below.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id="settings-business-signature"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              disabled={!signatureUnlocked || busyAction !== null}
              className="sr-only"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!signatureUnlocked || busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              {busyAction === "upload" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ImagePlus className="size-4" />
              )}
              {savedSignatureUrl ? "Replace image" : "Upload image"}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!signatureUnlocked || busyAction !== null}
              onClick={() => setShowDrawPad((prev) => !prev)}
            >
              <PenTool className="size-4" />
              {showDrawPad ? "Close pad" : "Draw signature"}
            </Button>

            {savedSignatureUrl && signatureUnlocked ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void handleRemoveSignature()}
                className="text-muted-foreground hover:text-destructive"
              >
                {busyAction === "remove" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Trash2 className="size-4" />
                )}
                Remove
              </Button>
            ) : null}
          </div>
        </div>

        {showDrawPad && signatureUnlocked ? (
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                Sign inside the box below using your mouse or touch screen
              </p>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={clearCanvas}
              >
                <Eraser className="size-3.5" />
                Clear
              </Button>
            </div>
            <canvas
              ref={canvasRef}
              width={420}
              height={120}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="h-28 w-full max-w-md cursor-crosshair touch-none rounded-lg border border-dashed border-border bg-white"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowDrawPad(false);
                  clearCanvas();
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!hasStroke || busyAction !== null}
                onClick={() => void saveDrawnSignature()}
              >
                {busyAction === "upload" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Save Drawn Signature
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function InvoicePreferencesTab({
  business,
  settings,
  onSaved,
}: {
  business: Business;
  settings: ResolvedBusinessSettings;
  onSaved: () => void;
}) {
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  const invoiceFields = React.useMemo(
    () =>
      new Set<keyof InvoicePreferencesInput>([
        "invoice_prefix",
        "next_invoice_seq",
        "default_due_days",
        "default_notes",
        "default_terms",
      ]),
    [],
  );

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<InvoicePreferencesInput>({
    resolver: zodResolver(invoicePreferencesSchema),
    defaultValues: {
      invoice_prefix: business.invoice_prefix,
      next_invoice_seq: business.next_invoice_seq,
      default_due_days: settings.invoice_preferences.default_due_days,
      default_notes: settings.invoice_preferences.default_notes,
      default_terms: settings.invoice_preferences.default_terms,
    },
  });

  const watchedPrefix = useWatch({ control, name: "invoice_prefix" });
  const watchedSeq = useWatch({ control, name: "next_invoice_seq" });
  const previewSeq =
    typeof watchedSeq === "number" && Number.isFinite(watchedSeq) && watchedSeq >= 1
      ? Math.trunc(watchedSeq)
      : business.next_invoice_seq;
  const previewNumber = `${(watchedPrefix || business.invoice_prefix).trim()}${String(previewSeq).padStart(4, "0")}`;

  async function onSubmit(values: InvoicePreferencesInput) {
    setFeedback(null);
    const result = await updateInvoicePreferencesAction(values);
    if (!result.success) {
      applyServerFieldErrors(result.fieldErrors, invoiceFields, setError);
      setFeedback({
        variant: "error",
        message:
          result.error ??
          "Please review the highlighted invoice preferences and try again.",
      });
      return;
    }

    setFeedback({
      variant: "success",
      message: result.message ?? "Invoice preferences updated.",
    });
    onSaved();
  }

  return (
    <Card>
      <CardHeader className="border-b border-border pb-4 sm:pb-5">
        <CardTitle>Invoice Preferences</CardTitle>
        <CardDescription>
          Configure invoice numbering, default payment terms, and pre-filled
          notes for new invoices.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          {feedback ? (
            <AuthAlert variant={feedback.variant} message={feedback.message} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-invoice-prefix">
                Invoice prefix <span className="text-destructive">*</span>
              </Label>
              <Input
                id="settings-invoice-prefix"
                maxLength={20}
                aria-invalid={Boolean(errors.invoice_prefix)}
                {...register("invoice_prefix")}
              />
              {errors.invoice_prefix ? (
                <p className="text-xs text-destructive">
                  {errors.invoice_prefix.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Next invoice preview:{" "}
                  <span className="font-mono font-medium text-foreground">
                    {previewNumber}
                  </span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-next-seq">
                Next invoice sequence number
              </Label>
              <Input
                id="settings-next-seq"
                type="number"
                min={business.next_invoice_seq}
                step={1}
                aria-invalid={Boolean(errors.next_invoice_seq)}
                {...register("next_invoice_seq", { valueAsNumber: true })}
              />
              {errors.next_invoice_seq ? (
                <p className="text-xs text-destructive">
                  {errors.next_invoice_seq.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Current sequence: {business.next_invoice_seq}. Cannot be set
                  lower than the current counter.
                </p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2 sm:max-w-xs">
              <Label htmlFor="settings-default-due-days">
                Default due days (1–365){" "}
                <span className="text-destructive">*</span>
              </Label>
              <Input
                id="settings-default-due-days"
                type="number"
                min={1}
                max={365}
                step={1}
                aria-invalid={Boolean(errors.default_due_days)}
                {...register("default_due_days", { valueAsNumber: true })}
              />
              {errors.default_due_days ? (
                <p className="text-xs text-destructive">
                  {errors.default_due_days.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="settings-default-notes">Default notes</Label>
              <textarea
                id="settings-default-notes"
                rows={3}
                placeholder="Thank you for your business!"
                aria-invalid={Boolean(errors.default_notes)}
                className={TEXTAREA_CLASS_NAME}
                {...register("default_notes")}
              />
              {errors.default_notes ? (
                <p className="text-xs text-destructive">
                  {errors.default_notes.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="settings-default-terms">
                Default terms &amp; conditions
              </Label>
              <textarea
                id="settings-default-terms"
                rows={3}
                placeholder="Payment is due within 15 days from the invoice date."
                aria-invalid={Boolean(errors.default_terms)}
                className={TEXTAREA_CLASS_NAME}
                {...register("default_terms")}
              />
              {errors.default_terms ? (
                <p className="text-xs text-destructive">
                  {errors.default_terms.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving preferences...
                </>
              ) : (
                "Save Invoice Preferences"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function TaxSettingsTab({
  settings,
  onSaved,
}: {
  settings: ResolvedBusinessSettings;
  onSaved: () => void;
}) {
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  const taxFields = React.useMemo(
    () =>
      new Set<keyof TaxPreferencesInput>([
        "gst_enabled",
        "default_tax_type",
        "default_tax_rate_bps",
      ]),
    [],
  );

  const {
    register,
    control,
    setValue,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TaxPreferencesInput>({
    resolver: zodResolver(taxPreferencesSchema),
    defaultValues: {
      gst_enabled: settings.tax_preferences.gst_enabled,
      default_tax_type: settings.tax_preferences.default_tax_type,
      default_tax_rate_bps: settings.tax_preferences.default_tax_rate_bps,
    },
  });

  const gstEnabled = useWatch({ control, name: "gst_enabled" });

  function handleGstToggle(checked: boolean) {
    setValue("gst_enabled", checked, { shouldDirty: true });
    if (!checked) {
      setValue("default_tax_type", "none", { shouldDirty: true });
      setValue("default_tax_rate_bps", 0, { shouldDirty: true });
    } else {
      setValue("default_tax_type", "cgst_sgst", { shouldDirty: true });
      setValue("default_tax_rate_bps", 1800, { shouldDirty: true });
    }
  }

  async function onSubmit(values: TaxPreferencesInput) {
    setFeedback(null);
    const result = await updateTaxSettingsAction(values);
    if (!result.success) {
      applyServerFieldErrors(result.fieldErrors, taxFields, setError);
      setFeedback({
        variant: "error",
        message:
          result.error ?? "Please review the highlighted tax settings.",
      });
      return;
    }

    setFeedback({
      variant: "success",
      message: result.message ?? "Tax settings updated.",
    });
    onSaved();
  }

  return (
    <Card>
      <CardHeader className="border-b border-border pb-4 sm:pb-5">
        <CardTitle>Tax Settings</CardTitle>
        <CardDescription>
          Choose default GST preferences applied when creating new invoices. You
          can still override tax per invoice.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          {feedback ? (
            <AuthAlert variant={feedback.variant} message={feedback.message} />
          ) : null}

          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-border bg-muted/40 p-4">
            <div className="space-y-1">
              <span className="text-sm font-medium text-foreground">
                Enable GST on new invoices
              </span>
              <p className="text-xs text-muted-foreground">
                When disabled, new invoices default to No Tax (0% GST).
              </p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(gstEnabled)}
              onChange={(event) => handleGstToggle(event.target.checked)}
              className="mt-0.5 size-4 rounded border-input accent-primary focus:ring-ring"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-default-tax-type">Default tax mode</Label>
              <Select
                id="settings-default-tax-type"
                disabled={!gstEnabled}
                aria-invalid={Boolean(errors.default_tax_type)}
                {...register("default_tax_type")}
              >
                {(Object.keys(TAX_TYPE_LABELS) as TaxType[]).map((taxType) => (
                  <option key={taxType} value={taxType}>
                    {TAX_TYPE_LABELS[taxType]}
                  </option>
                ))}
              </Select>
              {errors.default_tax_type ? (
                <p className="text-xs text-destructive">
                  {errors.default_tax_type.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-default-tax-rate">
                Default GST rate
              </Label>
              <Select
                id="settings-default-tax-rate"
                disabled={!gstEnabled}
                aria-invalid={Boolean(errors.default_tax_rate_bps)}
                {...register("default_tax_rate_bps", { valueAsNumber: true })}
              >
                {ALLOWED_GST_RATE_BPS.map((bps) => (
                  <option key={bps} value={bps}>
                    {GST_RATE_LABELS[bps]}
                  </option>
                ))}
              </Select>
              {errors.default_tax_rate_bps ? (
                <p className="text-xs text-destructive">
                  {errors.default_tax_rate_bps.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving tax settings...
                </>
              ) : (
                "Save Tax Settings"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function PaymentInformationTab({
  settings,
  onSaved,
}: {
  settings: ResolvedBusinessSettings;
  onSaved: () => void;
}) {
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  const paymentFields = React.useMemo(
    () =>
      new Set<keyof PaymentInformationInput>([
        "upi_id",
        "upi_name",
        "bank_name",
        "account_holder",
        "account_number",
        "ifsc_code",
        "branch",
      ]),
    [],
  );

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PaymentInformationInput>({
    resolver: zodResolver(paymentInformationSchema),
    defaultValues: {
      upi_id: settings.payment_information.upi_id ?? "",
      upi_name: settings.payment_information.upi_name ?? "",
      bank_name: settings.payment_information.bank_name ?? "",
      account_holder: settings.payment_information.account_holder ?? "",
      account_number: settings.payment_information.account_number ?? "",
      ifsc_code: settings.payment_information.ifsc_code ?? "",
      branch: settings.payment_information.branch ?? "",
    },
  });

  async function onSubmit(values: PaymentInformationInput) {
    setFeedback(null);
    const result = await updatePaymentInfoAction(values);
    if (!result.success) {
      applyServerFieldErrors(result.fieldErrors, paymentFields, setError);
      setFeedback({
        variant: "error",
        message:
          result.error ?? "Please review the highlighted payment details.",
      });
      return;
    }

    setFeedback({
      variant: "success",
      message: result.message ?? "Payment information updated.",
    });
    onSaved();
  }

  return (
    <Card>
      <CardHeader className="border-b border-border pb-4 sm:pb-5">
        <CardTitle>Payment Information</CardTitle>
        <CardDescription>
          Add your UPI and bank transfer details. These are displayed on invoice
          previews, generated PDFs, and public invoice links.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          {feedback ? (
            <AuthAlert variant={feedback.variant} message={feedback.message} />
          ) : null}

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-foreground">UPI Details</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-upi-id">UPI ID</Label>
                <Input
                  id="settings-upi-id"
                  placeholder="business@okicici"
                  aria-invalid={Boolean(errors.upi_id)}
                  {...register("upi_id")}
                />
                {errors.upi_id ? (
                  <p className="text-xs text-destructive">
                    {errors.upi_id.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-upi-name">UPI display name</Label>
                <Input
                  id="settings-upi-name"
                  placeholder="Sharma Enterprises"
                  aria-invalid={Boolean(errors.upi_name)}
                  {...register("upi_name")}
                />
                {errors.upi_name ? (
                  <p className="text-xs text-destructive">
                    {errors.upi_name.message}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-4 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-foreground">
              Bank Account Details
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-bank-name">Bank name</Label>
                <Input
                  id="settings-bank-name"
                  placeholder="HDFC Bank"
                  aria-invalid={Boolean(errors.bank_name)}
                  {...register("bank_name")}
                />
                {errors.bank_name ? (
                  <p className="text-xs text-destructive">
                    {errors.bank_name.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-account-holder">
                  Account holder name
                </Label>
                <Input
                  id="settings-account-holder"
                  placeholder="Sharma Enterprises"
                  aria-invalid={Boolean(errors.account_holder)}
                  {...register("account_holder")}
                />
                {errors.account_holder ? (
                  <p className="text-xs text-destructive">
                    {errors.account_holder.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-account-number">Account number</Label>
                <Input
                  id="settings-account-number"
                  placeholder="50200012345678"
                  className="font-mono"
                  aria-invalid={Boolean(errors.account_number)}
                  {...register("account_number")}
                />
                {errors.account_number ? (
                  <p className="text-xs text-destructive">
                    {errors.account_number.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-ifsc-code">IFSC code</Label>
                <Input
                  id="settings-ifsc-code"
                  maxLength={11}
                  placeholder="HDFC0001234"
                  className="font-mono uppercase placeholder:normal-case"
                  aria-invalid={Boolean(errors.ifsc_code)}
                  {...register("ifsc_code")}
                />
                {errors.ifsc_code ? (
                  <p className="text-xs text-destructive">
                    {errors.ifsc_code.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="settings-branch">Branch name</Label>
                <Input
                  id="settings-branch"
                  placeholder="Andheri West, Mumbai"
                  aria-invalid={Boolean(errors.branch)}
                  {...register("branch")}
                />
                {errors.branch ? (
                  <p className="text-xs text-destructive">
                    {errors.branch.message}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving payment info...
                </>
              ) : (
                "Save Payment Information"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function AccountSettingsTab({ userEmail }: { userEmail: string | null }) {
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  const passwordFields = React.useMemo(
    () => new Set<keyof ResetPasswordInput>(["password", "confirmPassword"]),
    [],
  );

  const {
    register,
    reset,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: ResetPasswordInput) {
    setFeedback(null);
    const result = await updatePassword(values);
    if (!result.success) {
      applyServerFieldErrors(result.fieldErrors, passwordFields, setError);
      setFeedback({
        variant: "error",
        message:
          result.error ?? "Unable to update your password. Please try again.",
      });
      return;
    }

    reset();
    setFeedback({
      variant: "success",
      message: result.message ?? "Your password has been updated.",
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="border-b border-border pb-4 sm:pb-5">
          <CardTitle>Signed-in Account</CardTitle>
          <CardDescription>
            Your sign-in email and password security controls.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Mail className="size-5" />
              </span>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Signed-in email
                </p>
                <p className="text-sm font-semibold text-foreground">
                  {userEmail ?? "Unavailable"}
                </p>
              </div>
            </div>

            <form action={signOut}>
              <Button type="submit" variant="outline">
                <LogOut className="size-4" />
                Sign Out
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border pb-4 sm:pb-5">
          <CardTitle>Change Password</CardTitle>
          <CardDescription>
            Choose a strong password of at least 8 characters for your account.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6">
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="max-w-md space-y-4"
            noValidate
          >
            {feedback ? (
              <AuthAlert variant={feedback.variant} message={feedback.message} />
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="settings-new-password">New password</Label>
              <PasswordInput
                id="settings-new-password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                aria-invalid={Boolean(errors.password)}
                {...register("password")}
              />
              {errors.password ? (
                <p className="text-xs text-destructive">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-confirm-password">
                Confirm new password
              </Label>
              <PasswordInput
                id="settings-confirm-password"
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                aria-invalid={Boolean(errors.confirmPassword)}
                {...register("confirmPassword")}
              />
              {errors.confirmPassword ? (
                <p className="text-xs text-destructive">
                  {errors.confirmPassword.message}
                </p>
              ) : null}
            </div>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Updating password...
                </>
              ) : (
                "Update Password"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

const VALID_SETTINGS_TABS = new Set<SettingsTabId>(
  SETTINGS_TABS.map((tab) => tab.id),
);

export function SettingsTabs({
  business,
  settings,
  userEmail,
  billingContext = FALLBACK_BILLING_CONTEXT,
  checkoutStatus = null,
  initialTab = "profile",
}: SettingsTabsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTabParam = searchParams?.get("tab");
  const urlTab =
    urlTabParam && VALID_SETTINGS_TABS.has(urlTabParam as SettingsTabId)
      ? (urlTabParam as SettingsTabId)
      : null;
  const resolvedTab = urlTab ?? initialTab;
  const [activeTab, setOptimisticTab] = React.useOptimistic(resolvedTab);
  const activeTabRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    activeTabRef.current?.scrollIntoView?.({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [activeTab]);

  function handleTabChange(nextTab: SettingsTabId) {
    React.startTransition(() => {
      setOptimisticTab(nextTab);
    });
    router.replace(`/settings?tab=${nextTab}`, { scroll: false });
  }

  function handleSaved() {
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure your business profile, invoice defaults, GST rates, payment
          details, billing plan, and account security.
        </p>
      </div>

      {/* 6-Tab Bar */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex gap-1.5 overflow-x-auto rounded-xl border border-border bg-card p-1.5 shadow-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={isActive ? activeTabRef : undefined}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {activeTab === "profile" ? (
          <BusinessProfileTab
            business={business}
            initialSignatureUrl={
              settings.invoice_preferences.signature_url ?? null
            }
            signatureUnlocked={canUseSignature(billingContext.effectiveTier)}
            onSaved={handleSaved}
          />
        ) : null}
        {activeTab === "invoice" ? (
          <InvoicePreferencesTab
            business={business}
            settings={settings}
            onSaved={handleSaved}
          />
        ) : null}
        {activeTab === "tax" ? (
          <TaxSettingsTab settings={settings} onSaved={handleSaved} />
        ) : null}
        {activeTab === "payment" ? (
          <PaymentInformationTab settings={settings} onSaved={handleSaved} />
        ) : null}
        {activeTab === "billing" ? (
          <BillingSettingsTab
            billing={billingContext}
            checkoutStatus={checkoutStatus}
          />
        ) : null}
        {activeTab === "account" ? (
          <AccountSettingsTab userEmail={userEmail} />
        ) : null}
      </div>
    </div>
  );
}
