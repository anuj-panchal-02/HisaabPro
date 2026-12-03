"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import {
  BarChart3,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptIndianRupee,
  Settings,
  Users,
  X,
} from "lucide-react";
import { signOut } from "@/actions/auth";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Business } from "@/types/database";

export type PlanTier = "free" | "pro";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Invoices", href: "/invoices", icon: FileText },
  { label: "Customers", href: "/customers", icon: Users },
  { label: "Payments", href: "/payments", icon: IndianRupee },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Settings", href: "/settings", icon: Settings },
];

const MOBILE_BOTTOM_TABS: readonly NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Invoices", href: "/invoices", icon: FileText },
  { label: "Customers", href: "/customers", icon: Users },
  { label: "Payments", href: "/payments", icon: IndianRupee },
];

function isRouteActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getHeaderContextLabel(pathname: string): string {
  if (pathname === "/invoices/new") return "New Invoice";
  if (isRouteActive(pathname, "/pricing")) return "Pricing & Plan";
  const matched = PRIMARY_NAV_ITEMS.find((item) => isRouteActive(pathname, item.href));
  return matched?.label ?? "Workspace";
}

function MobileBottomTabLink({
  item,
  active,
}: {
  item: NavItem;
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-col items-center justify-center rounded-lg py-1 text-[11px] font-medium",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <span className="flex h-7 items-center justify-center">
        <Icon className="size-4" />
      </span>
      <span className="mt-0.5 leading-none">{item.label}</span>
    </Link>
  );
}

function getBusinessInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "HB";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}

function SignOutSubmitButton({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      title={compact ? "Sign out" : undefined}
      className={cn(
        buttonVariants({ variant: "ghost", size: compact ? "icon-sm" : "sm" }),
        "text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      <LogOut className="size-4" />
      {!compact ? <span>{pending ? "Signing out..." : "Sign out"}</span> : null}
    </button>
  );
}

function BusinessIdentity({
  business,
  collapsed = false,
}: {
  business: Business;
  collapsed?: boolean;
}) {
  const [logoFailed, setLogoFailed] = React.useState(false);
  const showLogo = Boolean(business.logo_url) && !logoFailed;

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-lg border border-sidebar-border bg-muted/50 p-2",
        collapsed && "justify-center px-1.5",
      )}
    >
      {showLogo && business.logo_url ? (
        <Image
          src={business.logo_url}
          alt={business.business_name}
          width={32}
          height={32}
          unoptimized
          onError={() => setLogoFailed(true)}
          className="size-8 shrink-0 rounded-md border border-border bg-background object-cover"
        />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground ring-1 ring-sidebar-border">
          {getBusinessInitials(business.business_name)}
        </span>
      )}

      {!collapsed ? (
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-foreground">
            {business.business_name}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {business.gstin ? `GSTIN ${business.gstin}` : business.state ?? "INR Workspace"}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function WorkspacePlanBadge({
  planTier,
  collapsed = false,
  onNavigate,
}: {
  planTier: PlanTier;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const isPro = planTier === "pro";
  const href = isPro ? "/settings?tab=billing" : "/pricing";

  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={isPro ? "Pro plan · Manage billing" : "Free plan · Upgrade to Pro"}
      aria-label={collapsed ? (isPro ? "Pro plan" : "Free · Upgrade") : undefined}
      className={cn(
        "flex items-center rounded-lg border border-sidebar-border bg-sidebar-accent/40 py-1.5 text-xs transition-colors hover:bg-sidebar-accent",
        collapsed ? "justify-center px-1" : "justify-between gap-2 px-2.5",
      )}
    >
      {!collapsed ? (
        <span className="truncate font-medium text-sidebar-foreground/80">
          Workspace Plan
        </span>
      ) : null}
      <Badge
        variant={isPro ? "default" : "secondary"}
        className={collapsed ? "px-1.5 text-[11px]" : undefined}
      >
        {isPro ? "Pro" : collapsed ? "Free" : "Free · Upgrade"}
      </Badge>
    </Link>
  );
}

function PrimaryNavLinks({
  pathname,
  collapsed = false,
  onNavigate,
  linkPaddingClass = "py-2",
}: {
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  linkPaddingClass?: string;
}) {
  return (
    <>
      {PRIMARY_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isRouteActive(pathname, item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 text-sm transition-colors",
              linkPaddingClass,
              collapsed && "justify-center px-2",
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                active ? "text-sidebar-accent-foreground" : "text-muted-foreground",
              )}
            />
            {!collapsed ? <span className="truncate">{item.label}</span> : null}
          </Link>
        );
      })}
    </>
  );
}

function WorkspaceFooter({
  business,
  planTier,
  collapsed = false,
  onNavigate,
}: {
  business: Business;
  planTier: PlanTier;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="space-y-2 border-t border-sidebar-border p-3">
      <BusinessIdentity business={business} collapsed={collapsed} />
      <WorkspacePlanBadge
        planTier={planTier}
        collapsed={collapsed}
        onNavigate={onNavigate}
      />
      <form action={signOut} className="flex">
        <SignOutSubmitButton
          compact={collapsed}
          className={cn("w-full", !collapsed && "justify-start px-3")}
        />
      </form>
    </div>
  );
}

