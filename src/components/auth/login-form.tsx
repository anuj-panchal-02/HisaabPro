"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { signIn } from "@/actions/auth";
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
import { signInSchema, type SignInInput } from "@/lib/schemas/auth";

export function LoginForm() {
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo");
  const callbackError = searchParams.get("error");

  const [serverError, setServerError] = React.useState<string | null>(
    callbackError === "auth_callback_error"
      ? "We couldn't verify your link. It may have expired—please sign in or request a new one."
      : null,
  );

  const {
    register,
    handleSubmit,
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
    try {
      const result = await signIn(values, redirectTo);
      if (result && !result.success) {
        setServerError(result.error ?? "Unable to sign in. Please try again.");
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

  return (
    <Card className="border-slate-200/80 shadow-sm">
      <CardHeader className="space-y-1.5">
        <CardTitle className="text-xl text-slate-950">Welcome back</CardTitle>
        <CardDescription>
          Sign in to manage your GST invoices, customers, and payments.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError ? <AuthAlert variant="error" message={serverError} /> : null}

          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email address</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.in"
              aria-invalid={Boolean(errors.email)}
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
                className="text-xs font-medium text-indigo-600 transition-colors hover:text-indigo-700 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              placeholder="Enter your password"
              aria-invalid={Boolean(errors.password)}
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
            className="w-full bg-slate-900 text-white hover:bg-slate-800"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Signing in...
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center border-t border-slate-100 pt-5 text-sm text-muted-foreground">
        <span>
          New to HisaabPro?{" "}
          <Link
            href="/register"
            className="font-medium text-indigo-600 transition-colors hover:text-indigo-700 hover:underline"
          >
            Create an account
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}
