"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface PrintInvoiceButtonProps {
  className?: string;
}

/**
 * Client trigger for browser print / Save as PDF on the public invoice view.
 */
export function PrintInvoiceButton({ className }: PrintInvoiceButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => window.print()}
      className={className ? `cursor-pointer bg-card ${className}` : "cursor-pointer bg-card"}
    >
      <Printer className="size-4" aria-hidden="true" />
      Print / Save PDF
    </Button>
  );
}
