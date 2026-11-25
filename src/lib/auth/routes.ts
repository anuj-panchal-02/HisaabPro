export const PROTECTED_ROUTE_PREFIXES = [
  "/dashboard",
  "/invoices",
  "/customers",
  "/payments",
  "/reports",
  "/settings",
  "/onboarding",
] as const;

export const GUEST_ONLY_ROUTE_PREFIXES = ["/login", "/register"] as const;

export function matchesRoutePrefix(
  pathname: string,
  prefixes: readonly string[],
): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isProtectedRoute(pathname: string): boolean {
  return matchesRoutePrefix(pathname, PROTECTED_ROUTE_PREFIXES);
}

export function isGuestOnlyRoute(pathname: string): boolean {
  return matchesRoutePrefix(pathname, GUEST_ONLY_ROUTE_PREFIXES);
}
