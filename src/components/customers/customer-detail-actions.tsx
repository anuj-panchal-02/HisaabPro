"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, FilePlus2, Pencil, RotateCcw } from "lucide-react";
import { CustomerArchiveDialog } from "@/components/customers/customer-archive-dialog";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/database";

export interface CustomerDetailActionsProps {
  customer: Customer;
}

/**
 * Client action bar on `/customers/[id]` for editing, archiving/restoring, or creating an invoice.
 */
export function CustomerDetailActions({ customer }: CustomerDetailActionsProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);

  const isArchived = Boolean(customer.archived_at);

  function handleMutationSuccess() {
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setEditOpen(true)}
        >
          <Pencil className="size-3.5" />
          Edit
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setArchiveOpen(true)}
          className={
            isArchived
              ? "border-indigo-200 text-indigo-700 hover:bg-indigo-50"
              : "border-amber-200 text-amber-800 hover:bg-amber-50"
          }
        >
          {isArchived ? (
            <>
              <RotateCcw className="size-3.5" />
              Restore
            </>
          ) : (
            <>
              <Archive className="size-3.5" />
              Archive
            </>
          )}
        </Button>

        {!isArchived ? (
          <Link
            href={`/invoices/new?customerId=${customer.id}`}
            className={cn(
              buttonVariants({ size: "sm" }),
              "bg-indigo-600 text-white hover:bg-indigo-700",
            )}
          >
            <FilePlus2 className="size-3.5" />
            Create Invoice
          </Link>
        ) : null}
      </div>

      <CustomerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        customer={customer}
        onSuccess={handleMutationSuccess}
      />

      <CustomerArchiveDialog
        customer={archiveOpen ? customer : null}
        onClose={() => setArchiveOpen(false)}
        onSuccess={handleMutationSuccess}
      />
    </>
  );
}
