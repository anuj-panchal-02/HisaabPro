import * as React from "react";
import { cn } from "@/lib/utils";

export interface DataTableProps extends React.ComponentProps<"table"> {
  /** Optional class names applied to the horizontal scroll wrapper around the table. */
  containerClassName?: string;
}

/**
 * Responsive, horizontally scrollable table container using HisaabPro card and border tokens.
 */
function DataTable({
  className,
  containerClassName,
  ...props
}: DataTableProps) {
  return (
    <div
      data-slot="data-table-container"
      className={cn(
        "relative w-full overflow-x-auto rounded-xl border border-border bg-card",
        containerClassName,
      )}
    >
      <table
        data-slot="data-table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  );
}

/**
 * Semantic `<thead>` wrapper for table column header rows.
 */
function DataTableHeader({
  className,
  ...props
}: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="data-table-header"
      className={cn("bg-muted/40 [&_tr]:border-b [&_tr]:border-border", className)}
      {...props}
    />
  );
}

/**
 * Semantic `<tbody>` wrapper for table data rows and empty states.
 */
function DataTableBody({
  className,
  ...props
}: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="data-table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

/**
 * Table row with subtle hover highlighting and bottom divider.
 */
function DataTableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="data-table-row"
      className={cn(
        "border-b border-border transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Column header cell with compact `text-xs` medium muted-foreground hierarchy.
 */
function DataTableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="data-table-head"
      className={cn(
        "h-10 px-4 text-left align-middle text-xs font-medium tracking-wide whitespace-nowrap text-muted-foreground [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Standard table body cell with balanced horizontal/vertical padding.
 */
function DataTableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="data-table-cell"
      className={cn(
        "px-4 py-3 align-middle text-sm text-foreground [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

export interface DataTableEmptyProps extends React.ComponentProps<"td"> {
  /** Optional class names applied to the enclosing empty-state table row. */
  rowClassName?: string;
}

/**
 * Full-width empty-state row rendered inside `DataTableBody` when a table has no rows.
 */
function DataTableEmpty({
  colSpan,
  className,
  rowClassName,
  children,
  ...props
}: DataTableEmptyProps) {
  return (
    <tr
      data-slot="data-table-empty-row"
      className={cn("border-b-0", rowClassName)}
    >
      <td
        data-slot="data-table-empty"
        colSpan={colSpan}
        className={cn(
          "px-4 py-10 text-center text-sm text-muted-foreground",
          className,
        )}
        {...props}
      >
        {children}
      </td>
    </tr>
  );
}

export {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableEmpty,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
};
