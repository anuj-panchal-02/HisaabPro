"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, MailCheck, RotateCw } from "lucide-react";
import { resendConfirmationEmail, signUp } from "@/actions/auth";
import { AuthAlert, PasswordInput } from "@/components/auth/auth-feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  sanitizeRedirectPath,
  signUpSchema,
  type SignUpInput,
} from "@/lib/schemas/auth";
import { cn } from "@/lib/utils";

export function RegisterForm() {
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo");
  const safeRedirectTo = sanitizeRedirectPath(redirectTo, "");
  const loginHref = safeRedirectTo
    ? `/login?redirectTo=${encodeURIComponent(safeRedirectTo)}`
    : "/login";

  const [serverError, setServerError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = React.useState<string | null>(null);
  const [isResending, setIsResending] = React.useState(false);
  const [resendFeedback, setResendFeedback] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: {
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: SignUpInput) {
    setServerError(null);
    setSuccessMessage(null);
    setResendFeedback(null);
    try {
      const result = await signUp(values, redirectTo);
      if (result.success) {
        setSubmittedEmail(values.email.trim());
        setCooldownSeconds(60);
        setSuccessMessage(
          result.message ?? "Account created! Please check your email to verify your account.",
        );
      } else {
        setServerError(result.error ?? "Unable to create account. Please try again.");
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
      setServerError("Something went wrong while creating your account. Please try again.");
    }
  }

  async function handleResend() {
    if (!submittedEmail || isResending || cooldownSeconds > 0) return;
    setIsResending(true);
    setResendFeedback(null);
    try {
      const result = await resendConfirmationEmail(submittedEmail, redirectTo);
      if (result.success) {
        setCooldownSeconds(60);
        setResendFeedback({
          variant: "success",
          message:
            result.message ??
            "Verification email resent! Please check your inbox and spam folder.",
        });
      } else {
        setResendFeedback({
          variant: "error",
          message: result.error ?? "Unable to resend confirmation email. Please try again.",
        });
      }
    } catch {
      setResendFeedback({
        variant: "error",
        message: "Something went wrong while resending. Please try again.",
      });
    } finally {
      setIsResending(false);
    }
  }

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="space-y-1.5">
        <h1
          data-slot="card-title"
          className="text-xl leading-none font-semibold tracking-tight text-foreground"
        >
          {successMessage ? "Check your inbox" : "Create your workspace"}
        </h1>
        <CardDescription>
          {successMessage
            ? "One quick click confirms your email and opens business setup."
            : "Start sending GST-ready invoices on WhatsApp in under 5 minutes."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {successMessage ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <MailCheck className="size-4" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="font-medium text-foreground">
                  Verification link sent{submittedEmail ? ` to ${submittedEmail}` : ""}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Open the email from HisaabPro and click{" "}
                  <span className="font-medium text-foreground">
                    Confirm Email &amp; Activate Workspace
                  </span>
                  . Check Spam or Promotions if you don&apos;t see it within a minute.
                </p>
              </div>
            </div>

            {resendFeedback ? (
              <AuthAlert
                variant={resendFeedback.variant}
                message={resendFeedback.message}
              />
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleResend}
              disabled={isResending || cooldownSeconds > 0 || !submittedEmail}
              className="h-10 w-full cursor-pointer"
            >
              {isResending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Resending email...
                </>
              ) : cooldownSeconds > 0 ? (
                `Resend verification email (${cooldownSeconds}s)`
              ) : (
                <>
                  <RotateCw className="size-4" aria-hidden="true" />
                  Resend verification email
                </>
              )}
            </Button>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <Link
                href={loginHref}
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "h-11 flex-1 justify-center shadow-xs",
                )}
              >
                Go to sign in
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={() => {
                  setSuccessMessage(null);
                  setResendFeedback(null);
                  setCooldownSeconds(0);
                }}
                className="h-10 cursor-pointer text-muted-foreground"
              >
                Use another email
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {serverError ? <AuthAlert variant="error" message={serverError} /> : null}

            <div className="space-y-1.5">
              <Label htmlFor="register-email">Work email</Label>
              <Input
                id="register-email"
                type="email"
                autoComplete="email"
                placeholder="owner@business.in"
                aria-invalid={Boolean(errors.email)}
                className="h-10"
                {...register("email")}
              />
              {errors.email ? (
                <p className="text-xs text-destructive">{errors.email.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-password">Password</Label>
              <PasswordInput
                id="register-password"
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                aria-invalid={Boolean(errors.password)}
                className="h-10"
                {...register("password")}
              />
              {errors.password ? (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-confirm-password">Confirm password</Label>
              <PasswordInput
                id="register-confirm-password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                aria-invalid={Boolean(errors.confirmPassword)}
                className="h-10"
                {...register("confirmPassword")}
              />
              {errors.confirmPassword ? (
                <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
              ) : null}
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
                  Creating account...
                </>
              ) : (
                "Create account"
              )}
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center border-t border-border/70 pt-5 text-sm text-muted-foreground">
        <span>
          Already have an account?{" "}
          <Link
            href={loginHref}
            className="inline-flex items-center px-1 py-1.5 font-medium text-primary transition-colors hover:text-primary/80 hover:underline sm:py-0"
          >
            Sign in
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}
