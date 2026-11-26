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
});
