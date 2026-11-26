"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { signUp } from "@/actions/auth";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  sanitizeRedirectPath,
  signUpSchema,
  type SignUpInput,
} from "@/lib/schemas/auth";

export function RegisterForm() {
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo");
  const safeRedirectTo = sanitizeRedirectPath(redirectTo, "");
  const loginHref = safeRedirectTo
    ? `/login?redirectTo=${encodeURIComponent(safeRedirectTo)}`
    : "/login";

  const [serverError, setServerError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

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
    try {
      const result = await signUp(values, redirectTo);
      if (result.success) {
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

  return (
    <Card className="border-slate-200/80 shadow-sm">
      <CardHeader className="space-y-1.5">
        <CardTitle className="text-xl text-slate-950">Create your workspace</CardTitle>
        <CardDescription>
          Start sending GST-ready invoices on WhatsApp in under 5 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {successMessage ? (
          <div className="space-y-4">
            <AuthAlert variant="success" message={successMessage} />
            <Link
              href={loginHref}
              className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800"
            >
              Go to sign in
            </Link>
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
                  Creating account...
                </>
              ) : (
                "Create account"
              )}
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center border-t border-slate-100 pt-5 text-sm text-muted-foreground">
        <span>
          Already have an account?{" "}
          <Link
            href={loginHref}
            className="font-medium text-indigo-600 transition-colors hover:text-indigo-700 hover:underline"
          >
            Sign in
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}
