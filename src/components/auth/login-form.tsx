"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, RotateCw } from "lucide-react";
import { resendConfirmationEmail, signIn } from "@/actions/auth";
import { AuthAlert, PasswordInput } from "@/components/auth/auth-feedback";
import { Button } from "@/components/ui/button";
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
  signInSchema,
  type SignInInput,
} from "@/lib/schemas/auth";

export function LoginForm() {
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo");
  const safeRedirectTo = sanitizeRedirectPath(redirectTo, "");
  const registerHref = safeRedirectTo
    ? `/register?redirectTo=${encodeURIComponent(safeRedirectTo)}`
    : "/register";
  const callbackError = searchParams.get("error");

  const [serverError, setServerError] = React.useState<string | null>(
    callbackError === "auth_callback_error"
      ? "We couldn't verify your link. It may have expired—please sign in or request a new one."
      : null,
  );

  const [needsConfirmation, setNeedsConfirmation] = React.useState(false);
  const [resendStatus, setResendStatus] = React.useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);
  const [isResending, setIsResending] = React.useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: SignInInput) {
    setServerError(null);
    setNeedsConfirmation(false);
    setResendStatus(null);
    try {
      const result = await signIn(values, redirectTo);
      if (result && !result.success) {
        setServerError(result.error ?? "Unable to sign in. Please try again.");
        setNeedsConfirmation(Boolean(result.needsEmailConfirmation));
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
      setServerError("Something went wrong while signing in. Please try again.");
    }
  }

  async function handleResendConfirmation() {
    const email = getValues("email").trim();
    if (!email || isResending) return;
    setIsResending(true);
    setResendStatus(null);
    try {
      const result = await resendConfirmationEmail(email, redirectTo);
      setResendStatus({
        variant: result.success ? "success" : "error",
        message:
          result.message ??
          result.error ??
          "Verification email resent! Please check your inbox.",
      });
    } catch {
      setResendStatus({
        variant: "error",
        message: "Unable to resend confirmation email right now.",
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
          Welcome back
        </h1>
        <CardDescription>
          Sign in to manage your GST invoices, customers, and payments.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError ? (
            <div className="space-y-2">
              <AuthAlert variant="error" message={serverError} />
              {needsConfirmation ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResendConfirmation}
                  disabled={isResending}
                  className="w-full cursor-pointer"
                >
                  {isResending ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      Sending verification email...
                    </>
                  ) : (
                    <>
                      <RotateCw className="size-3.5" aria-hidden="true" />
                      Resend verification email
                    </>
                  )}
                </Button>
              ) : null}
              {resendStatus ? (
                <AuthAlert
                  variant={resendStatus.variant}
                  message={resendStatus.message}
                />
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email address</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.in"
              aria-invalid={Boolean(errors.email)}
              className="h-10"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Password</Label>
              <Link
                href="/forgot-password"
                className="inline-flex items-center py-1.5 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline sm:py-0"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              placeholder="Enter your password"
              aria-invalid={Boolean(errors.password)}
              className="h-10"
              {...register("password")}
            />
            {errors.password ? (
              <p className="text-xs text-destructive">{errors.password.message}</p>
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
                Signing in...
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center border-t border-border/70 pt-5 text-sm text-muted-foreground">
        <span>
          New to HisaabPro?{" "}
          <Link
            href={registerHref}
            className="inline-flex items-center px-1 py-1.5 font-medium text-primary transition-colors hover:text-primary/80 hover:underline sm:py-0"
          >
            Create an account
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}
