import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { BusinessRow } from "@/types/database";

export type OwnedBillingBusiness = Pick<
  BusinessRow,
  "id" | "business_name" | "owner_name" | "email" | "phone"
>;

export type BillingWorkspaceContext =
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      user: User;
      business: OwnedBillingBusiness;
    }
  | {
      ok: false;
      response: NextResponse<{ error: string }>;
    };

/**
 * Authenticates the current Supabase user and loads their owned business workspace for billing routes.
 */
export async function requireOwnedBillingBusiness(): Promise<BillingWorkspaceContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, business_name, owner_name, email, phone")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (businessError) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unable to load business workspace" },
        { status: 500 }
      ),
    };
  }

  if (!business) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Business workspace not found" },
        { status: 404 }
      ),
    };
  }

  return { ok: true, supabase, user, business };
}

/**
 * Parses and validates a JSON request body against a Zod schema, returning a 400 response on failure.
 */
export async function parseBillingJsonBody<TSchema extends z.ZodTypeAny>(
  request: Request,
  schema: TSchema,
  invalidInputMessage: string
): Promise<
  | { ok: true; data: z.infer<TSchema> }
  | { ok: false; response: NextResponse<{ error: string }> }
> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: invalidInputMessage },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Extracts a safe error message for server logs without serializing SDK headers or secrets.
 */
export function getSafeErrorMessage(
  error: unknown,
  fallback: string
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "error" in error &&
    typeof (error as { error?: { description?: unknown } }).error?.description ===
      "string"
  ) {
    return (error as { error: { description: string } }).error.description;
  }

  return fallback;
}