export interface AppShellProps {
  business: Business;
  /** Subscription tier for the workspace badge slot in sidebar/drawer footers. */
  planTier?: PlanTier;
  children: React.ReactNode;
}

/**
 * Persistent application shell with collapsible desktop sidebar, mobile drawer/bottom nav,
 * workspace plan badge, lightweight page-context header, and contextual Create Invoice CTA.
 */
export function AppShell({ business, planTier = "free", children }: AppShellProps) {
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [drawerOpenedAtPath, setDrawerOpenedAtPath] = React.useState<string | null>(null);

  const mobileMenuOpen = drawerOpenedAtPath === pathname;
  const headerContextLabel = getHeaderContextLabel(pathname);
  const hideHeaderCreateCta =
    pathname === "/invoices/new" || pathname === "/invoices";

  const closeMobileMenu = React.useCallback(() => {
    setDrawerOpenedAtPath(null);
  }, []);

  React.useEffect(() => {
    if (!mobileMenuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpenedAtPath(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="flex min-h-screen bg-muted/30 text-foreground">
      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-screen",
          sidebarCollapsed ? "w-[72px]" : "w-64",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-sidebar-border px-3",
            sidebarCollapsed ? "justify-center" : "justify-between px-4",
          )}
        >
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2.5 overflow-hidden"
            title="HisaabPro"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <ReceiptIndianRupee className="size-4" />
            </span>
            {!sidebarCollapsed ? (
              <span className="truncate text-base font-semibold tracking-tight text-foreground">
                HisaabPro
              </span>
            ) : null}
          </Link>

          {!sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon-sm" }),
                "text-muted-foreground hover:text-foreground",
              )}
            >
              <PanelLeftClose className="size-4" />
            </button>
          ) : null}
        </div>

        {sidebarCollapsed ? (
          <div className="flex justify-center border-b border-sidebar-border/80 py-2">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon-sm" }),
                "text-muted-foreground hover:text-foreground",
              )}
            >
              <PanelLeftOpen className="size-4" />
            </button>
          </div>
        ) : null}

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto p-3">
          <PrimaryNavLinks pathname={pathname} collapsed={sidebarCollapsed} />
        </nav>

        <WorkspaceFooter
          business={business}
          planTier={planTier}
          collapsed={sidebarCollapsed}
        />
      </aside>

      {/* Mobile slide-over navigation drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={closeMobileMenu}
            className="fixed inset-0 bg-foreground/40 backdrop-blur-[1px]"
          />

          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-sidebar text-sidebar-foreground shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
              <Link
                href="/dashboard"
                onClick={closeMobileMenu}
                className="inline-flex items-center gap-2.5"
              >
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <ReceiptIndianRupee className="size-4" />
                </span>
                <span className="text-base font-semibold tracking-tight text-foreground">
                  HisaabPro
                </span>
              </Link>

              <button
                type="button"
                onClick={closeMobileMenu}
                aria-label="Close menu"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "icon-sm" }),
                  "text-muted-foreground",
                )}
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-3">
              <Link
                href="/invoices/new"
                onClick={closeMobileMenu}
                className={cn(
                  buttonVariants({ size: "default" }),
                  "w-full justify-center",
                )}
              >
                <Plus className="size-4" />
                Create Invoice
              </Link>
            </div>

            <nav aria-label="Mobile navigation links" className="flex-1 space-y-1 overflow-y-auto px-3 py-1">
              <PrimaryNavLinks
                pathname={pathname}
                onNavigate={closeMobileMenu}
                linkPaddingClass="py-2.5"
              />
            </nav>

            <WorkspaceFooter
              business={business}
              planTier={planTier}
              onNavigate={closeMobileMenu}
            />
          </div>
        </div>
      ) : null}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpenedAtPath(pathname)}
              aria-label="Open navigation menu"
              className={cn(
                buttonVariants({ variant: "outline", size: "icon" }),
                "size-10 shrink-0 md:hidden",
              )}
            >
              <Menu className="size-5" />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground md:hidden">
                {business.business_name}
              </p>
              <p className="hidden truncate text-sm font-medium text-foreground md:block">
                {headerContextLabel}
              </p>
            </div>
          </div>

          {!hideHeaderCreateCta ? (
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/invoices/new"
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "h-10 px-3 shadow-xs sm:h-8",
                )}
              >
                <Plus className="size-4" />
                <span className="hidden sm:inline">Create Invoice</span>
                <span className="sm:hidden">New</span>
              </Link>
            </div>
          ) : null}
        </header>

        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5 items-stretch px-1 py-1.5">
          {MOBILE_BOTTOM_TABS.slice(0, 2).map((item) => (
            <MobileBottomTabLink
              key={item.href}
              item={item}
              active={isRouteActive(pathname, item.href)}
            />
          ))}

          <Link
            href="/invoices/new"
            className="flex flex-col items-center justify-center rounded-lg py-1 text-[11px] font-medium text-primary"
          >
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
              <Plus className="size-4" />
            </span>
            <span className="mt-0.5 leading-none">Invoice</span>
          </Link>

          {MOBILE_BOTTOM_TABS.slice(2).map((item) => (
            <MobileBottomTabLink
              key={item.href}
              item={item}
              active={isRouteActive(pathname, item.href)}
            />
          ))}
        </div>
      </nav>
    </div>
  );
}
