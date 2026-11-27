"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import {
  AlertCircle,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  Share2,
  X,
} from "lucide-react";
import { regenerateShareTokenAction } from "@/actions/invoices";
import { logReminderInitiatedAction } from "@/actions/reminders";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  buildInvoiceShareMessage,
  buildReminderMessage,
  buildWhatsAppUrl,
  REMINDER_TEMPLATE_OPTIONS,
  type ReminderTemplateType,
} from "@/lib/whatsapp/templates";
import type { EffectiveInvoiceStatus, ReminderType } from "@/types/database";

export interface WhatsAppActionsProps {
  invoiceId: string;
  invoiceNumber: string;
  status: EffectiveInvoiceStatus;
  businessName: string;
  customerName: string;
  customerPhone: string | null;
  totalPaise: number;
  outstandingPaise: number;
  dueDateLabel: string;
  shareToken: string | null;
  appUrl: string;
}

type DialogMode = "share" | "reminder";

const emptySubscribe = () => () => {};

function buildShareUrl(token: string | null, origin: string): string {
  if (!token) {
    return "";
  }
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `${cleanOrigin}/i/${token}`;
}

/**
 * Provides WhatsApp Click-to-Chat invoice sharing and 4 payment reminder templates
 * with live message editing, clipboard/native-share fallbacks, link regeneration,
 * and `initiated`-only reminder logging.
 */
