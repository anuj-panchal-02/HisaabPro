import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Plus, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import {
  listInvoices,
  type InvoiceStatusFilter,
} from "@/lib/queries/invoices";
import { cn } from "@/lib/utils";
import { requireBusiness } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Invoices | HisaabPro",
  description:
    "Filter, search, and track draft, sent, paid, and overdue GST invoices.",
};

const STATUS_TABS: Array<{ value: InvoiceStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
];

const VALID_STATUS_SET = new Set<InvoiceStatusFilter>(
  STATUS_TABS.map((t) => t.value),
);

function buildInvoicesHref(params: {
  status?: InvoiceStatusFilter;
  q?: string;
  page?: number;
}): string {
  const sp = new URLSearchParams();
  if (params.status && params.status !== "all") {
    sp.set("status", params.status);
  }
  if (params.q && params.q.trim() !== "") {
    sp.set("q", params.q.trim());
  }
  if (params.page && params.page > 1) {
    sp.set("page", String(params.page));
  }
  const qs = sp.toString();
  return qs ? `/invoices?${qs}` : "/invoices";
}

function formatDateShort(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const business = await requireBusiness();
  const resolved = await searchParams;

  const statusParam = resolved.status as InvoiceStatusFilter | undefined;
  const activeStatus: InvoiceStatusFilter =
    statusParam && VALID_STATUS_SET.has(statusParam) ? statusParam : "all";
  const searchQuery = resolved.q?.trim() ?? "";
  const pageNumber = Math.max(1, Number.parseInt(resolved.page ?? "1", 10) || 1);

  const result = await listInvoices(business.id, {
    status: activeStatus,
    search: searchQuery,
    page: pageNumber,
    pageSize: 15,
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Invoices
          </h1>
          <p className="text-sm text-muted-foreground">
            Create, finalize, and track GST invoices for {business.business_name}.
          </p>
        </div>

        <Link
          href="/invoices/new"
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
            "h-10 cursor-pointer px-4 shadow-xs sm:h-9 sm:self-start",
          )}
        >
          <Plus className="size-4" aria-hidden="true" />
          Create Invoice
        </Link>
      </div>

      {/* Search & Status Tabs */}
      <div className="space-y-3">
        <form
          action="/invoices"
          method="get"
          className="flex items-center gap-2"
        >
          {activeStatus !== "all" ? (
            <input type="hidden" name="status" value={activeStatus} />
          ) : null}
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              defaultValue={searchQuery}
              aria-label="Search invoices"
              placeholder="Search invoice #, ref, or customer..."
              className="h-10 bg-card pl-9 sm:h-9"
            />
          </div>
          <button
            type="submit"
            className={cn(
              buttonVariants({ variant: "outline", size: "default" }),
              "h-10 shrink-0 cursor-pointer bg-card px-3.5 sm:h-9",
            )}
          >
            Search
          </button>
          {searchQuery ? (
            <Link
              href={buildInvoicesHref({ status: activeStatus })}
              className="shrink-0 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Clear
            </Link>
          ) : null}
        </form>

        <nav
          aria-label="Invoice status filter"
          className="flex flex-nowrap gap-1.5 overflow-x-auto border-b border-border pb-3 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden"
        >
          {STATUS_TABS.map((tab) => {
            const isActive = activeStatus === tab.value;
            const count = result.statusCounts[tab.value];
            return (
              <Link
                key={tab.value}
                href={buildInvoicesHref({
                  status: tab.value,
                  q: searchQuery,
                  page: 1,
                })}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                  isActive
                    ? "border-primary/25 bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                    isActive
                      ? "bg-primary/15 text-primary"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Invoice Table / Empty State */}
      {result.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-6" aria-hidden="true" />}
          title={
            searchQuery || activeStatus !== "all"
              ? "No matching invoices"
              : "No invoices yet"
          }
          description={
            searchQuery || activeStatus !== "all"
              ? "Try clearing your search or switching to another status tab."
              : "Create your first draft or GST tax invoice to start billing customers."
          }
          action={
            <Link
              href="/invoices/new"
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "h-9 cursor-pointer px-4 shadow-xs",
              )}
            >
              <Plus className="size-4" aria-hidden="true" />
              Create Invoice
            </Link>
          }
          className="border-border bg-card shadow-xs"
        />
      ) : (
        <div className="space-y-4">
          {/* Mobile Card List */}
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs md:hidden">
            {result.items.map((inv) => {
              const href =
                inv.status === "draft"
                  ? `/invoices/${inv.id}/edit`
                  : `/invoices/${inv.id}`;
              const balanceText =
                inv.status === "draft" || inv.status === "cancelled"
                  ? "—"
                  : formatINR(inv.outstanding_paise);

              return (
                <Link
                  key={inv.id}
                  href={href}
                  className="block space-y-2.5 p-4 transition-colors hover:bg-muted/45"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-mono text-sm font-semibold text-primary">
                        {inv.invoice_number ?? "DRAFT"}
                      </span>
                      <p className="truncate text-sm font-medium text-foreground">
                        {inv.customer_business_name ||
                          inv.customer_name ||
                          "No customer selected"}
                      </p>
                    </div>
                    <StatusBadge status={inv.effective_status} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Issued {formatDateShort(inv.invoice_date)} · Due{" "}
                      {formatDateShort(inv.due_date)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/60 pt-2 text-xs">
                    <span className="text-muted-foreground">
                      Total{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {formatINR(inv.total_paise)}
                      </strong>
                    </span>
                    <span className="text-muted-foreground">
                      Balance{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {balanceText}
                      </strong>
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Desktop DataTable */}
          <div className="hidden md:block">
            <DataTable containerClassName="shadow-xs">
              <DataTableHeader>
                <DataTableRow className="hover:bg-transparent">
                  <DataTableHead className="uppercase">Invoice</DataTableHead>
                  <DataTableHead className="uppercase">Customer</DataTableHead>
                  <DataTableHead className="uppercase">Date</DataTableHead>
                  <DataTableHead className="uppercase">Due</DataTableHead>
                  <DataTableHead className="uppercase">Status</DataTableHead>
                  <DataTableHead className="text-right uppercase">
                    Total
                  </DataTableHead>
                  <DataTableHead className="text-right uppercase">
                    Balance
                  </DataTableHead>
                </DataTableRow>
              </DataTableHeader>
              <DataTableBody>
                {result.items.map((inv) => {
                  const href =
                    inv.status === "draft"
                      ? `/invoices/${inv.id}/edit`
                      : `/invoices/${inv.id}`;
                  return (
                    <DataTableRow key={inv.id}>
                      <DataTableCell className="font-medium">
                        <Link
                          href={href}
                          className="font-mono text-sm font-semibold text-primary hover:underline"
                        >
                          {inv.invoice_number ?? "DRAFT"}
                        </Link>
                        {inv.reference_number ? (
                          <p className="text-xs text-muted-foreground">
                            Ref: {inv.reference_number}
                          </p>
                        ) : null}
                      </DataTableCell>
                      <DataTableCell>
                        <p className="font-medium text-foreground">
                          {inv.customer_business_name ||
                            inv.customer_name ||
                            "No customer selected"}
                        </p>
                        {inv.customer_business_name && inv.customer_name ? (
                          <p className="text-xs text-muted-foreground">
                            {inv.customer_name}
                          </p>
                        ) : null}
                      </DataTableCell>
                      <DataTableCell className="text-muted-foreground whitespace-nowrap">
                        {formatDateShort(inv.invoice_date)}
                      </DataTableCell>
                      <DataTableCell className="text-muted-foreground whitespace-nowrap">
                        {formatDateShort(inv.due_date)}
                      </DataTableCell>
                      <DataTableCell>
                        <StatusBadge status={inv.effective_status} />
                      </DataTableCell>
                      <DataTableCell className="text-right font-mono font-medium text-foreground tabular-nums whitespace-nowrap">
                        {formatINR(inv.total_paise)}
                      </DataTableCell>
                      <DataTableCell className="text-right font-mono font-medium text-muted-foreground tabular-nums whitespace-nowrap">
                        {inv.status === "draft" || inv.status === "cancelled"
                          ? "—"
                          : formatINR(inv.outstanding_paise)}
                      </DataTableCell>
                    </DataTableRow>
                  );
                })}
              </DataTableBody>
            </DataTable>
          </div>

          {/* Pagination */}
          {result.totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
              <span>
                Page {result.page} of {result.totalPages} ({result.totalCount}{" "}
                invoices)
              </span>
              <div className="flex items-center gap-2">
                {result.page > 1 ? (
                  <Link
                    href={buildInvoicesHref({
                      status: activeStatus,
                      q: searchQuery,
                      page: result.page - 1,
                    })}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "xs" }),
                      "cursor-pointer bg-card",
                    )}
                  >
                    Previous
                  </Link>
                ) : null}
                {result.page < result.totalPages ? (
                  <Link
                    href={buildInvoicesHref({
                      status: activeStatus,
                      q: searchQuery,
                      page: result.page + 1,
                    })}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "xs" }),
                      "cursor-pointer bg-card",
                    )}
                  >
                    Next
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
