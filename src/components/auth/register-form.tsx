"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { signUp } from "@/actions/auth";
import { AuthAlert, PasswordInput } from "@/components/auth/auth-feedback";
import { Button, buttonVariants } from "@/components/ui/button";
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
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="space-y-1.5">
        <CardTitle className="text-xl text-foreground">
          Create your workspace
        </CardTitle>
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
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "h-10 w-full justify-center shadow-xs",
              )}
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
              className="h-10 w-full cursor-pointer shadow-xs"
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
            className="font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
          >
            Sign in
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}
