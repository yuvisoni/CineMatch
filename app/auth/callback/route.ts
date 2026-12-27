import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { ensureUserProfile } from "@/lib/auth/profile";
import { getOriginFromRequest, sanitizeRedirectPath } from "@/lib/auth/redirects";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function buildRedirectResponse(targetUrl: string): NextResponse {
  const res = NextResponse.redirect(targetUrl);
  res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
  return res;
}

export async function GET(request: NextRequest) {
  const origin = getOriginFromRequest(request);
  const sp = request.nextUrl.searchParams;
  const safeNext = sanitizeRedirectPath(sp.get("next"), "/");

  const oauthError = sp.get("error")?.trim();
  if (oauthError) {
    const errorCode =
      oauthError === "access_denied" ? "oauth_cancelled" : "callback_invalid";
    const errUrl = new URL("/login", origin);
    errUrl.searchParams.set("error", errorCode);
    if (safeNext !== "/") errUrl.searchParams.set("next", safeNext);
    return buildRedirectResponse(errUrl.toString());
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return buildRedirectResponse(`${origin}/login?error=auth_unavailable`);
  }

  const code = sp.get("code")?.trim();
  const tokenHash = sp.get("token_hash")?.trim();
  const otpTypeRaw = sp.get("type")?.trim() as EmailOtpType | undefined;

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const errUrl = new URL("/login", origin);
        errUrl.searchParams.set("error", "callback_invalid");
        if (safeNext !== "/") errUrl.searchParams.set("next", safeNext);
        return buildRedirectResponse(errUrl.toString());
      }
    } else if (
      tokenHash &&
      otpTypeRaw &&
      ALLOWED_OTP_TYPES.has(otpTypeRaw)
    ) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpTypeRaw,
      });
      if (error) {
        const errUrl = new URL("/login", origin);
        errUrl.searchParams.set("error", "callback_invalid");
        if (safeNext !== "/") errUrl.searchParams.set("next", safeNext);
        return buildRedirectResponse(errUrl.toString());
      }

      if (otpTypeRaw === "recovery") {
        return buildRedirectResponse(`${origin}/reset-password`);
      }
    } else {
      return buildRedirectResponse(`${origin}/login?error=callback_invalid`);
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await ensureUserProfile(supabase, user);
    }

    return buildRedirectResponse(`${origin}${safeNext}`);
  } catch {
    return buildRedirectResponse(`${origin}/login?error=callback_invalid`);
  }
}
