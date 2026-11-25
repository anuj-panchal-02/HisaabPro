"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getPublicEnv } from "@/lib/env";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
  signInSchema,
  signUpSchema,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type SignInInput,
  type SignUpInput,
} from "@/lib/schemas/auth";
import { createClient } from "@/lib/supabase/server";

export interface AuthActionResult {
  success: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

function mapSupabaseAuthError(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("invalid login credentials")) {
    return "Invalid email or password. Please try again.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Please confirm your email address before signing in.";
  }
  if (normalized.includes("user already registered")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (normalized.includes("rate limit") || normalized.includes("too many requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (normalized.includes("same password") || normalized.includes("different from the old password")) {
    return "Please choose a new password that is different from your previous password.";
  }
  return message;
}

function validationErrorResult(
  fieldErrors: Record<string, string[] | undefined>,
  fallbackMessage: string,
): AuthActionResult {
  const cleaned: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(fieldErrors)) {
    if (value && value.length > 0) {
      cleaned[key] = value;
    }
  }
  const firstError = Object.values(cleaned)[0]?.[0] ?? fallbackMessage;
  return {
    success: false,
    error: firstError,
    fieldErrors: cleaned,
  };
}

async function getAppOrigin(): Promise<string> {
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
  try {
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
    if (host) {
      const protocol =
        headerList.get("x-forwarded-proto") ??
        (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
      return `${protocol}://${host}`;
    }
  } catch {
    // Fall back to configured public app URL when request headers are unavailable.
  }
  return NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
}

/**
 * Authenticates an existing user with email and password and redirects to their workspace.
 */
export async function signIn(
  input: SignInInput,
  redirectTo?: string | null,
): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please enter a valid email and password.",
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return {
      success: false,
      error: mapSupabaseAuthError(error.message),
    };
  }

  redirect(sanitizeRedirectPath(redirectTo, "/dashboard"));
}

/**
 * Registers a new user with email and password, sending an onboarding confirmation link if required.
 */
export async function signUp(input: SignUpInput): Promise<AuthActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted fields and try again.",
    );
  }

  const origin = await getAppOrigin();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    return {
      success: false,
      error: mapSupabaseAuthError(error.message),
    };
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      success: false,
      error: "An account with this email already exists. Please sign in instead.",
    };
  }

  if (data.session) {
    redirect("/onboarding");
  }

  return {
    success: true,
    message:
      "Account created! Check your email inbox for a confirmation link to activate your workspace.",
  };
}

/**
 * Signs out the current user and returns them to the login screen.
 */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/**
 * Sends a password reset link via Supabase Auth that returns to `/reset-password`.
 */
export async function requestPasswordReset(
  input: ForgotPasswordInput,
): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please enter a valid email address.",
    );
  }

  const origin = await getAppOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  if (error) {
    return {
      success: false,
      error: mapSupabaseAuthError(error.message),
    };
  }

  return {
    success: true,
    message:
      "If an account exists for that email, we've sent instructions to reset your password.",
  };
}

/**
 * Updates the authenticated user's password after a recovery link or from account settings.
 */
export async function updatePassword(
  input: ResetPasswordInput,
): Promise<AuthActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the password fields and try again.",
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "Your reset session is invalid or has expired. Please request a new reset link.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      success: false,
      error: mapSupabaseAuthError(error.message),
    };
  }

  return {
    success: true,
    message: "Your password has been updated. You can continue to your workspace.",
  };
}
