import type { AnchorHTMLAttributes, ImgHTMLAttributes } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Business } from "@/types/database";

const mockUsePathname = vi.fn(() => "/dashboard");

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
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
  default: ({
    alt,
    src,
    unoptimized: _unoptimized,
    ...props
  }: ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) => {
    void _unoptimized;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={typeof src === "string" ? src : ""} alt={alt ?? ""} {...props} />;
  },
}));

const mockSignOut = vi.fn(async () => {});

vi.mock("@/actions/auth", () => ({
  signOut: () => mockSignOut(),
}));

import { AppShell, WorkspacePlanBadge } from "@/components/layout/app-shell";

const SAMPLE_BUSINESS: Business = {
  id: "biz-1",
  owner_id: "user-1",
  business_name: "Sharma Traders",
  owner_name: "Rajesh Sharma",
  email: "owner@sharma.in",
  phone: "919876543210",
  address: "Mumbai",
  state: "Maharashtra",
  pincode: "400001",
  gstin: "27AABCS1429B1ZS",
  logo_url: null,
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 1,
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

describe("AppShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePathname.mockReturnValue("/dashboard");
  });

  it("renders Free · Upgrade badge linking to /pricing when planTier is omitted", () => {
    const html = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS}>
        <div>Workspace Content</div>
      </AppShell>,
    );

    expect(html).toContain('href="/pricing"');
    expect(html).toContain("Free · Upgrade");
    expect(html).toContain('data-slot="badge"');
    expect(html).not.toContain('href="/settings?tab=billing"');
  });

  it("renders Free · Upgrade badge linking to /pricing when planTier is free", () => {
    const html = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS} planTier="free">
        <div>Workspace Content</div>
      </AppShell>,
    );

    expect(html).toContain('href="/pricing"');
    expect(html).toContain("Free · Upgrade");
    expect(html).not.toContain('href="/settings?tab=billing"');
  });

  it("renders Pro badge linking to /settings?tab=billing when planTier is pro", () => {
    const html = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS} planTier="pro">
        <div>Workspace Content</div>
      </AppShell>,
    );

    expect(html).toContain('href="/settings?tab=billing"');
    expect(html).toContain(">Pro<");
    expect(html).not.toContain('href="/pricing"');
    expect(html).not.toContain("Free · Upgrade");
  });

  it("renders all primary navigation links and marks active route with semantic tokens", () => {
    mockUsePathname.mockReturnValue("/invoices");

    const html = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS}>
        <div>Invoice List</div>
      </AppShell>,
    );

    const expectedNavItems = [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Invoices", href: "/invoices" },
      { label: "Customers", href: "/customers" },
      { label: "Payments", href: "/payments" },
      { label: "Reports", href: "/reports" },
      { label: "Settings", href: "/settings" },
    ];

    for (const item of expectedNavItems) {
      expect(html).toContain(`href="${item.href}"`);
      expect(html).toContain(item.label);
    }

    expect(html).toContain('aria-current="page"');
    expect(html).toContain("bg-sidebar-accent");
    expect(html).toContain("text-sidebar-accent-foreground");
    expect(html).toContain("bg-primary");
    expect(html).toContain("text-primary-foreground");
    expect(html).not.toContain("indigo-");
    expect(html).toContain("Sharma Traders");
    expect(html).toContain("Invoice List");
  });

  it("preserves expanded accessible text and tightens collapsed WorkspacePlanBadge sizing", () => {
    const expandedHtml = renderToStaticMarkup(
      <WorkspacePlanBadge planTier="free" />,
    );
    expect(expandedHtml).toContain("Workspace Plan");
    expect(expandedHtml).toContain("Free · Upgrade");
    expect(expandedHtml).not.toContain("aria-label=");
    expect(expandedHtml).toContain("px-2.5");

    const collapsedFreeHtml = renderToStaticMarkup(
      <WorkspacePlanBadge planTier="free" collapsed />,
    );
    expect(collapsedFreeHtml).not.toContain("Workspace Plan");
    expect(collapsedFreeHtml).toContain('aria-label="Free · Upgrade"');
    expect(collapsedFreeHtml).toContain("px-1");
    expect(collapsedFreeHtml).toContain("px-1.5");
    expect(collapsedFreeHtml).toContain("text-[11px]");
    expect(collapsedFreeHtml).toContain(">Free<");

    const collapsedProHtml = renderToStaticMarkup(
      <WorkspacePlanBadge planTier="pro" collapsed />,
    );
    expect(collapsedProHtml).toContain('href="/settings?tab=billing"');
    expect(collapsedProHtml).toContain('aria-label="Pro plan"');
    expect(collapsedProHtml).toContain("px-1");
    expect(collapsedProHtml).toContain("px-1.5");
    expect(collapsedProHtml).toContain("text-[11px]");
    expect(collapsedProHtml).toContain(">Pro<");
  });

  it("keeps header lightweight, enlarges mobile hamburger trigger, aligns mobile bottom nav, and omits top-bar Create Invoice on /invoices/new and /invoices", () => {
    mockUsePathname.mockReturnValue("/dashboard");
    const dashboardHtml = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS}>
        <div>Dashboard Content</div>
      </AppShell>,
    );

    const headerMatch = dashboardHtml.match(/<header[\s\S]*?<\/header>/);
    expect(headerMatch).not.toBeNull();
    const dashboardHeader = headerMatch?.[0] ?? "";
    expect(dashboardHeader).toContain("size-10");
    expect(dashboardHeader).not.toContain("GSTIN");
    expect(dashboardHeader).not.toContain("Sign out");
    expect(dashboardHeader).toContain('href="/invoices/new"');
    expect(dashboardHeader).toContain("Create Invoice");
    expect(dashboardHeader).toContain("h-10 px-3 shadow-xs sm:h-8");
    expect(dashboardHtml.match(/Sign out/g)).toHaveLength(1);

    const mobileBottomNavMatch = dashboardHtml.match(
      /<nav aria-label="Mobile bottom navigation"[\s\S]*?<\/nav>/,
    );
    expect(mobileBottomNavMatch).not.toBeNull();
    const mobileBottomNav = mobileBottomNavMatch?.[0] ?? "";
    expect(mobileBottomNav).toContain("size-7");
    expect(mobileBottomNav).toContain("mt-0.5");

    mockUsePathname.mockReturnValue("/invoices/new");
    const newInvoiceHtml = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS}>
        <div>New Invoice Form</div>
      </AppShell>,
    );
    const newInvoiceHeader =
      newInvoiceHtml.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
    expect(newInvoiceHeader).not.toContain('href="/invoices/new"');
    expect(newInvoiceHeader).not.toContain("Create Invoice");

    mockUsePathname.mockReturnValue("/invoices");
    const invoicesHtml = renderToStaticMarkup(
      <AppShell business={SAMPLE_BUSINESS}>
        <div>Invoices List</div>
      </AppShell>,
    );
    const invoicesHeader =
      invoicesHtml.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
    expect(invoicesHeader).not.toContain('href="/invoices/new"');
    expect(invoicesHeader).not.toContain("Create Invoice");
  });
});
