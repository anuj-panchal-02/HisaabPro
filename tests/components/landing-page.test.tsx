import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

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

vi.mock("@/lib/workspace", () => ({
  getWorkspaceStatus: vi.fn().mockResolvedValue({
    isAuthenticated: false,
    business: null,
  }),
}));

import HomePage from "@/app/page";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/marketing/public-site-chrome";

describe("Phase 3A landing page", () => {
  it("renders light-mode hero, GST invoice preview, workflow, and Free/Pro pricing", () => {
    const html = renderToStaticMarkup(<HomePage />);

    // Preserved navigation and signup routes for signed-out visitors
    expect(html).toContain('href="/register"');
    expect(html).toContain('href="/register?redirectTo=/pricing"');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/pricing"');
    expect(html).not.toContain('href="/dashboard"');
    expect(html).not.toContain(">Dashboard<");
    expect(html).not.toContain(">Workspace<");

    // Zero internal implementation jargon in user-facing copy
    expect(html).not.toContain("bigint paise");
    expect(html).not.toContain("Postgres Row-Level Security");
    expect(html).not.toContain("integer-paise");
    expect(html).not.toContain("Integer-paise");

    // Hero & GST invoice preview content
    expect(html).toContain("INV-2026-042");
    expect(html).toContain("₹20,000.00");
    expect(html).toContain("₹3,600.00");
    expect(html).toContain("₹13,600.00");
    expect(html).toContain("WhatsApp Reminder Ready");

    // 3-step workflow section
    expect(html).toContain("60-second GST invoices");
    expect(html).toContain("Deterministic INR PDFs");
    expect(html).toContain("WhatsApp click-to-chat reminders");

    // Integrated Free & Pro pricing section from single source of truth
    expect(html).toContain("₹0");
    expect(html).toContain("₹499");
    expect(html).toContain("₹4,990/yr");
    expect(html).toContain("Save 2 months");
    expect(html).toContain("Cancel anytime from Billing Settings.");
    expect(html).not.toMatch(/stripe/i);

    // Strictly light-mode-only landing hero (replaces dark slate-950 banner)
    expect(html).not.toContain("bg-slate-950");
  });
});

describe("PublicSiteHeader & PublicSiteFooter", () => {
  it("renders guest Sign in and Start free actions without Dashboard/Workspace links", () => {
    const headerHtml = renderToStaticMarkup(
      <PublicSiteHeader
        isAuthenticated={false}
        hasBusiness={false}
        redirectTo="/pricing"
      />,
    );
    const footerHtml = renderToStaticMarkup(
      <PublicSiteFooter isAuthenticated={false} hasBusiness={false} />,
    );

    expect(headerHtml).toContain('href="/login?redirectTo=%2Fpricing"');
    expect(headerHtml).toContain('href="/register?redirectTo=%2Fpricing"');
    expect(headerHtml).toContain('href="/#workflow"');
    expect(headerHtml).toContain('href="/pricing"');
    expect(headerHtml).toContain("Start free");
    expect(headerHtml).toContain("Get started free");
    expect(headerHtml).not.toContain('href="/dashboard"');
    expect(footerHtml).not.toContain('href="/dashboard"');
    expect(footerHtml).not.toContain(">Workspace<");
  });

  it("renders Finish setup for signed-in users without a business", () => {
    const html = renderToStaticMarkup(
      <PublicSiteHeader
        isAuthenticated={true}
        hasBusiness={false}
        redirectTo="/pricing"
      />,
    );
    const footerHtml = renderToStaticMarkup(
      <PublicSiteFooter isAuthenticated={true} hasBusiness={false} />,
    );

    expect(html).toContain('href="/onboarding?redirectTo=%2Fpricing"');
    expect(html).toContain("Finish setup");
    expect(html).not.toContain('href="/dashboard"');
    expect(footerHtml).toContain('href="/onboarding"');
    expect(footerHtml).toContain("Finish setup");
    expect(footerHtml).not.toContain('href="/dashboard"');
    expect(footerHtml).not.toContain('href="/settings?tab=billing"');
  });

  it("renders Open Workspace and workspace footer links for onboarded users", () => {
    const headerHtml = renderToStaticMarkup(
      <PublicSiteHeader isAuthenticated={true} hasBusiness={true} />,
    );
    const footerHtml = renderToStaticMarkup(
      <PublicSiteFooter isAuthenticated={true} hasBusiness={true} />,
    );

    expect(headerHtml).toContain('href="/dashboard"');
    expect(headerHtml).toContain("Open Workspace");
    expect(footerHtml).toContain('href="/dashboard"');
    expect(footerHtml).toContain(">Workspace<");
    expect(footerHtml).toContain('href="/settings?tab=billing"');
  });
});
