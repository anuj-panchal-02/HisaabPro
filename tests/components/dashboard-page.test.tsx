import type { AnchorHTMLAttributes } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { BusinessBillingContext } from "@/lib/queries/billing";
import type { DashboardData } from "@/lib/queries/dashboard";

const mockRequireBusiness = vi.fn();
const mockGetDashboardData = vi.fn();
const mockGetBusinessBillingContext = vi.fn();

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
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("@/lib/queries/dashboard", () => ({
  getDashboardData: (businessId: string) => mockGetDashboardData(businessId),
}));

vi.mock("@/lib/queries/billing", () => ({
  getBusinessBillingContext: (businessId: string) =>
    mockGetBusinessBillingContext(businessId),
}));

import { DashboardOverview } from "@/components/dashboard/dashboard-overview";
import { RevenueChart } from "@/components/dashboard/revenue-chart";

function makeDashboardData(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    todayIst: "2026-11-26",
    kpis: {
      totalInvoicedPaise: 5900000,
      totalCollectedPaise: 4000000,
      outstandingPaise: 1900000,
      overduePaise: 500000,
      overdueCount: 1,
      totalInvoices: 4,
      totalCustomers: 5,
    },
    monthlySeries: [
      {
        monthKey: "2026-11",
        monthLabel: "Nov 26",
        revenuePaise: 5900000,
        collectionPaise: 4000000,
      },
    ],
    recentInvoices: [
      {
        id: "inv-1",
        invoice_number: "INV-2026-001",
        customer_name: "Mehta Traders",
        invoice_date: "2026-11-20",
        due_date: "2026-11-25",
        total_paise: 1180000,
        outstanding_paise: 500000,
        effective_status: "overdue",
      },
    ],
    upcomingPayments: [],
    overdueInvoices: [
      {
        id: "inv-1",
        invoice_number: "INV-2026-001",
        customer_name: "Mehta Traders",
        invoice_date: "2026-11-20",
        due_date: "2026-11-25",
        total_paise: 1180000,
        outstanding_paise: 500000,
        effective_status: "overdue",
      },
    ],
    ...overrides,
  };
}

function makeBilling(
  overrides: Partial<BusinessBillingContext> = {},
): BusinessBillingContext {
  return {
    subscription: null,
    effectiveTier: "free",
    isWarningPastDue: false,
    finalizedInvoicesThisMonth: 8,
    activeCustomersCount: 5,
    ...overrides,
  };
}

describe("Phase 4A Dashboard UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue({
      id: "biz-1",
      business_name: "Kaveri Studio",
    });
  });

  it("renders Free-plan usage meter, KPIs, overdue list, and Upgrade CTA", async () => {
    mockGetDashboardData.mockResolvedValue(makeDashboardData());
    mockGetBusinessBillingContext.mockResolvedValue(makeBilling());

    const element = await DashboardOverview();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Monthly workspace allowances");
    expect(html).toContain("8 / 10 used");
    expect(html).toContain("5 / 20 active");
    expect(html).not.toContain("min-w-[200px]");
    expect(html).toContain("min-w-0");
    expect(html).toContain("md:grid-cols-1 lg:grid-cols-2 xl:flex-1");
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("line-clamp-2");
    expect(html).toContain('href="/pricing"');
    expect(html).toContain("Upgrade to Pro");
    expect(html).toContain("INV-2026-001");
    expect(html).toContain("Mehta Traders");

    const revenueIdx = html.indexOf("Revenue (Invoiced)");
    const collectionIdx = html.indexOf("Collection (Paid)");
    expect(revenueIdx).toBeGreaterThan(-1);
    expect(collectionIdx).toBeGreaterThan(-1);
    expect(revenueIdx).toBeLessThan(collectionIdx);

    const chartHtml = renderToStaticMarkup(
      <RevenueChart data={makeDashboardData().monthlySeries} />,
    );
    const chartRevenueIdx = chartHtml.indexOf("Revenue (Invoiced)");
    const chartCollectionIdx = chartHtml.indexOf("Collection (Paid)");
    expect(chartRevenueIdx).toBeGreaterThan(-1);
    expect(chartCollectionIdx).toBeGreaterThan(-1);
    expect(chartRevenueIdx).toBeLessThan(chartCollectionIdx);
  });

  it("hides Free usage meter on Pro and shows Payment Past Due alert when past_due", async () => {
    mockGetDashboardData.mockResolvedValue(makeDashboardData());
    mockGetBusinessBillingContext.mockResolvedValue(
      makeBilling({
        effectiveTier: "pro",
        isWarningPastDue: true,
      }),
    );

    const element = await DashboardOverview();
    const html = renderToStaticMarkup(element);

    expect(html).not.toContain("Monthly workspace allowances");
    expect(html).toContain("Payment Past Due.");
    expect(html).toContain('href="/settings?tab=billing"');
  });

  it("renders empty-state onboarding CTA when totalInvoices is 0", async () => {
    mockGetDashboardData.mockResolvedValue(
      makeDashboardData({
        kpis: {
          totalInvoicedPaise: 0,
          totalCollectedPaise: 0,
          outstandingPaise: 0,
          overduePaise: 0,
          overdueCount: 0,
          totalInvoices: 0,
          totalCustomers: 0,
        },
        recentInvoices: [],
        overdueInvoices: [],
      }),
    );
    mockGetBusinessBillingContext.mockResolvedValue(
      makeBilling({ finalizedInvoicesThisMonth: 0, activeCustomersCount: 0 }),
    );

    const element = await DashboardOverview();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Create your first invoice");
    expect(html).toContain('href="/invoices/new"');
  });
});
