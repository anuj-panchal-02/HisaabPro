import type { PlanTier } from "@/types/database";

export const FREE_LIMITS = {
  MAX_FINALIZED_INVOICES_PER_MONTH: 10,
  MAX_ACTIVE_CUSTOMERS: 20,
} as const;

export type PlanDefinition = {
  tier: PlanTier;
  name: string;
  description: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  maxFinalizedInvoicesPerMonth: number | null;
  maxActiveCustomers: number | null;
  csvExportEnabled: boolean;
  customBrandingFree: boolean;
  features: readonly string[];
};

export const PLANS: Record<PlanTier, PlanDefinition> = {
  free: {
    tier: "free",
    name: "Free",
    description:
      "For freelancers & micro-businesses getting started with GST billing.",
    monthlyPriceInr: 0,
    yearlyPriceInr: 0,
    maxFinalizedInvoicesPerMonth: FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH,
    maxActiveCustomers: FREE_LIMITS.MAX_ACTIVE_CUSTOMERS,
    csvExportEnabled: false,
    customBrandingFree: false,
    features: [
      `Up to ${FREE_LIMITS.MAX_FINALIZED_INVOICES_PER_MONTH} finalized invoices per month`,
      `Up to ${FREE_LIMITS.MAX_ACTIVE_CUSTOMERS} active customers`,
      "GST-compliant PDF & WhatsApp sharing (with HisaabPro watermark)",
      "Payment tracking & overdue alerts",
    ],
  },
  pro: {
    tier: "pro",
    name: "Pro",
    description:
      "Unlimited GST invoicing, CSV exports, custom signature, and watermark-free PDFs.",
    monthlyPriceInr: 499,
    yearlyPriceInr: 4990,
    maxFinalizedInvoicesPerMonth: null,
    maxActiveCustomers: null,
    csvExportEnabled: true,
    customBrandingFree: true,
    features: [
      "Unlimited finalized invoices",
      "Unlimited active customers",
      "CSV report exports for CA & GST filing",
      "Authorised signature printed on invoices & PDFs",
      "Remove HisaabPro watermark & branding from PDFs & links",
    ],
  },
} as const;
