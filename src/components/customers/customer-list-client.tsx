"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Building2,
  Eye,
  Mail,
  Pencil,
  Phone,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { UpgradePlanLink } from "@/components/billing/plan-limit-alert";
import { CustomerArchiveDialog } from "@/components/customers/customer-archive-dialog";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { formatINR } from "@/lib/format";
import type { CustomerWithMetrics } from "@/lib/queries/customers";
import { matchesCustomerSearch } from "@/lib/schemas/customer";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/database";

type FilterTab = "active" | "archived";

export interface CustomerListClientProps {
  customers: CustomerWithMetrics[];
}

export function CustomerListClient({ customers }: CustomerListClientProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = React.useState<FilterTab>("active");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingCustomer, setEditingCustomer] = React.useState<Customer | null>(null);
  const [archiveTarget, setArchiveTarget] = React.useState<Customer | null>(null);
  const [planLimitMessage, setPlanLimitMessage] = React.useState<string | null>(null);

  const activeCount = React.useMemo(
    () => customers.filter((customer) => customer.archived_at === null).length,
    [customers],
  );
  const archivedCount = customers.length - activeCount;

  const filteredCustomers = React.useMemo(() => {
    return customers.filter((customer) => {
      const matchesStatus =
        statusFilter === "active"
          ? customer.archived_at === null
          : customer.archived_at !== null;

      if (!matchesStatus) {
        return false;
      }

      return matchesCustomerSearch(customer, searchQuery);
    });
  }, [customers, statusFilter, searchQuery]);

  function handleMutationSuccess() {
    setPlanLimitMessage(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            Customers
          </h1>
          <p className="text-sm text-slate-500">
            Manage billing contacts, GSTIN details, and customer receivable ledgers.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="bg-indigo-600 text-white hover:bg-indigo-700 sm:self-start"
        >
          <UserPlus className="size-4" />
          Add Customer
        </Button>
      </div>

      {planLimitMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{planLimitMessage}</span>
          </div>
          <div className="flex items-center gap-2">
            <UpgradePlanLink />
            <button
              type="button"
              onClick={() => setPlanLimitMessage(null)}
              aria-label="Dismiss notice"
              className="rounded p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-700"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {customers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title="No customers yet"
          description="Add your first customer with their name, WhatsApp phone, and optional GSTIN to start creating invoices in seconds."
          action={
            <Button
              type="button"
              size="lg"
              onClick={() => setCreateOpen(true)}
              className="bg-indigo-600 px-5 text-white hover:bg-indigo-700"
            >
              <UserPlus className="size-4" />
              Add Your First Customer
            </Button>
          }
          className="bg-white shadow-sm"
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          {/* Toolbar: Status Tabs + Search */}
          <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div
              role="tablist"
              aria-label="Customer status filter"
              className="inline-flex w-fit rounded-lg border border-slate-200/80 bg-white p-1"
            >
              {(
                [
                  { id: "active", label: "Active", count: activeCount },
                  { id: "archived", label: "Archived", count: archivedCount },
                ] as const
              ).map((tab) => {
                const selected = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setStatusFilter(tab.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      selected
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[11px] tabular-nums",
                        selected
                          ? "bg-indigo-100 text-indigo-700"
                          : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search name, business, phone, email..."
                aria-label="Search customers"
                className="bg-white pr-8 pl-9"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <CardContent className="p-0">
            {filteredCustomers.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  compact
                  icon={<Users className="size-5" />}
                  title={
                    searchQuery.trim()
                      ? "No matching customers"
                      : statusFilter === "archived"
                        ? "No archived customers"
                        : "No active customers"
                  }
                  description={
                    searchQuery.trim()
                      ? `No ${statusFilter} customers match "${searchQuery.trim()}".`
                      : statusFilter === "archived"
                        ? "Archived customers appear here so you can still view their ledger or restore them anytime."
                        : "All customers are currently archived. Restore an archived customer or add a new one."
                  }
                  action={
                    searchQuery.trim() ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSearchQuery("")}
                      >
                        Clear search
                      </Button>
                    ) : statusFilter === "active" ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setCreateOpen(true)}
                        className="bg-indigo-600 text-white hover:bg-indigo-700"
                      >
                        <UserPlus className="size-4" />
                        Add Customer
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {filteredCustomers.map((customer) => (
                    <div key={customer.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            href={`/customers/${customer.id}`}
                            className="block truncate text-sm font-semibold text-slate-950 hover:text-indigo-600"
                          >
                            {customer.name}
                          </Link>
                          {customer.business_name ? (
                            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                              <Building2 className="size-3 shrink-0" />
                              {customer.business_name}
                            </p>
                          ) : null}
                        </div>
                        {customer.archived_at ? (
                          <span className="shrink-0 rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                            Archived
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        {customer.phone ? (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Phone className="size-3 text-slate-400" />
                            {customer.phone}
                          </span>
                        ) : null}
                        {customer.email ? (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Mail className="size-3 text-slate-400" />
                            {customer.email}
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                        <div>
                          <p className="text-slate-500">Total Invoiced</p>
                          <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                            {formatINR(customer.metrics.totalInvoicedPaise)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-slate-500">Outstanding</p>
                          <p
                            className={cn(
                              "mt-0.5 font-mono font-semibold tabular-nums",
                              customer.metrics.outstandingPaise > 0
                                ? "text-amber-700"
                                : "text-slate-900",
                            )}
                          >
                            {formatINR(customer.metrics.outstandingPaise)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/customers/${customer.id}`}
                          className={cn(
                            buttonVariants({ variant: "outline", size: "xs" }),
                          )}
                        >
                          <Eye className="size-3" />
                          Ledger
                        </Link>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setEditingCustomer(customer)}
                        >
                          <Pencil className="size-3" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setArchiveTarget(customer)}
                          className={
                            customer.archived_at
                              ? "text-indigo-700 hover:bg-indigo-50 hover:text-indigo-800"
                              : "text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                          }
                        >
                          {customer.archived_at ? (
                            <>
                              <RotateCcw className="size-3" />
                              Restore
                            </>
                          ) : (
                            <>
                              <Archive className="size-3" />
                              Archive
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/40 text-xs font-medium text-slate-500 uppercase">
                        <th className="py-3 pr-4 pl-6">Customer</th>
                        <th className="py-3 pr-4">Contact</th>
                        <th className="py-3 pr-4">State / GSTIN</th>
                        <th className="py-3 pr-4 text-right">Invoices</th>
                        <th className="py-3 pr-4 text-right">Total Invoiced</th>
                        <th className="py-3 pr-4 text-right">Outstanding</th>
                        <th className="py-3 pr-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCustomers.map((customer) => (
                        <tr
                          key={customer.id}
                          className="transition-colors hover:bg-slate-50/70"
                        >
                          <td className="py-3.5 pr-4 pl-6">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/customers/${customer.id}`}
                                  className="truncate font-semibold text-slate-950 hover:text-indigo-600 hover:underline"
                                >
                                  {customer.name}
                                </Link>
                                {customer.archived_at ? (
                                  <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                                    Archived
                                  </span>
                                ) : null}
                              </div>
                              {customer.business_name ? (
                                <p className="truncate text-xs text-slate-500">
                                  {customer.business_name}
                                </p>
                              ) : null}
                            </div>
                          </td>

                          <td className="py-3.5 pr-4">
                            <div className="space-y-0.5 text-xs">
                              <p className="font-mono text-slate-700">
                                {customer.phone || "—"}
                              </p>
                              <p className="truncate text-slate-500">
                                {customer.email || "—"}
                              </p>
                            </div>
                          </td>

                          <td className="py-3.5 pr-4">
                            <div className="space-y-0.5 text-xs">
                              <p className="text-slate-700">{customer.state || "—"}</p>
                              <p className="font-mono text-slate-500">
                                {customer.gstin || "Unregistered"}
                              </p>
                            </div>
                          </td>

                          <td className="py-3.5 pr-4 text-right font-mono text-slate-700 tabular-nums">
                            {customer.metrics.invoiceCount}
                          </td>

                          <td className="py-3.5 pr-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                            {formatINR(customer.metrics.totalInvoicedPaise)}
                          </td>

                          <td
                            className={cn(
                              "py-3.5 pr-4 text-right font-mono font-semibold tabular-nums",
                              customer.metrics.outstandingPaise > 0
                                ? "text-amber-700"
                                : "text-slate-900",
                            )}
                          >
                            {formatINR(customer.metrics.outstandingPaise)}
                          </td>

                          <td className="py-3.5 pr-6 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Link
                                href={`/customers/${customer.id}`}
                                title="View Ledger"
                                aria-label={`View ledger for ${customer.name}`}
                                className={cn(
                                  buttonVariants({ variant: "ghost", size: "icon-sm" }),
                                  "text-slate-600 hover:text-indigo-700",
                                )}
                              >
                                <Eye className="size-4" />
                              </Link>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Edit Customer"
                                aria-label={`Edit ${customer.name}`}
                                onClick={() => setEditingCustomer(customer)}
                                className="text-slate-600 hover:text-slate-900"
                              >
                                <Pencil className="size-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title={
                                  customer.archived_at
                                    ? "Restore Customer"
                                    : "Archive Customer"
                                }
                                aria-label={
                                  customer.archived_at
                                    ? `Restore ${customer.name}`
                                    : `Archive ${customer.name}`
                                }
                                onClick={() => setArchiveTarget(customer)}
                                className={
                                  customer.archived_at
                                    ? "text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700"
                                    : "text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                                }
                              >
                                {customer.archived_at ? (
                                  <RotateCcw className="size-4" />
                                ) : (
                                  <Archive className="size-4" />
                                )}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      <CustomerFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSuccess={handleMutationSuccess}
      />

      <CustomerFormDialog
        open={Boolean(editingCustomer)}
        onOpenChange={(open) => {
          if (!open) setEditingCustomer(null);
        }}
        customer={editingCustomer}
        onSuccess={handleMutationSuccess}
      />

      <CustomerArchiveDialog
        customer={archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onSuccess={handleMutationSuccess}
        onPlanLimitReached={(message) => setPlanLimitMessage(message)}
      />
    </div>
  );
}
