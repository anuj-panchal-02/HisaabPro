import type { AnchorHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CustomerWithMetrics } from "@/lib/queries/customers";
import type { Customer } from "@/types/database";

const mockRequireBusiness = vi.fn();
const mockListInvoices = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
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

vi.mock("@/lib/workspace", () => ({
  requireBusiness: () => mockRequireBusiness(),
}));

vi.mock("@/lib/queries/invoices", () => ({
  listInvoices: (businessId: string, params: unknown) =>
    mockListInvoices(businessId, params),
}));

vi.mock("@/components/customers/customer-form-dialog", () => ({
  CustomerFormDialog: ({ children }: { children?: ReactNode }) => (
    <div data-testid="customer-form-dialog">{children}</div>
  ),
}));

vi.mock("@/components/customers/customer-archive-dialog", () => ({
  CustomerArchiveDialog: () => <div data-testid="customer-archive-dialog" />,
}));

import InvoicesPage from "@/app/(app)/invoices/page";
import { CustomerDetailActions } from "@/components/customers/customer-detail-actions";
import { CustomerListClient } from "@/components/customers/customer-list-client";

const BASE_CUSTOMER: Customer = {
  id: "11111111-1111-4111-8111-111111111111",
  business_id: "biz-1",
  name: "Aarav Mehta",
  business_name: "Mehta Electronics Pvt Ltd",
  phone: "9876543210",
  email: "billing@mehta.in",
  gstin: "27AAACM4129B1Z5",
  billing_address: "Nariman Point, Mumbai",
  state: "Maharashtra",
  pincode: "400021",
  notes: null,
  archived_at: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

describe("Phase 4B Invoices List and Customers UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireBusiness.mockResolvedValue({
      id: "biz-1",
      business_name: "Kaveri Studio",
    });
  });

  it("renders InvoicesPage filter tabs, DataTable, mobile cards, and pagination", async () => {
    mockListInvoices.mockResolvedValue({
      items: [
        {
          id: "inv-1",
          invoice_number: "INV-2026-042",
          reference_number: "PO-7",
          customer_name: "Aarav Mehta",
          customer_business_name: "Mehta Electronics Pvt Ltd",
          invoice_date: "2026-11-20",
          due_date: "2026-11-27",
          total_paise: 2360000,
          outstanding_paise: 1360000,
          status: "sent",
          effective_status: "sent",
        },
      ],
      page: 1,
      pageSize: 15,
      totalCount: 16,
      totalPages: 2,
      statusCounts: {
        all: 16,
        draft: 1,
        sent: 10,
        partially_paid: 2,
        paid: 2,
        overdue: 1,
        cancelled: 0,
      },
    });

    const el = await InvoicesPage({
      searchParams: Promise.resolve({ status: "sent", q: "Mehta" }),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain('aria-current="page"');
    expect(html).toContain("INV-2026-042");
    expect(html).toContain("Mehta Electronics Pvt Ltd");
    expect(html).toContain("₹23,600.00");
    expect(html).toContain("₹13,600.00");
    expect(html).toContain("Page 1 of 2 (16 invoices)");
    expect(html).toContain(
      "h-10 cursor-pointer px-4 shadow-xs sm:h-9 sm:self-start",
    );
    expect(html).toContain('data-slot="data-table"');
    expect(html).toContain("flex items-center gap-2");
    expect(html).toContain("flex-nowrap");
    expect(html).toContain("overflow-x-auto");
  });

  it("renders CustomerListClient with Active/Archived tabs and customer metrics", () => {
    const customers: CustomerWithMetrics[] = [
      {
        ...BASE_CUSTOMER,
        metrics: {
          invoiceCount: 3,
          totalInvoicedPaise: 500000,
          totalPaidPaise: 200000,
          outstandingPaise: 300000,
        },
      },
    ];

    const html = renderToStaticMarkup(
      <CustomerListClient customers={customers} />,
    );

    expect(html).toContain("Customers");
    expect(html).toContain("Aarav Mehta");
    expect(html).toContain("Mehta Electronics Pvt Ltd");
    expect(html).toContain("₹5,000.00");
    expect(html).toContain("₹3,000.00");
    expect(html).toContain('data-slot="data-table"');
    expect(html).toContain('placeholder="Search name, phone, or GSTIN..."');
    expect(html).toContain("h-10");
  });

  it("renders CustomerDetailActions for active and archived customers", () => {
    const activeHtml = renderToStaticMarkup(
      <CustomerDetailActions customer={BASE_CUSTOMER} />,
    );
    expect(activeHtml).toContain("Archive");
    expect(activeHtml).toContain("Create Invoice");
    expect(activeHtml).toContain("h-10");
    expect(activeHtml).toContain(
      `/invoices/new?customerId=${BASE_CUSTOMER.id}`,
    );

    const archivedHtml = renderToStaticMarkup(
      <CustomerDetailActions
        customer={{ ...BASE_CUSTOMER, archived_at: "2026-11-15T00:00:00Z" }}
      />,
    );
    expect(archivedHtml).toContain("Restore");
    expect(archivedHtml).not.toContain("Create Invoice");
  });
});
