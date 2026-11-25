import { describe, expect, it } from "vitest";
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
