import type { AnchorHTMLAttributes, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Business, Customer } from "@/types/database";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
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

vi.mock("@/components/customers/customer-form-dialog", () => ({
  CustomerFormDialog: ({ children }: { children?: ReactNode }) => (
    <div data-testid="customer-form-dialog">{children}</div>
  ),
}));

import { InvoiceBuilder } from "@/components/invoices/invoice-builder";

const BUSINESS: Business = {
  id: "biz-1",
  owner_id: "user-1",
  business_name: "Kaveri Design Studio",
  owner_name: "Ananya Rao",
  phone: "9876543210",
  email: "billing@kaveri.in",
  address: "Indiranagar, Bengaluru",
  state: "Karnataka",
  pincode: "560038",
  gstin: "29AABCK8910M1Z2",
  logo_url: null,
  invoice_prefix: "INV-",
  next_invoice_seq: 1,
  currency: "INR",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const CUSTOMERS: Customer[] = [
  {
    id: "cust-mh",
    business_id: "biz-1",
    name: "Aarav Mehta",
    business_name: "Mehta Electronics Pvt Ltd",
    phone: "9820012345",
    email: "accounts@mehta.in",
    gstin: "27AAACM4129B1Z5",
    billing_address: "Mumbai",
    state: "Maharashtra",
    pincode: "400021",
    notes: null,
    archived_at: null,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  },
];

describe("Phase 4C InvoiceBuilder UI", () => {
  it("prefills initialCustomerId, auto-selects IGST for inter-state customer, and shows compact totals strip", () => {
    const html = renderToStaticMarkup(
      <InvoiceBuilder
        business={BUSINESS}
        customers={CUSTOMERS}
        settings={null}
        initialCustomerId="cust-mh"
      />,
    );

    expect(html).toContain("New Invoice");
    expect(html).toContain("Save Draft");
    expect(html).toContain("Finalize &amp; Issue");
    expect(html).toContain("Grand Total");
    expect(html).toContain("Mehta Electronics Pvt Ltd (Aarav Mehta)");
    // Karnataka seller + Maharashtra buyer should auto-select IGST
    expect(html).toContain("<span>IGST</span>");
    expect(html).toContain("Business: Karnataka • Customer: Maharashtra");
    expect(html).toContain("Overall Discount (Post-tax ₹)");
    expect(html).toContain("Taxable");
    expect(html).toContain("In words:");
    expect(html).toContain("xl:sticky xl:top-20");
    expect(html).toContain("xl:max-h-[calc(100vh-6rem)]");
    expect(html).toContain("xl:overflow-y-auto");
    expect(html).not.toContain("xl:top-6");
    expect(html).toContain('data-slot="invoice-sticky-actions"');
    expect(html.match(/h-10 cursor-pointer bg-card sm:h-9/g)).toHaveLength(2);
    expect(html.match(/h-10 cursor-pointer shadow-xs sm:h-9/g)).toHaveLength(2);
  });
});
