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

import HomePage from "@/app/page";

describe("Phase 3A landing page", () => {
  it("renders light-mode hero, GST invoice preview, workflow, and Free/Pro pricing", () => {
    const html = renderToStaticMarkup(<HomePage />);

    // Preserved navigation and signup routes
    expect(html).toContain('href="/register"');
    expect(html).toContain('href="/register?redirectTo=/pricing"');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('href="/pricing"');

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

    // Strictly light-mode-only landing hero (replaces dark slate-950 banner)
    expect(html).not.toContain("bg-slate-950");
  });
});
