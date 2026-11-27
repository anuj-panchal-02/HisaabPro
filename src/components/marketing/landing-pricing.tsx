"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PLANS } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";
import type { BillingInterval } from "@/types/database";

function formatInrAmount(amountInr: number): string {
  return `₹${amountInr.toLocaleString("en-IN")}`;
}

/**
 * Interactive Free vs Pro pricing section for the public landing page.
 */
export function LandingPricingSection() {
  const [interval, setInterval] = React.useState<BillingInterval>("month");
  const freePlan = PLANS.free;
  const proPlan = PLANS.pro;

  const proPrice =
    interval === "year"
      ? formatInrAmount(proPlan.yearlyPriceInr)
      : formatInrAmount(proPlan.monthlyPriceInr);

  return (
    <section
      id="pricing"
      aria-labelledby="landing-pricing-heading"
      className="border-t border-border bg-muted/35 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            Simple INR Pricing
          </p>
          <h2
            id="landing-pricing-heading"
            className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
          >
            Start free. Upgrade to Pro when volume grows.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every workspace starts free with GST-compliant PDFs, payment
            tracking, and WhatsApp follow-ups — no card required.
          </p>
        </div>

        {/* Billing Interval Toggle */}
        <div className="mt-8 flex flex-col items-center gap-2.5">
          <div
            role="group"
            aria-label="Billing interval"
            className="grid w-full max-w-md grid-cols-2 items-stretch rounded-xl border border-border bg-card p-1 shadow-xs sm:inline-flex sm:w-auto sm:max-w-none sm:items-center"
          >
            <button
              type="button"
              aria-pressed={interval === "month"}
              onClick={() => setInterval("month")}
              className={cn(
                "min-h-10 cursor-pointer rounded-lg px-3 py-2 text-center text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:min-h-9 sm:px-4",
                interval === "month"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="sm:hidden">Monthly</span>
              <span className="hidden sm:inline">
                Monthly ({formatInrAmount(proPlan.monthlyPriceInr)}/mo)
              </span>
            </button>
            <button
              type="button"
              aria-pressed={interval === "year"}
              onClick={() => setInterval("year")}
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:min-h-9 sm:gap-2 sm:px-4",
                interval === "year"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="sm:hidden">Yearly</span>
              <span className="hidden sm:inline">
                Yearly ({formatInrAmount(proPlan.yearlyPriceInr)}/yr)
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:px-2 sm:text-[11px]",
                  interval === "year"
                    ? "bg-white/20 text-white"
                    : "border border-emerald-200 bg-emerald-50 text-emerald-700",
                )}
              >
                Save 2 months
              </span>
            </button>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Cancel anytime via Stripe Customer Portal. Existing invoices remain
            accessible.
          </p>
        </div>

        {/* Plan Cards */}
        <div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
          <Card className="flex flex-col justify-between border-border bg-card">
            <div className="space-y-6">
              <CardHeader className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-xl text-foreground">
                    {freePlan.name}
                  </CardTitle>
                  <Badge variant="outline">Always Free</Badge>
                </div>
                <CardDescription>{freePlan.description}</CardDescription>
                <div className="pt-2">
                  <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-foreground">
                    ₹0
                  </span>
                  <span className="ml-1.5 text-sm text-muted-foreground">
                    / forever
                  </span>
                </div>
              </CardHeader>

              <CardContent>
                <ul className="space-y-3 text-sm text-foreground/90">
                  {freePlan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </div>

            <CardFooter className="border-t border-border/70 pt-6">
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-11 w-full justify-center",
                )}
              >
                Get started free
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </CardFooter>
          </Card>

          <Card className="flex flex-col justify-between border-primary/50 bg-card ring-1 ring-primary/20">
            <div className="space-y-6">
              <CardHeader className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-xl text-foreground">
                      {proPlan.name}
                    </CardTitle>
                    <Sparkles
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                  </div>
                  <Badge variant="default">Most Popular</Badge>
                </div>
                <CardDescription>{proPlan.description}</CardDescription>
                <div className="pt-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-foreground">
                      {proPrice}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      / {interval === "year" ? "year" : "month"}
                    </span>
                  </div>
                  {interval === "year" ? (
                    <p className="mt-1 text-xs font-medium text-emerald-700">
                      Equivalent to ₹416/mo — 2 months free
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Or {formatInrAmount(proPlan.yearlyPriceInr)}/year (save 2
                      months)
                    </p>
                  )}
                </div>
              </CardHeader>

              <CardContent>
                <ul className="space-y-3 text-sm text-foreground/90">
                  {proPlan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </div>

            <CardFooter className="border-t border-border/70 pt-6">
              <Link
                href="/register?redirectTo=/pricing"
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "h-11 w-full justify-center shadow-xs",
                )}
              >
                Upgrade to Pro
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </CardFooter>
          </Card>
        </div>

        <div className="mt-8 text-center">
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
          >
            Compare all Free &amp; Pro capabilities
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
