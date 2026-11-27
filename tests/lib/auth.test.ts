import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSignUp = vi.fn();
const mockResend = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockRedirect = vi.fn((path: string): never => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      signUp: mockSignUp,
      resend: mockResend,
      signInWithPassword: mockSignInWithPassword,
    },
  })),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => mockRedirect(path),
}));

vi.mock("@/lib/env", () => ({
  getPublicEnv: () => ({
    NEXT_PUBLIC_APP_URL: "https://hisaabpro.in",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  }),
}));

import { resendConfirmationEmail, signIn, signUp } from "@/actions/auth";
import { isGuestOnlyRoute, isProtectedRoute } from "@/lib/auth/routes";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
  signInSchema,
  signUpSchema,
} from "@/lib/schemas/auth";

describe("auth route classification", () => {
  it("marks workspace and onboarding routes as protected", () => {
    for (const path of [
      "/dashboard",
      "/invoices",
      "/invoices/new",
      "/invoices/123/edit",
      "/customers",
      "/customers/abc",
      "/payments",
      "/reports",
      "/settings",
      "/onboarding",
    ]) {
      expect(isProtectedRoute(path)).toBe(true);
    }
  });

  it("allows landing, auth, callback, and public shared invoice routes", () => {
    for (const path of [
      "/",
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/auth/callback",
      "/i/token-123",
      "/dashboard-public-lookalike",
    ]) {
      expect(isProtectedRoute(path)).toBe(false);
    }
  });

  it("identifies login and register as guest-only routes without blocking reset-password", () => {
    expect(isGuestOnlyRoute("/login")).toBe(true);
    expect(isGuestOnlyRoute("/register")).toBe(true);
    expect(isGuestOnlyRoute("/reset-password")).toBe(false);
    expect(isGuestOnlyRoute("/forgot-password")).toBe(false);
    expect(isGuestOnlyRoute("/auth/callback")).toBe(false);
  });
});

describe("auth schemas & redirect sanitization", () => {
  it("validates signInSchema", () => {
    expect(
      signInSchema.safeParse({ email: " owner@hisaab.in ", password: "secret" }).success,
    ).toBe(true);
    expect(
      signInSchema.safeParse({ email: "not-an-email", password: "secret" }).success,
    ).toBe(false);
    expect(
      signInSchema.safeParse({ email: "owner@hisaab.in", password: "" }).success,
    ).toBe(false);
  });

  it("enforces matching 8+ char passwords on signUpSchema and resetPasswordSchema", () => {
    expect(
      signUpSchema.safeParse({
        email: "owner@hisaab.in",
        password: "password123",
        confirmPassword: "password123",
      }).success,
    ).toBe(true);

    const mismatch = signUpSchema.safeParse({
      email: "owner@hisaab.in",
      password: "password123",
      confirmPassword: "password456",
    });
    expect(mismatch.success).toBe(false);

    const short = resetPasswordSchema.safeParse({
      password: "short",
      confirmPassword: "short",
    });
    expect(short.success).toBe(false);
  });

  it("validates forgotPasswordSchema", () => {
    expect(forgotPasswordSchema.safeParse({ email: "a@b.in" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "" }).success).toBe(false);
  });

  it("rejects open redirect paths including control-character bypasses and allows internal relative paths", () => {
    expect(sanitizeRedirectPath("/invoices/new?draft=1")).toBe("/invoices/new?draft=1");
    expect(sanitizeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\t/evil.com")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\n/evil.com")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\r/evil.com")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/invoices\u0000/1")).toBe("/dashboard");
    expect(sanitizeRedirectPath(undefined)).toBe("/dashboard");
  });
});

describe("signUp redirectTo funnel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("preserves sanitized redirectTo in emailRedirectTo callback and immediate session redirect", async () => {
    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: "u-1", identities: [{}] }, session: null },
      error: null,
    });

    const emailConfirmResult = await signUp(
      {
        email: "owner@hisaab.in",
        password: "password123",
        confirmPassword: "password123",
      },
      "/pricing",
    );

    expect(emailConfirmResult.success).toBe(true);
    expect(mockSignUp).toHaveBeenCalledWith({
      email: "owner@hisaab.in",
      password: "password123",
      options: {
        emailRedirectTo:
          "https://hisaabpro.in/auth/callback?next=%2Fonboarding%3FredirectTo%3D%252Fpricing",
      },
    });
    const callbackUrl = new URL(
      mockSignUp.mock.calls[0][0].options.emailRedirectTo,
    );
    expect(callbackUrl.searchParams.get("next")).toBe(
      "/onboarding?redirectTo=%2Fpricing",
    );

    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: "u-2", identities: [{}] }, session: { access_token: "tok" } },
      error: null,
    });

    await expect(
      signUp(
        {
          email: "owner2@hisaab.in",
          password: "password123",
          confirmPassword: "password123",
        },
        "/pricing",
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/onboarding?redirectTo=%2Fpricing");
  });

  it("falls back to /onboarding when redirectTo is unsafe or omitted", async () => {
    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: "u-3", identities: [{}] }, session: { access_token: "tok" } },
      error: null,
    });

    await expect(
      signUp(
        {
          email: "owner3@hisaab.in",
          password: "password123",
          confirmPassword: "password123",
        },
        "https://evil.example/phish",
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/onboarding");

    const callbackUrl = new URL(
      mockSignUp.mock.calls[0][0].options.emailRedirectTo,
    );
    expect(callbackUrl.searchParams.get("next")).toBe("/onboarding");
  });

  it("resends signup verification emails with onboarding redirect and flags unconfirmed logins", async () => {
    mockResend.mockResolvedValueOnce({ error: null });

    const resent = await resendConfirmationEmail("owner@hisaab.in", "/pricing");
    expect(resent.success).toBe(true);
    expect(mockResend).toHaveBeenCalledWith({
      type: "signup",
      email: "owner@hisaab.in",
      options: {
        emailRedirectTo:
          "https://hisaabpro.in/auth/callback?next=%2Fonboarding%3FredirectTo%3D%252Fpricing",
      },
    });

    const invalid = await resendConfirmationEmail("not-an-email");
    expect(invalid.success).toBe(false);

    mockSignInWithPassword.mockResolvedValueOnce({
      error: { message: "Email not confirmed" },
    });
    const loginResult = await signIn({
      email: "owner@hisaab.in",
      password: "password123",
    });
    expect(loginResult.success).toBe(false);
    expect(loginResult.needsEmailConfirmation).toBe(true);
  });
});
