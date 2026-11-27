import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectProps extends React.ComponentProps<"select"> {
  /** Optional classes applied to the outer wrapper positioning the select and chevron icon. */
  wrapperClassName?: string;
}

/**
 * Styled native `<select>` control matching `Input` focus and invalid ring tokens.
 */
function Select({
  className,
  wrapperClassName,
  children,
  ...props
}: SelectProps) {
  return (
    <div
      data-slot="select-wrapper"
      className={cn("relative flex w-full items-center", wrapperClassName)}
    >
      <select
        data-slot="select"
        className={cn(
          "peer block h-9 w-full min-w-0 truncate appearance-none [-webkit-appearance:none] bg-none rounded-lg border border-input bg-background py-1 pr-8 pl-3 text-sm shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 size-4 text-muted-foreground peer-disabled:opacity-50"
      />
    </div>
  );
}

export { Select };