export function WhatsAppActions({
  invoiceId,
  invoiceNumber,
  status,
  businessName,
  customerName,
  customerPhone,
  totalPaise,
  outstandingPaise,
  dueDateLabel,
  shareToken,
  appUrl,
}: WhatsAppActionsProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<DialogMode>("share");
  const [selectedTemplate, setSelectedTemplate] =
    React.useState<ReminderTemplateType>(
      status === "overdue" ? "overdue" : "gentle",
    );
  const [message, setMessage] = React.useState("");
  const [tokenOverride, setTokenOverride] = React.useState<{
    fromProp: string | null;
    token: string | null;
  } | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = React.useState(false);
  const [isRegenerating, setIsRegenerating] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [copiedMessage, setCopiedMessage] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const effectiveOrigin = React.useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => appUrl,
  );
  const canNativeShare = React.useSyncExternalStore(
    emptySubscribe,
    () => typeof navigator.share === "function",
    () => false,
  );

  const activeShareToken =
    tokenOverride && tokenOverride.fromProp === shareToken
      ? tokenOverride.token
      : shareToken;
  const activeShareUrl = buildShareUrl(activeShareToken, effectiveOrigin);

  const composeMessage = React.useCallback(
    (
      targetMode: DialogMode,
      template: ReminderTemplateType,
      shareUrlValue: string,
    ): string => {
      if (targetMode === "share") {
        return buildInvoiceShareMessage({
          customerName,
          businessName,
          invoiceNumber,
          totalPaise,
          dueDateLabel,
          shareUrl: shareUrlValue,
        });
      }
      return buildReminderMessage({
        template,
        customerName,
        businessName,
        invoiceNumber,
        totalPaise,
        outstandingPaise,
        dueDateLabel,
        shareUrl: shareUrlValue,
      });
    },
    [
      businessName,
      customerName,
      dueDateLabel,
      invoiceNumber,
      outstandingPaise,
      totalPaise,
    ],
  );

  function openDialog(targetMode: DialogMode) {
    const defaultTemplate: ReminderTemplateType =
      status === "overdue" ? "overdue" : "gentle";
    setMode(targetMode);
    setSelectedTemplate(defaultTemplate);
    setMessage(composeMessage(targetMode, defaultTemplate, activeShareUrl));
    setConfirmRegenerate(false);
    setCopiedMessage(false);
    setCopiedLink(false);
    setErrorMessage(null);
    setOpen(true);
  }

  function handleTemplateChange(nextTemplate: ReminderTemplateType) {
    setSelectedTemplate(nextTemplate);
    setMessage(composeMessage("reminder", nextTemplate, activeShareUrl));
    setCopiedMessage(false);
    setErrorMessage(null);
  }

  async function handleCopyMessage() {
    if (!message.trim()) {
      return;
    }
    setErrorMessage(null);
    try {
      await navigator.clipboard.writeText(message);
      setCopiedMessage(true);
      window.setTimeout(() => setCopiedMessage(false), 2000);
    } catch {
      setErrorMessage("Unable to copy message to clipboard.");
    }
  }

  async function handleCopyShareLink() {
    if (!activeShareUrl) {
      return;
    }
    setErrorMessage(null);
    try {
      await navigator.clipboard.writeText(activeShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setErrorMessage("Unable to copy share link to clipboard.");
    }
  }

  async function handleRegenerateShareLink() {
    setErrorMessage(null);
    setIsRegenerating(true);
    try {
      const result = await regenerateShareTokenAction(invoiceId);
      if (!result.success) {
        setErrorMessage(result.error ?? "Unable to regenerate share link.");
        setConfirmRegenerate(false);
        return;
      }

      const nextToken = result.shareToken ?? result.invoice?.share_token ?? null;
      const previousUrl = activeShareUrl;
      const nextUrl = buildShareUrl(nextToken, effectiveOrigin);

      setTokenOverride({
        fromProp: shareToken,
        token: nextToken,
      });
      setMessage((prev) => {
        if (previousUrl && prev.includes(previousUrl) && nextUrl) {
          return prev.replaceAll(previousUrl, nextUrl);
        }
        return composeMessage(mode, selectedTemplate, nextUrl);
      });
      setCopiedLink(false);
      setConfirmRegenerate(false);
      router.refresh();
    } finally {
      setIsRegenerating(false);
    }
  }

  async function handleNativeShare() {
    if (!canNativeShare || !message.trim()) {
      return;
    }
    setErrorMessage(null);
    try {
      await navigator.share({
        title: `Invoice ${invoiceNumber} — ${businessName}`,
        text: message,
        url: activeShareUrl || undefined,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setErrorMessage("Unable to open native share sheet on this device.");
    }
  }

  const waUrl = buildWhatsAppUrl(customerPhone, message);
  const canSendReminder = outstandingPaise > 0 && status !== "paid";
  const reminderType: ReminderType =
    mode === "share" ? "invoice_share" : selectedTemplate;

  async function handleOpenWhatsApp() {
    if (!waUrl || !message.trim() || isSubmitting) {
      return;
    }

    setErrorMessage(null);
    window.open(waUrl, "_blank", "noopener,noreferrer");

    setIsSubmitting(true);
    try {
      const result = await logReminderInitiatedAction({
        invoiceId,
        reminderType,
        messagePreview: message.trim(),
      });
      if (!result.success) {
        setErrorMessage(
          result.error ??
            "WhatsApp opened, but we could not record the reminder log.",
        );
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setErrorMessage(
        "WhatsApp opened, but an error occurred while logging this action.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => openDialog("share")}
        className="h-10 cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700 sm:h-9"
      >
        <MessageCircle className="mr-1.5 size-4" />
        Share on WhatsApp
      </Button>

      {canSendReminder ? (
        <Button
          type="button"
          variant="outline"
          title="Choose a payment reminder template and open WhatsApp"
          onClick={() => openDialog("reminder")}
          className="h-10 cursor-pointer sm:h-9"
        >
          <BellRing className="mr-1.5 size-4 text-amber-600" />
          Send Reminder
        </Button>
      ) : null}

      <Dialog.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (isSubmitting || isRegenerating) {
            return;
          }
          setOpen(nextOpen);
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl outline-none transition-all duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-6 py-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  {mode === "share" ? (
                    <MessageCircle className="size-4" />
                  ) : (
                    <BellRing className="size-4" />
                  )}
                </span>
                <div>
                  <Dialog.Title className="text-base font-semibold text-slate-950">
                    {mode === "share"
                      ? "Share Invoice on WhatsApp"
                      : "Send Payment Reminder"}
                  </Dialog.Title>
                  <Dialog.Description className="mt-0.5 text-xs text-slate-500">
                    {invoiceNumber} • {customerName}
                    {customerPhone ? ` (${customerPhone})` : ""}
                  </Dialog.Description>
                </div>
              </div>

              <Dialog.Close
                disabled={isSubmitting || isRegenerating}
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-50"
              >
                <X className="size-4" />
              </Dialog.Close>
            </div>

            <div className="space-y-4 overflow-y-auto px-6 py-5">
              {/* Public Share Link Controls */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700">
                      Public Invoice Link
                    </p>
                    <p
                      title={activeShareUrl || "No share link available"}
                      className="truncate font-mono text-xs text-slate-500"
                    >
                      {activeShareUrl || "Unavailable"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!activeShareUrl || isRegenerating}
                      onClick={handleCopyShareLink}
                    >
                      {copiedLink ? (
                        <Check className="mr-1.5 size-3.5 text-emerald-600" />
                      ) : (
                        <Link2 className="mr-1.5 size-3.5" />
                      )}
                      {copiedLink ? "Link Copied" : "Copy Share Link"}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isRegenerating || isSubmitting}
                      onClick={() => {
                        setErrorMessage(null);
                        setConfirmRegenerate((prev) => !prev);
                      }}
                    >
                      <RefreshCw
                        className={cn(
                          "mr-1.5 size-3.5",
                          isRegenerating && "animate-spin",
                        )}
                      />
                      Regenerate Link
                    </Button>
                  </div>
                </div>

                {confirmRegenerate ? (
                  <div className="mt-3 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      This revokes the previous share link immediately and updates
                      the message below.
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isRegenerating}
                        onClick={() => setConfirmRegenerate(false)}
                      >
                        Keep Link
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isRegenerating}
                        onClick={handleRegenerateShareLink}
                        className="bg-amber-700 text-white hover:bg-amber-800"
                      >
                        {isRegenerating ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : null}
                        Confirm
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Reminder Template Selector */}
              {mode === "reminder" ? (
                <div className="space-y-2">
                  <Label>Reminder Template</Label>
                  <div
                    role="radiogroup"
                    aria-label="Payment reminder template"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {REMINDER_TEMPLATE_OPTIONS.map((option) => {
                      const isSelected = selectedTemplate === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => handleTemplateChange(option.value)}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left transition-colors",
                            isSelected
                              ? "border-indigo-600 bg-indigo-50/70 text-indigo-950"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          )}
                        >
                          <p className="text-xs font-semibold">
                            {option.label}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {option.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Editable Message */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="whatsapp-message-preview">
                    Message Preview (Editable)
                  </Label>
                  <button
                    type="button"
                    onClick={() =>
                      setMessage(
                        composeMessage(mode, selectedTemplate, activeShareUrl),
                      )
                    }
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    Reset template
                  </button>
                </div>
                <textarea
                  id="whatsapp-message-preview"
                  rows={8}
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    setCopiedMessage(false);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 shadow-xs transition-colors outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {/* Missing or invalid customer phone fallback notice */}
              {!waUrl ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">
                      Customer phone number missing or invalid
                    </p>
                    <p className="mt-0.5 text-amber-800">
                      Add a valid 10-digit Indian or international phone number
                      on the customer profile to launch{" "}
                      <span className="font-mono">wa.me</span> directly. You can
                      still copy the message
                      {canNativeShare ? " or use your device share sheet" : ""}
                      .
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Explicit click-to-chat disclosure */}
              <p className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                WhatsApp opens with a prefilled message for you to review and
                send. HisaabPro records when a reminder was initiated, not
                delivery or read status.
              </p>

              {errorMessage ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/70 px-6 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!message.trim()}
                  onClick={handleCopyMessage}
                >
                  {copiedMessage ? (
                    <Check className="mr-1.5 size-4 text-emerald-600" />
                  ) : (
                    <Copy className="mr-1.5 size-4" />
                  )}
                  {copiedMessage ? "Copied" : "Copy Message"}
                </Button>

                {canNativeShare ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!message.trim()}
                    onClick={handleNativeShare}
                  >
                    <Share2 className="mr-1.5 size-4" />
                    Share
                  </Button>
                ) : null}
              </div>

              <Button
                type="button"
                disabled={!waUrl || !message.trim() || isSubmitting}
                onClick={handleOpenWhatsApp}
                className="bg-emerald-600 text-white hover:bg-emerald-700"
              >
                {isSubmitting ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <ExternalLink className="mr-1.5 size-4" />
                )}
                Open WhatsApp
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
