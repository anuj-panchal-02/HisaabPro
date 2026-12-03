"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Menu, ReceiptIndianRupee, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PublicSiteHeaderProps {
  isAuthenticated: boolean;
  hasBusiness: boolean;
  redirectTo?: string;
}

export interface PublicSiteFooterProps {
  isAuthenticated: boolean;
  hasBusiness?: boolean;
}

function withRedirect(path: string, redirectTo?: string): string {
  return redirectTo
    ? `${path}?redirectTo=${encodeURIComponent(redirectTo)}`
    : path;
}

/**
 * Shared responsive header for public marketing and pricing pages (`/` and `/pricing`).
 */
export function PublicSiteHeader({
  isAuthenticated,
  hasBusiness,
  redirectTo,
}: PublicSiteHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  React.useEffect(() => {
    if (!mobileMenuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  const workflowHref = redirectTo ? "/#workflow" : "#workflow";
  const isPricingRoute = redirectTo === "/pricing";
  const loginHref = withRedirect("/login", redirectTo);
  const registerHref = withRedirect("/register", redirectTo);
  const onboardingHref = withRedirect("/onboarding", redirectTo);

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 sm:gap-2.5"
        >
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <ReceiptIndianRupee className="size-5" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
            HisaabPro
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="flex items-center gap-1.5 sm:gap-2.5"
        >
          <a
            href={workflowHref}
            className="hidden min-h-9 items-center rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
          >
            Workflow
          </a>
          <Link
            href="/pricing"
            aria-current={isPricingRoute ? "page" : undefined}
            className={cn(
              "hidden min-h-9 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors sm:inline-flex",
              isPricingRoute
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            Pricing
          </Link>

          {isAuthenticated && hasBusiness ? (
            <Link
              href="/dashboard"
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 px-3 text-xs shadow-xs sm:min-h-9 sm:px-4 sm:text-sm",
              )}
            >
              Open Workspace
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : isAuthenticated ? (
            <Link
              href={onboardingHref}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 px-3 text-xs shadow-xs sm:min-h-9 sm:px-4 sm:text-sm",
              )}
            >
              Finish setup
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : (
            <>
              <Link
                href={loginHref}
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "min-h-10 px-2.5 text-xs sm:min-h-9 sm:px-3.5 sm:text-sm",
                )}
              >
                Sign in
              </Link>
              <Link
                href={registerHref}
                className={cn(
                  buttonVariants({ variant: "default", size: "default" }),
                  "min-h-10 px-2.5 text-xs shadow-xs sm:min-h-9 sm:px-4 sm:text-sm",
                )}
              >
                <span className="sm:hidden">Start free</span>
                <span className="hidden sm:inline">Get started free</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </>
          )}

          <button
            type="button"
            aria-label={
              mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>

      {mobileMenuOpen ? (
        <div
          id="public-mobile-nav"
          className="border-t border-border bg-background px-4 py-3 md:hidden"
        >
          <nav
            aria-label="Mobile navigation"
            className="mx-auto flex max-w-6xl flex-col gap-1"
          >
            <a
              href={workflowHref}
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Workflow
            </a>
            <Link
              href="/pricing"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                "flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-muted",
                isPricingRoute
                  ? "bg-muted text-foreground"
                  : "text-foreground",
              )}
            >
              Pricing
            </Link>
            {isAuthenticated && hasBusiness ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Open Workspace
                </Link>
                <Link
                  href="/settings?tab=billing"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Billing Settings
                </Link>
              </>
            ) : isAuthenticated ? (
              <Link
                href={onboardingHref}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Finish setup
              </Link>
            ) : null}
          </nav>
        </div>
      ) : null}
    </header>
  );
}

/**
 * Shared footer for public marketing and pricing pages (`/` and `/pricing`).
 */
export function PublicSiteFooter({
  isAuthenticated,
  hasBusiness = false,
}: PublicSiteFooterProps) {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <p>
          HisaabPro — WhatsApp-first GST invoicing &amp; payment ledger for
          India.
        </p>
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-5 gap-y-2"
        >
          <Link
            href="/pricing"
            className="inline-flex min-h-9 items-center transition-colors hover:text-foreground"
          >
            Pricing
          </Link>
          {isAuthenticated && hasBusiness ? (
            <>
              <Link
                href="/dashboard"
                className="inline-flex min-h-9 items-center transition-colors hover:text-foreground"
              >
                Workspace
              </Link>
              <Link
                href="/settings?tab=billing"
                className="inline-flex min-h-9 items-center transition-colors hover:text-foreground"
              >
                Billing Settings
              </Link>
            </>
          ) : isAuthenticated ? (
            <Link
              href="/onboarding"
              className="inline-flex min-h-9 items-center transition-colors hover:text-foreground"
            >
              Finish setup
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center transition-colors hover:text-foreground"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-9 items-center transition-colors hover:text-foreground"
              >
                Create account
              </Link>
            </>
          )}
        </nav>
      </div>
    </footer>
  );
}
