import Link from "next/link";
import { FileText, Plus, Search } from "lucide-react";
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Invoices
          </h1>
          <p className="text-sm text-slate-500">
            Create, finalize, and track GST invoices for {business.business_name}.
          </p>
        </div>

        <Link
          href="/invoices/new"
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
        >
          <Plus className="size-4" />
          Create Invoice
        </Link>
      </div>

      {/* Search & Status Tabs */}
      <div className="space-y-3">
        <form
          action="/invoices"
          method="get"
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          {activeStatus !== "all" ? (
            <input type="hidden" name="status" value={activeStatus} />
          ) : null}
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              name="q"
              defaultValue={searchQuery}
              placeholder="Search invoice #, reference, or customer..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50"
            >
              Search
            </button>
            {searchQuery ? (
              <Link
                href={buildInvoicesHref({ status: activeStatus })}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Clear
              </Link>
            ) : null}
          </div>
        </form>

        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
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
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  isActive
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                    isActive
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-slate-100 text-slate-600",
                  )}
                >
                  {count}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Invoice Table / Empty State */}
      {result.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-6" />}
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
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              <Plus className="size-4" />
              Create Invoice
            </Link>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((inv) => {
                  const href =
                    inv.status === "draft"
                      ? `/invoices/${inv.id}/edit`
                      : `/invoices/${inv.id}`;
                  return (
                    <tr
                      key={inv.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3 font-medium">
                        <Link
                          href={href}
                          className="font-mono text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                          {inv.invoice_number ?? "DRAFT"}
                        </Link>
                        {inv.reference_number ? (
                          <p className="text-xs text-slate-400">
                            Ref: {inv.reference_number}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {inv.customer_business_name ||
                            inv.customer_name ||
                            "No customer selected"}
                        </p>
                        {inv.customer_business_name && inv.customer_name ? (
                          <p className="text-xs text-slate-500">
                            {inv.customer_name}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatDateShort(inv.invoice_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatDateShort(inv.due_date)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.effective_status} />
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(inv.total_paise)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                        {inv.status === "draft" || inv.status === "cancelled"
                          ? "—"
                          : formatINR(inv.outstanding_paise)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {result.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-600">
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
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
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
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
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
