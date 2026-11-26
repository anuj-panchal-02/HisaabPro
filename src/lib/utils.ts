import { cn } from "cn";

export { cn };

/**
 * Combines a static base class string with a Base UI `className` prop (string or state callback).
 */
export function mergeClassName<State>(
  baseClassName: string,
  className?: string | ((state: State) => string | undefined),
): string | ((state: State) => string | undefined) {
  if (typeof className === "function") {
    return (state) => cn(baseClassName, className(state));
  }
  return cn(baseClassName, className);
}
