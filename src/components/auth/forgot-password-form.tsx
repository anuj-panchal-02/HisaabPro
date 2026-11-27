"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2 } from "lucide-react";
import { requestPasswordReset } from "@/actions/auth";
import { AuthAlert } from "@/components/auth/auth-feedback";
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
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/lib/schemas/auth";

export function ForgotPasswordForm() {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const result = await requestPasswordReset(values);
      if (result.success) {
        setSuccessMessage(
          result.message ??
            "If an account exists for that email, we've sent password reset instructions.",
        );
      } else {
        setServerError(result.error ?? "Unable to send reset link. Please try again.");
      }
    } catch {
      setServerError("Something went wrong. Please try again.");
    }
  }

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="space-y-1.5">
        <h1
          data-slot="card-title"
          className="text-xl leading-none font-semibold tracking-tight text-foreground"
        >
          Reset your password
        </h1>
        <CardDescription>
          Enter the email linked to your HisaabPro account and we&apos;ll send a
          reset link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError ? <AuthAlert variant="error" message={serverError} /> : null}
          {successMessage ? <AuthAlert variant="success" message={successMessage} /> : null}

          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email address</Label>
            <Input
              id="forgot-email"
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

          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="h-11 w-full cursor-pointer shadow-xs"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Sending reset link...
              </>
            ) : (
              "Send reset link"
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center border-t border-border/70 pt-5 text-sm text-muted-foreground">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 px-2 py-1.5 font-medium text-foreground/80 transition-colors hover:text-foreground sm:py-0.5"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}
