import type { AnchorHTMLAttributes, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

let mockSearchParams = "";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockSearchParams),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  ),
}));

import AuthLayout from "@/app/(auth)/layout";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LoginForm } from "@/components/auth/login-form";
import { RegisterForm } from "@/components/auth/register-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { OnboardingForm } from "@/components/onboarding/onboarding-form";

function renderAuth(node: ReactNode) {
  return renderToStaticMarkup(<AuthLayout>{node}</AuthLayout>);
}

describe("Phase 3B auth and onboarding UI", () => {
  it("renders light-mode auth layout and preserves redirectTo in LoginForm and RegisterForm", () => {
    mockSearchParams = "redirectTo=/pricing";

    const loginHtml = renderAuth(<LoginForm />);
    expect(loginHtml).not.toContain("bg-slate-950");
    expect(loginHtml).not.toContain("bg-slate-900");
    expect(loginHtml).toContain("Welcome back");
    expect(loginHtml).toContain('href="/register?redirectTo=%2Fpricing"');
    expect(loginHtml).toContain('href="/forgot-password"');

    const registerHtml = renderAuth(<RegisterForm />);
    expect(registerHtml).toContain("Create your workspace");
    expect(registerHtml).toContain('href="/login?redirectTo=%2Fpricing"');
    expect(registerHtml).not.toContain("Supabase Auth");
  });

  it("renders forgot-password and reset-password forms cleanly", () => {
    mockSearchParams = "";
    const forgotHtml = renderAuth(<ForgotPasswordForm />);
    expect(forgotHtml).toContain("Reset your password");
    expect(forgotHtml).toContain("Send reset link");

    const resetHtml = renderAuth(<ResetPasswordForm />);
    expect(resetHtml).toContain("Set a new password");
    expect(resetHtml).toContain("Update password");
  });

  it("renders structured 3-section OnboardingForm with locked INR currency and redirectTo", () => {
    const html = renderToStaticMarkup(
      <OnboardingForm defaultEmail="owner@acme.in" redirectTo="/pricing" />,
    );

    expect(html).toContain("1. Business Identity &amp; Logo");
    expect(html).toContain("2. Registered Address &amp; GST");
    expect(html).toContain("3. Invoice Numbering &amp; Currency");
    expect(html).toContain("INR (₹)");
    expect(html).toContain('value="/pricing"');
    expect(html).toContain("Complete Setup &amp; Go to Dashboard");
  });
});
