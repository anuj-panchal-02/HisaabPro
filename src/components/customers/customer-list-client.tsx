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
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { formatINR } from "@/lib/format";
import type { CustomerWithMetrics } from "@/lib/queries/customers";
import { matchesCustomerSearch } from "@/lib/schemas/customer";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/database";

type FilterTab = "active" | "archived";

export interface CustomerListClientProps {
  customers: CustomerWithMetrics[];
}

/**
 * Interactive customer directory with active/archived filter tabs, search, mobile cards, and desktop table.
 */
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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Customers
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage billing contacts, GSTIN details, and customer receivable ledgers.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-10 cursor-pointer shadow-xs sm:h-9 sm:self-start"
        >
          <UserPlus className="size-4" aria-hidden="true" />
          Add Customer
        </Button>
      </div>

      {planLimitMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{planLimitMessage}</span>
          </div>
          <div className="flex items-center gap-2">
            <UpgradePlanLink />
            <button
              type="button"
              onClick={() => setPlanLimitMessage(null)}
              aria-label="Dismiss notice"
              className="cursor-pointer rounded p-1 text-destructive/70 transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {customers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" aria-hidden="true" />}
          title="No customers yet"
          description="Add your first customer with their name, WhatsApp phone, and optional GSTIN to start creating invoices in seconds."
          action={
            <Button
              type="button"
              size="lg"
              onClick={() => setCreateOpen(true)}
              className="cursor-pointer px-5 shadow-xs"
            >
              <UserPlus className="size-4" aria-hidden="true" />
              Add Your First Customer
            </Button>
          }
          className="border-border bg-card shadow-sm"
        />
      ) : (
        <Card className="gap-0 overflow-hidden border-border bg-card py-0 shadow-xs">
          {/* Toolbar: Status Tabs + Search */}
          <div className="flex flex-col gap-3 border-b border-border bg-muted/35 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div
              role="tablist"
              aria-label="Customer status filter"
              className="inline-flex w-fit rounded-lg border border-border bg-card p-1"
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
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      selected
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                        selected
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search name, phone, or GSTIN..."
                aria-label="Search customers"
                className="h-10 bg-card pr-8 pl-9 sm:h-9"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          <CardContent className="p-0">
            {filteredCustomers.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  compact
                  icon={<Users className="size-5" aria-hidden="true" />}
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
                        className="cursor-pointer"
                        onClick={() => setSearchQuery("")}
                      >
                        Clear search
                      </Button>
                    ) : statusFilter === "active" ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setCreateOpen(true)}
                        className="cursor-pointer shadow-xs"
                      >
                        <UserPlus className="size-4" aria-hidden="true" />
                        Add Customer
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="divide-y divide-border/70 md:hidden">
                  {filteredCustomers.map((customer) => (
                    <div key={customer.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            href={`/customers/${customer.id}`}
                            className="block truncate text-sm font-semibold text-foreground hover:text-primary"
                          >
                            {customer.name}
                          </Link>
                          {customer.business_name ? (
                            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                              <Building2 className="size-3 shrink-0" aria-hidden="true" />
                              {customer.business_name}
                            </p>
                          ) : null}
                        </div>
                        {customer.archived_at ? (
                          <Badge variant="secondary">Archived</Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {customer.phone ? (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Phone className="size-3" aria-hidden="true" />
                            {customer.phone}
                          </span>
                        ) : null}
                        {customer.email ? (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Mail className="size-3" aria-hidden="true" />
                            {customer.email}
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                        <div>
                          <p className="text-muted-foreground">Total Invoiced</p>
                          <p className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                            {formatINR(customer.metrics.totalInvoicedPaise)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-muted-foreground">Outstanding</p>
                          <p
                            className={cn(
                              "mt-0.5 font-mono font-semibold tabular-nums",
                              customer.metrics.outstandingPaise > 0
                                ? "text-amber-700"
                                : "text-foreground",
                            )}
                          >
                            {formatINR(customer.metrics.outstandingPaise)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/customers/${customer.id}`}
                            className={cn(
                              buttonVariants({ variant: "outline", size: "sm" }),
                              "h-10 cursor-pointer px-3 sm:h-9",
                            )}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            Ledger
                          </Link>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-10 cursor-pointer px-3 sm:h-9"
                            onClick={() => setEditingCustomer(customer)}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setArchiveTarget(customer)}
                          className={cn(
                            "h-10 cursor-pointer border px-3 sm:h-9",
                            customer.archived_at
                              ? "border-primary/20 text-primary hover:bg-primary/10 hover:text-primary"
                              : "border-amber-200/80 text-amber-700 hover:bg-amber-50 hover:text-amber-800",
                          )}
                        >
                          {customer.archived_at ? (
                            <>
                              <RotateCcw className="size-3.5" aria-hidden="true" />
                              Restore
                            </>
                          ) : (
                            <>
                              <Archive className="size-3.5" aria-hidden="true" />
                              Archive
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block">
                  <DataTable containerClassName="rounded-none border-0" className="min-w-[760px]">
                    <DataTableHeader>
                      <DataTableRow className="hover:bg-transparent">
                        <DataTableHead className="pl-6 uppercase">
                          Customer
                        </DataTableHead>
                        <DataTableHead className="uppercase">Contact</DataTableHead>
                        <DataTableHead className="uppercase">
                          State / GSTIN
                        </DataTableHead>
                        <DataTableHead className="text-right uppercase">
                          Invoices
                        </DataTableHead>
                        <DataTableHead className="text-right uppercase">
                          Total Invoiced
                        </DataTableHead>
                        <DataTableHead className="text-right uppercase">
                          Outstanding
                        </DataTableHead>
                        <DataTableHead className="pr-6 text-right uppercase">
                          Actions
                        </DataTableHead>
                      </DataTableRow>
                    </DataTableHeader>
                    <DataTableBody>
                      {filteredCustomers.map((customer) => (
                        <DataTableRow key={customer.id}>
                          <DataTableCell className="py-3.5 pl-6">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/customers/${customer.id}`}
                                  className="truncate font-semibold text-foreground hover:text-primary hover:underline"
                                >
                                  {customer.name}
                                </Link>
                                {customer.archived_at ? (
                                  <Badge variant="secondary">Archived</Badge>
                                ) : null}
                              </div>
                              {customer.business_name ? (
                                <p className="truncate text-xs text-muted-foreground">
                                  {customer.business_name}
                                </p>
                              ) : null}
                            </div>
                          </DataTableCell>

                          <DataTableCell className="py-3.5">
                            <div className="space-y-0.5 text-xs">
                              <p className="font-mono text-foreground/90">
                                {customer.phone || "—"}
                              </p>
                              <p className="truncate text-muted-foreground">
                                {customer.email || "—"}
                              </p>
                            </div>
                          </DataTableCell>

                          <DataTableCell className="py-3.5">
                            <div className="space-y-0.5 text-xs">
                              <p className="text-foreground/90">
                                {customer.state || "—"}
                              </p>
                              <p className="font-mono text-muted-foreground">
                                {customer.gstin || "Unregistered"}
                              </p>
                            </div>
                          </DataTableCell>

                          <DataTableCell className="py-3.5 text-right font-mono text-muted-foreground tabular-nums">
                            {customer.metrics.invoiceCount}
                          </DataTableCell>

                          <DataTableCell className="py-3.5 text-right font-mono font-medium text-foreground tabular-nums">
                            {formatINR(customer.metrics.totalInvoicedPaise)}
                          </DataTableCell>

                          <DataTableCell
                            className={cn(
                              "py-3.5 text-right font-mono font-semibold tabular-nums",
                              customer.metrics.outstandingPaise > 0
                                ? "text-amber-700"
                                : "text-foreground",
                            )}
                          >
                            {formatINR(customer.metrics.outstandingPaise)}
                          </DataTableCell>

                          <DataTableCell className="py-3.5 pr-6 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Link
                                href={`/customers/${customer.id}`}
                                title="View Ledger"
                                aria-label={`View ledger for ${customer.name}`}
                                className={cn(
                                  buttonVariants({ variant: "ghost", size: "icon-sm" }),
                                  "cursor-pointer text-muted-foreground hover:text-primary",
                                )}
                              >
                                <Eye className="size-4" aria-hidden="true" />
                              </Link>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Edit Customer"
                                aria-label={`Edit ${customer.name}`}
                                onClick={() => setEditingCustomer(customer)}
                                className="cursor-pointer text-muted-foreground hover:text-foreground"
                              >
                                <Pencil className="size-4" aria-hidden="true" />
                              </Button>
                              <span
                                aria-hidden="true"
                                className="mx-1 h-4 w-px bg-border"
                              />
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
                                className={cn(
                                  "cursor-pointer",
                                  customer.archived_at
                                    ? "text-primary hover:bg-primary/10 hover:text-primary"
                                    : "text-amber-600 hover:bg-amber-50 hover:text-amber-700",
                                )}
                              >
                                {customer.archived_at ? (
                                  <RotateCcw className="size-4" aria-hidden="true" />
                                ) : (
                                  <Archive className="size-4" aria-hidden="true" />
                                )}
                              </Button>
                            </div>
                          </DataTableCell>
                        </DataTableRow>
                      ))}
                    </DataTableBody>
                  </DataTable>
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
