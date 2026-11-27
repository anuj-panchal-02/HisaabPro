"use server";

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
  needsEmailConfirmation?: boolean;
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

function getAppOrigin(): string {
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
  return new URL(NEXT_PUBLIC_APP_URL).origin;
}

function buildOnboardingRedirect(redirectTo?: string | null): {
  onboardingPath: string;
  emailRedirectTo: string;
} {
  const safeRedirect = sanitizeRedirectPath(redirectTo, "");
  const onboardingPath = safeRedirect
    ? `/onboarding?redirectTo=${encodeURIComponent(safeRedirect)}`
    : "/onboarding";
  const origin = getAppOrigin();
  return {
    onboardingPath,
    emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(onboardingPath)}`,
  };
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
    const needsEmailConfirmation = error.message
      .toLowerCase()
      .includes("email not confirmed");
    return {
      success: false,
      error: mapSupabaseAuthError(error.message),
      needsEmailConfirmation,
    };
  }

  redirect(sanitizeRedirectPath(redirectTo, "/dashboard"));
}

/**
 * Registers a new user with email and password, sending an onboarding confirmation link if required.
 */
export async function signUp(
  input: SignUpInput,
  redirectTo?: string | null,
): Promise<AuthActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please review the highlighted fields and try again.",
    );
  }

  const { onboardingPath, emailRedirectTo } = buildOnboardingRedirect(redirectTo);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo,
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
    redirect(onboardingPath);
  }

  return {
    success: true,
    message:
      "Account created! Check your email inbox for a confirmation link to activate your workspace.",
  };
}

/**
 * Resends the signup verification email with the same onboarding callback redirect.
 */
export async function resendConfirmationEmail(
  email: string,
  redirectTo?: string | null,
): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) {
    return validationErrorResult(
      parsed.error.flatten().fieldErrors,
      "Please enter a valid email address.",
    );
  }

  const { emailRedirectTo } = buildOnboardingRedirect(redirectTo);
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: {
      emailRedirectTo,
    },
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
      "Verification email resent! Please check your inbox and spam or promotions folder.",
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

  const origin = getAppOrigin();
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
