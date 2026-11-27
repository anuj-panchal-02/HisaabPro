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
          className="h-10 cursor-pointer bg-card px-3 sm:h-9"
        >
          <Pencil className="size-3.5" aria-hidden="true" />
          Edit
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setArchiveOpen(true)}
          className={cn(
            "ml-1 h-10 cursor-pointer bg-card px-3 sm:h-9",
            isArchived
              ? "border-primary/30 text-primary hover:bg-primary/5"
              : "border-amber-200 text-amber-800 hover:bg-amber-50",
          )}
        >
          {isArchived ? (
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

        {!isArchived ? (
          <Link
            href={`/invoices/new?customerId=${customer.id}`}
            className={cn(
              buttonVariants({ variant: "default", size: "sm" }),
              "h-10 cursor-pointer px-3.5 shadow-xs sm:h-9",
            )}
          >
            <FilePlus2 className="size-3.5" aria-hidden="true" />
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
