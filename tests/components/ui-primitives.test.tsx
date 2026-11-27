import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableEmpty,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/ui/data-table";

describe("UI primitives", () => {
  describe("Badge", () => {
    it("returns expected semantic token classes for variants", () => {
      const defaultClasses = badgeVariants({ variant: "default" });
      expect(defaultClasses).toContain("bg-primary");
      expect(defaultClasses).toContain("text-primary-foreground");

      const secondaryClasses = badgeVariants({ variant: "secondary" });
      expect(secondaryClasses).toContain("bg-secondary");
      expect(secondaryClasses).toContain("text-secondary-foreground");

      const outlineClasses = badgeVariants({ variant: "outline" });
      expect(outlineClasses).toContain("border-border");
      expect(outlineClasses).toContain("text-foreground");

      const successClasses = badgeVariants({ variant: "success" });
      expect(successClasses).toContain("bg-emerald-50");
      expect(successClasses).toContain("text-emerald-700");
      expect(successClasses).toContain("border-emerald-200");

      const warningClasses = badgeVariants({ variant: "warning" });
      expect(warningClasses).toContain("bg-amber-50");
      expect(warningClasses).toContain("text-amber-800");
      expect(warningClasses).toContain("border-amber-200");

      const destructiveClasses = badgeVariants({ variant: "destructive" });
      expect(destructiveClasses).toContain("text-destructive");
    });

    it("renders with data-slot and custom className", () => {
      const html = renderToStaticMarkup(
        <Badge variant="success" className="custom-badge">
          Paid
        </Badge>,
      );
      expect(html).toContain('data-slot="badge"');
      expect(html).toContain("custom-badge");
      expect(html).toContain("Paid");
    });
  });

  describe("Skeleton", () => {
    it("renders with data-slot, pulse animation, and custom className", () => {
      const html = renderToStaticMarkup(<Skeleton className="h-4 w-24" />);
      expect(html).toContain('data-slot="skeleton"');
      expect(html).toContain("animate-pulse");
      expect(html).toContain("h-4 w-24");
    });
  });

  describe("Select", () => {
    it("renders a styled select with options, wrapper sizing, and invalid state", () => {
      const html = renderToStaticMarkup(
        <Select
          defaultValue="inr"
          aria-invalid="true"
          wrapperClassName="w-40"
          className="h-8 text-xs"
        >
          <option value="inr">INR</option>
          <option value="usd">USD</option>
        </Select>,
      );
      expect(html).toContain('data-slot="select-wrapper"');
      expect(html).toContain("w-40");
      expect(html).toContain("<select");
      expect(html).toContain('data-slot="select"');
      expect(html).toContain('aria-invalid="true"');
      expect(html).toContain("h-8 text-xs");
      expect(html).toContain("<option");
      expect(html).toContain("INR");
      expect(html).toContain("peer ");
      expect(html).toContain("peer-disabled:opacity-50");

      const selectMatch = html.match(/<select[^>]*class="([^"]*)"/);
      expect(selectMatch).not.toBeNull();
      const selectClasses = selectMatch?.[1]?.split(/\s+/) ?? [];
      expect(selectClasses).toContain("block");
      expect(selectClasses).toContain("truncate");
      expect(selectClasses).toContain("appearance-none");
      expect(selectClasses).toContain("[-webkit-appearance:none]");
      expect(selectClasses).toContain("bg-none");
      expect(selectClasses).not.toContain("flex");
    });
  });

  describe("Tabs", () => {
    it("exports and renders Tabs primitives via SSR without throwing", () => {
      expect(Tabs).toBeDefined();
      expect(TabsList).toBeDefined();
      expect(TabsTrigger).toBeDefined();
      expect(TabsContent).toBeDefined();

      const html = renderToStaticMarkup(
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="ledger">Ledger</TabsTrigger>
            <TabsTrigger value="x" disabled>
              Locked
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview">Overview panel</TabsContent>
          <TabsContent value="ledger">Ledger panel</TabsContent>
        </Tabs>,
      );

      expect(html).toContain('data-slot="tabs"');
      expect(html).toContain('data-slot="tabs-list"');
      expect(html).toContain('data-slot="tabs-trigger"');
      expect(html).toContain('data-slot="tabs-content"');
      expect(html).toContain("Overview");
      expect(html).toContain("Overview panel");
      expect(html).toContain("data-disabled");
      expect(html).toContain('aria-disabled="true"');
      expect(html).toContain("data-disabled:opacity-50");
      expect(html).toContain("data-disabled:pointer-events-none");
    });
  });

  describe("Tooltip", () => {
    it("exports and renders Tooltip primitives via SSR without throwing", () => {
      expect(TooltipProvider).toBeDefined();
      expect(Tooltip).toBeDefined();
      expect(TooltipTrigger).toBeDefined();
      expect(TooltipContent).toBeDefined();

      const html = renderToStaticMarkup(
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger>Help</TooltipTrigger>
            <TooltipContent>GSTIN info</TooltipContent>
          </Tooltip>
        </TooltipProvider>,
      );

      expect(html).toContain('data-slot="tooltip-trigger"');
      expect(html).toContain("Help");
    });
  });

  describe("Dialog", () => {
    it("exports all Dialog primitives and renders via SSR without throwing", () => {
      expect(Dialog).toBeDefined();
      expect(DialogTrigger).toBeDefined();
      expect(DialogPortal).toBeDefined();
      expect(DialogBackdrop).toBeDefined();
      expect(DialogContent).toBeDefined();
      expect(DialogHeader).toBeDefined();
      expect(DialogFooter).toBeDefined();
      expect(DialogTitle).toBeDefined();
      expect(DialogDescription).toBeDefined();
      expect(DialogClose).toBeDefined();

      const triggerHtml = renderToStaticMarkup(
        <Dialog>
          <DialogTrigger>New Client</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create client</DialogTitle>
              <DialogDescription>Add billing and GSTIN details.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose>Cancel</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>,
      );

      expect(triggerHtml).toContain('data-slot="dialog-trigger"');
      expect(triggerHtml).toContain("New Client");

      const layoutHtml = renderToStaticMarkup(
        <div>
          <DialogHeader className="custom-header">Header</DialogHeader>
          <DialogFooter className="custom-footer">Footer</DialogFooter>
        </div>,
      );

      expect(layoutHtml).toContain('data-slot="dialog-header"');
      expect(layoutHtml).toContain("custom-header");
      expect(layoutHtml).toContain('data-slot="dialog-footer"');
      expect(layoutHtml).toContain("custom-footer");
    });
  });

  describe("DropdownMenu", () => {
    it("exports all DropdownMenu primitives and renders via SSR without throwing", () => {
      expect(DropdownMenu).toBeDefined();
      expect(DropdownMenuTrigger).toBeDefined();
      expect(DropdownMenuContent).toBeDefined();
      expect(DropdownMenuGroup).toBeDefined();
      expect(DropdownMenuItem).toBeDefined();
      expect(DropdownMenuSeparator).toBeDefined();
      expect(DropdownMenuLabel).toBeDefined();

      const html = renderToStaticMarkup(
        <DropdownMenu>
          <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Invoice</DropdownMenuLabel>
            <DropdownMenuItem>Edit</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );

      expect(html).toContain('data-slot="dropdown-menu-trigger"');
      expect(html).toContain("Actions");

      const standaloneLabelHtml = renderToStaticMarkup(
        <DropdownMenuLabel render={<span />} inset>
          Standalone
        </DropdownMenuLabel>,
      );
      expect(standaloneLabelHtml).toContain("<span");
      expect(standaloneLabelHtml).toContain('data-slot="dropdown-menu-label"');
      expect(standaloneLabelHtml).toContain("data-inset");
      expect(standaloneLabelHtml).toContain("Standalone");

      const groupedLabelHtml = renderToStaticMarkup(
        <DropdownMenuGroup>
          <DropdownMenuLabel render={<span />}>Grouped</DropdownMenuLabel>
        </DropdownMenuGroup>,
      );
      expect(groupedLabelHtml).toContain('data-slot="dropdown-menu-group"');
      expect(groupedLabelHtml).toContain('role="group"');
      expect(groupedLabelHtml).toContain("<span");
      expect(groupedLabelHtml).toContain("Grouped");
    });
  });

  describe("DataTable", () => {
    it("renders responsive overflow container, column headers, and rows", () => {
      expect(DataTable).toBeDefined();
      expect(DataTableHeader).toBeDefined();
      expect(DataTableBody).toBeDefined();
      expect(DataTableRow).toBeDefined();
      expect(DataTableHead).toBeDefined();
      expect(DataTableCell).toBeDefined();
      expect(DataTableEmpty).toBeDefined();

      const html = renderToStaticMarkup(
        <DataTable containerClassName="shadow-xs">
          <DataTableHeader>
            <DataTableRow>
              <DataTableHead>Invoice #</DataTableHead>
              <DataTableHead>Client</DataTableHead>
              <DataTableHead className="text-right">Amount</DataTableHead>
            </DataTableRow>
          </DataTableHeader>
          <DataTableBody>
            <DataTableRow>
              <DataTableCell>INV-001</DataTableCell>
              <DataTableCell>Acme Pvt Ltd</DataTableCell>
              <DataTableCell className="text-right tabular-nums">₹12,500</DataTableCell>
            </DataTableRow>
          </DataTableBody>
        </DataTable>,
      );

      expect(html).toContain('data-slot="data-table-container"');
      expect(html).toContain("overflow-x-auto");
      expect(html).toContain("shadow-xs");
      expect(html).toContain("<table");
      expect(html).toContain('data-slot="data-table"');
      expect(html).toContain('data-slot="data-table-header"');
      expect(html).toContain('data-slot="data-table-head"');
      expect(html).toContain("Invoice #");
      expect(html).toContain('data-slot="data-table-body"');
      expect(html).toContain('data-slot="data-table-row"');
      expect(html).toContain('data-slot="data-table-cell"');
      expect(html).toContain("INV-001");
      expect(html).toContain("Acme Pvt Ltd");
    });

    it("renders the empty-state slot inside table body", () => {
      const html = renderToStaticMarkup(
        <DataTable>
          <DataTableHeader>
            <DataTableRow>
              <DataTableHead>Invoice #</DataTableHead>
              <DataTableHead>Client</DataTableHead>
              <DataTableHead>Status</DataTableHead>
            </DataTableRow>
          </DataTableHeader>
          <DataTableBody>
            <DataTableEmpty colSpan={3}>No invoices recorded yet.</DataTableEmpty>
          </DataTableBody>
        </DataTable>,
      );

      expect(html).toContain('data-slot="data-table-empty-row"');
      expect(html).toContain('data-slot="data-table-empty"');
      expect(html).toContain('colSpan="3"');
      expect(html).toContain("No invoices recorded yet.");
    });
  });
});
