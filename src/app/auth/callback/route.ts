import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { sanitizeRedirectPath } from "@/lib/schemas/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Handles Supabase Auth email confirmation, OAuth, and password recovery redirects
 * by exchanging the code or verifying the OTP token before redirecting internally.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextPath = sanitizeRedirectPath(searchParams.get("next"), "/dashboard");
  const candidateUrl = new URL(nextPath, origin);
  const redirectUrl =
    candidateUrl.origin === origin ? candidateUrl : new URL("/dashboard", origin);

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(redirectUrl);
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      return NextResponse.redirect(redirectUrl);
    }
  }

  const errorUrl = new URL("/login", origin);
  errorUrl.searchParams.set("error", "auth_callback_error");
  return NextResponse.redirect(errorUrl);
}
