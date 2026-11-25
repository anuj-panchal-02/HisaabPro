"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { updatePassword } from "@/actions/auth";
import { AuthAlert, PasswordInput } from "@/components/auth/auth-feedback";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { resetPasswordSchema, type ResetPasswordInput } from "@/lib/schemas/auth";

export function ResetPasswordForm() {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: ResetPasswordInput) {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const result = await updatePassword(values);
      if (result.success) {
        setSuccessMessage(
          result.message ?? "Your password has been updated. You can continue to your workspace.",
        );
      } else {
        setServerError(result.error ?? "Unable to update password. Please try again.");
      }
    } catch {
      setServerError("Something went wrong while updating your password. Please try again.");
    }
  }

  return (
    <Card className="border-slate-200/80 shadow-sm">
      <CardHeader className="space-y-1.5">
        <CardTitle className="text-xl text-slate-950">Set a new password</CardTitle>
        <CardDescription>
          Choose a strong password for your HisaabPro account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {successMessage ? (
          <div className="space-y-4">
            <AuthAlert variant="success" message={successMessage} />
            <Link
              href="/dashboard"
              className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800"
            >
              Continue to dashboard
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {serverError ? <AuthAlert variant="error" message={serverError} /> : null}

            <div className="space-y-1.5">
              <Label htmlFor="reset-password">New password</Label>
              <PasswordInput
                id="reset-password"
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                aria-invalid={Boolean(errors.password)}
                {...register("password")}
              />
              {errors.password ? (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reset-confirm-password">Confirm new password</Label>
              <PasswordInput
                id="reset-confirm-password"
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                aria-invalid={Boolean(errors.confirmPassword)}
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
              className="w-full bg-slate-900 text-white hover:bg-slate-800"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Updating password...
                </>
              ) : (
                "Update password"
              )}
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center border-t border-slate-100 pt-5 text-sm text-muted-foreground">
        <span>
          Need a fresh reset link?{" "}
          <Link
            href="/forgot-password"
            className="font-medium text-indigo-600 transition-colors hover:text-indigo-700 hover:underline"
          >
            Request again
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}
