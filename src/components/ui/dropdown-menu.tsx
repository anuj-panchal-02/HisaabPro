"use client";

import * as React from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { cn } from "@/lib/utils";

const DropdownMenuGroupContext = React.createContext(false);

function mergeClassName<State>(
  baseClassName: string,
  className?: string | ((state: State) => string | undefined),
): string | ((state: State) => string | undefined) {
  if (typeof className === "function") {
    return (state) => cn(baseClassName, className(state));
  }
  return cn(baseClassName, className);
}

/**
 * Root state provider coordinating a dropdown menu trigger and its floating list.
 */
function DropdownMenu<Payload = unknown>(
  props: MenuPrimitive.Root.Props<Payload>,
) {
  return <MenuPrimitive.Root {...props} />;
}

/**
 * Interactive trigger element that toggles its associated dropdown menu.
 */
function DropdownMenuTrigger<Payload = unknown>({
  className,
  ...props
}: MenuPrimitive.Trigger.Props<Payload>) {
  return (
    <MenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      className={className}
      {...props}
    />
  );
}

/**
 * Portaled, positioned floating menu surface with keyboard navigation and Escape dismissal.
 */
function DropdownMenuContent({
  className,
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<
    MenuPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="z-50 outline-none"
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={mergeClassName(
            "z-50 max-h-(--available-height) min-w-44 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-xl border border-border bg-card p-1 text-card-foreground shadow-lg outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

/**
 * Semantic group container associating related menu items with a `DropdownMenuLabel`.
 */
function DropdownMenuGroup({
  className,
  ...props
}: MenuPrimitive.Group.Props) {
  return (
    <DropdownMenuGroupContext.Provider value={true}>
      <MenuPrimitive.Group
        data-slot="dropdown-menu-group"
        className={className}
        {...props}
      />
    </DropdownMenuGroupContext.Provider>
  );
}

export interface DropdownMenuItemProps extends MenuPrimitive.Item.Props {
  /** Adds leading inset padding to align with items that include a leading icon. */
  inset?: boolean;
  /** Visual emphasis variant for standard or destructive actions. */
  variant?: "default" | "destructive";
}

/**
 * Interactive action row inside a dropdown menu.
 */
function DropdownMenuItem({
  className,
  inset = false,
  variant = "default",
  ...props
}: DropdownMenuItemProps) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset ? "" : undefined}
      data-variant={variant}
      className={mergeClassName(
        "relative flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[inset]:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:data-highlighted:bg-destructive/10 data-[variant=destructive]:data-highlighted:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Horizontal divider separating sections inside a dropdown menu.
 */
function DropdownMenuSeparator({
  className,
  ...props
}: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={mergeClassName("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export interface DropdownMenuLabelProps extends MenuPrimitive.GroupLabel.Props {
  /** Adds leading inset padding to align with inset menu items. */
  inset?: boolean;
}

/**
 * Section label for a dropdown menu, delegating to `Menu.GroupLabel` when nested in `DropdownMenuGroup`.
 */
function DropdownMenuLabel({
  className,
  style,
  inset = false,
  render: _render,
  ...props
}: DropdownMenuLabelProps) {
  const isInsideGroup = React.useContext(DropdownMenuGroupContext);
  const baseClassName =
    "px-2 py-1.5 text-xs font-medium text-muted-foreground data-[inset]:pl-8";

  // Menu.GroupLabel throws if rendered outside Menu.Group; fall back to a plain element when used standalone.
  if (isInsideGroup) {
    return (
      <MenuPrimitive.GroupLabel
        data-slot="dropdown-menu-label"
        data-inset={inset ? "" : undefined}
        className={mergeClassName(baseClassName, className)}
        style={style}
        render={_render}
        {...props}
      />
    );
  }

  const resolvedClassName =
    typeof className === "function" ? className({}) : className;
  const resolvedStyle = typeof style === "function" ? style({}) : style;

  return (
    <div
      data-slot="dropdown-menu-label"
      data-inset={inset ? "" : undefined}
      className={cn(baseClassName, resolvedClassName)}
      style={resolvedStyle}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};
