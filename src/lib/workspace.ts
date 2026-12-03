import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Business } from "@/types/database";

interface WorkspaceContext {
  userId: string | null;
  userEmail: string | null;
  business: Business | null;
}

/**
 * Loads the authenticated Supabase user and their single `businesses` workspace row.
 * Memoized per React server request so layout/header/footer callers share one auth + DB lookup.
 * Throws if the database query fails so transient errors never masquerade as missing onboarding.
 */
const loadWorkspaceContext = cache(async (): Promise<WorkspaceContext> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { userId: null, userEmail: null, business: null };
  }

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (businessError) {
    throw new Error(`Failed to load business workspace: ${businessError.message}`);
  }

  return {
    userId: user.id,
    userEmail: user.email ?? null,
    business,
  };
});

/**
 * Returns authentication status and the user's business workspace (if onboarded).
 */
export async function getWorkspaceStatus(): Promise<{
  isAuthenticated: boolean;
  business: Business | null;
}> {
  const { userId, business } = await loadWorkspaceContext();
  return {
    isAuthenticated: Boolean(userId),
    business,
  };
}

/**
 * Returns the authenticated user's business workspace, or `null` if unauthenticated
 * or onboarding has not been completed yet.
 */
export async function getCurrentBusiness(): Promise<Business | null> {
  const { business } = await loadWorkspaceContext();
  return business;
}

/**
 * Ensures the request is authenticated and belongs to an onboarded business workspace.
 * Redirects to `/login` if unauthenticated or `/onboarding` if no `businesses` row exists.
 */
export async function requireBusiness(): Promise<Business> {
  const { userId, business } = await loadWorkspaceContext();

  if (!userId) {
    redirect("/login");
  }

  if (!business) {
    redirect("/onboarding");
  }

  return business;
}
