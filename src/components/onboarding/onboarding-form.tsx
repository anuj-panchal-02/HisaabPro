"use client";

import * as React from "react";
import Image from "next/image";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, ImagePlus, Loader2, Lock, Trash2 } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { completeOnboarding } from "@/actions/business";
import { AuthAlert } from "@/components/auth/auth-feedback";
import { Button } from "@/components/ui/button";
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
import {
  DEFAULT_INVOICE_PREFIX,
  INDIAN_STATES,
  LOCKED_CURRENCY,
  onboardingSchema,
  validateLogoFileMeta,
  type OnboardingInput,
} from "@/lib/schemas/business";

interface OnboardingFormProps {
  defaultEmail?: string;
  redirectTo?: string;
}

const ONBOARDING_FIELD_KEYS = new Set<keyof OnboardingInput>([
  "business_name",
  "owner_name",
  "phone",
  "state",
  "email",
  "address",
  "pincode",
  "gstin",
  "invoice_prefix",
  "currency",
]);

export function OnboardingForm({
  defaultEmail = "",
  redirectTo = "/dashboard",
}: OnboardingFormProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [logoFile, setLogoFile] = React.useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = React.useState<string | null>(null);
  const [logoError, setLogoError] = React.useState<string | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      business_name: "",
      owner_name: "",
      phone: "",
      email: defaultEmail,
      address: "",
      state: "",
      pincode: "",
      gstin: "",
      invoice_prefix: DEFAULT_INVOICE_PREFIX,
      currency: LOCKED_CURRENCY,
    },
  });

  const watchedPrefix = useWatch({ control, name: "invoice_prefix" });
  const previewPrefix = watchedPrefix?.trim() || DEFAULT_INVOICE_PREFIX;

  React.useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  function clearLogoSelection() {
    setLogoFile(null);
    setLogoPreviewUrl(null);
    setLogoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      clearLogoSelection();
      return;
    }

    const validationError = validateLogoFileMeta({ size: file.size, type: file.type });
    if (validationError) {
      setLogoFile(null);
      setLogoPreviewUrl(null);
      setLogoError(validationError);
      event.target.value = "";
      return;
    }

    setLogoError(null);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  }

  async function onSubmit(values: OnboardingInput) {
    if (logoFile && logoError) {
      return;
    }
    if (!logoFile && logoError) {
      setLogoError(null);
    }
    setServerError(null);

    const formData = new FormData();
    formData.set("business_name", values.business_name);
    formData.set("owner_name", values.owner_name);
    formData.set("phone", values.phone);
    formData.set("state", values.state);
    formData.set("email", values.email ?? "");
    formData.set("address", values.address ?? "");
    formData.set("pincode", values.pincode ?? "");
    formData.set("gstin", (values.gstin ?? "").toUpperCase());
    formData.set("invoice_prefix", values.invoice_prefix ?? DEFAULT_INVOICE_PREFIX);
    formData.set("currency", LOCKED_CURRENCY);
    formData.set("redirect_to", redirectTo);

    if (logoFile) {
      formData.set("logo", logoFile);
    }

    try {
      const result = await completeOnboarding(formData);
      if (result && !result.success) {
        if (result.fieldErrors) {
          for (const [field, messages] of Object.entries(result.fieldErrors)) {
            const firstMessage = messages[0];
            if (!firstMessage) continue;
            if (field === "logo") {
              setLogoError(firstMessage);
            } else if (ONBOARDING_FIELD_KEYS.has(field as keyof OnboardingInput)) {
              setError(field as keyof OnboardingInput, {
                type: "server",
                message: firstMessage,
              });
            }
          }
        }
        setServerError(result.error ?? "Please review the highlighted fields and try again.");
      }
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "digest" in err &&
        String((err as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")
      ) {
        throw err;
      }
      setServerError("Something went wrong while saving your workspace. Please try again.");
    }
  }

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="border-b border-border/70 pb-5">
        <CardTitle className="text-xl text-foreground">
          Set up your business profile
        </CardTitle>
        <CardDescription>
          This information appears on your GST invoices, payment links, and
          PDFs. You can update it anytime in Settings.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-2">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-8" noValidate>
          <input type="hidden" name="redirect_to" value={redirectTo} />
          {serverError ? <AuthAlert variant="error" message={serverError} /> : null}

          {/* Section 1: Identity & Logo */}
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              1. Business Identity &amp; Logo
            </p>

            {/* Logo upload & preview */}
            <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                {logoPreviewUrl ? (
                  <Image
                    src={logoPreviewUrl}
                    alt="Business logo preview"
                    width={64}
                    height={64}
                    unoptimized
                    className="size-16 shrink-0 rounded-xl border border-border bg-card object-cover"
                  />
                ) : (
                  <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-border bg-card text-muted-foreground">
                    <Building2 className="size-7" aria-hidden="true" />
                  </div>
                )}
                <div className="space-y-1">
                  <Label
                    htmlFor="business-logo"
                    className="text-sm font-medium text-foreground"
                  >
                    Business logo{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    PNG, JPG, or WebP up to 2 MB. Shown at the top of your
                    invoices.
                  </p>
                  {logoError ? (
                    <p className="text-xs font-medium text-destructive">
                      {logoError}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="business-logo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoChange}
                  className="sr-only"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="cursor-pointer bg-card"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="size-4" aria-hidden="true" />
                  {logoFile ? "Change logo" : "Upload logo"}
                </Button>
                {logoFile || logoError ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearLogoSelection}
                    className="cursor-pointer text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    {logoFile ? "Remove" : "Dismiss"}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="business_name">
                  Business name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="business_name"
                  placeholder="e.g. Sharma Enterprises"
                  aria-invalid={Boolean(errors.business_name)}
                  className="h-10"
                  {...register("business_name")}
                />
                {errors.business_name ? (
                  <p className="text-xs text-destructive">
                    {errors.business_name.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="owner_name">
                  Owner / contact name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="owner_name"
                  placeholder="e.g. Rajesh Sharma"
                  aria-invalid={Boolean(errors.owner_name)}
                  className="h-10"
                  {...register("owner_name")}
                />
                {errors.owner_name ? (
                  <p className="text-xs text-destructive">
                    {errors.owner_name.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">
                  Phone number (WhatsApp){" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="9876543210 or +91 98765 43210"
                  aria-invalid={Boolean(errors.phone)}
                  className="h-10"
                  {...register("phone")}
                />
                {errors.phone ? (
                  <p className="text-xs text-destructive">
                    {errors.phone.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email">Business email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="billing@business.in"
                  aria-invalid={Boolean(errors.email)}
                  className="h-10"
                  {...register("email")}
                />
                {errors.email ? (
                  <p className="text-xs text-destructive">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          {/* Section 2: Address & GST */}
          <div className="space-y-4 border-t border-border/70 pt-6">
            <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              2. Registered Address &amp; GST
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="address">Business address</Label>
                <Input
                  id="address"
                  placeholder="Shop/Office No., Street, Locality, City"
                  aria-invalid={Boolean(errors.address)}
                  className="h-10"
                  {...register("address")}
                />
                {errors.address ? (
                  <p className="text-xs text-destructive">
                    {errors.address.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="state">
                  State / Union Territory{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Select
                  id="state"
                  aria-invalid={Boolean(errors.state)}
                  className="h-10"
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
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Used to auto-suggest CGST+SGST vs IGST on invoices.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pincode">PIN code</Label>
                <Input
                  id="pincode"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="400001"
                  aria-invalid={Boolean(errors.pincode)}
                  className="h-10"
                  {...register("pincode")}
                />
                {errors.pincode ? (
                  <p className="text-xs text-destructive">
                    {errors.pincode.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="gstin">GSTIN</Label>
                <Input
                  id="gstin"
                  maxLength={15}
                  placeholder="27AABCU9603R1ZM (optional)"
                  className="h-10 uppercase placeholder:normal-case"
                  aria-invalid={Boolean(errors.gstin)}
                  {...register("gstin")}
                />
                {errors.gstin ? (
                  <p className="text-xs text-destructive">
                    {errors.gstin.message}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Leave blank if you are not GST registered.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section 3: Invoice Numbering & Currency */}
          <div className="space-y-4 border-t border-border/70 pt-6">
            <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              3. Invoice Numbering &amp; Currency
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="invoice_prefix">Invoice number prefix</Label>
                <Input
                  id="invoice_prefix"
                  maxLength={20}
                  placeholder={DEFAULT_INVOICE_PREFIX}
                  aria-invalid={Boolean(errors.invoice_prefix)}
                  className="h-10"
                  {...register("invoice_prefix")}
                />
                {errors.invoice_prefix ? (
                  <p className="text-xs text-destructive">
                    {errors.invoice_prefix.message}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    First invoice preview:{" "}
                    <span className="font-mono font-medium text-foreground">
                      {previewPrefix}0001
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-sm leading-none font-medium text-foreground">
                  Workspace currency
                </span>
                <div className="flex h-10 items-center justify-between rounded-lg border border-border bg-muted/35 px-3.5 text-sm">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Lock className="size-4" aria-hidden="true" />
                    <span>Default INR</span>
                  </div>
                  <span className="rounded-md border border-border bg-card px-2 py-0.5 text-xs font-semibold text-foreground">
                    INR (₹)
                  </span>
                </div>
              </div>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="h-11 w-full cursor-pointer shadow-xs"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Setting up workspace...
              </>
            ) : (
              "Complete Setup & Go to Dashboard"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
