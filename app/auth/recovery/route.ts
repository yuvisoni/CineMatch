import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getOriginFromRequest } from "@/lib/auth/redirects";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildNoStoreRedirect(targetUrl: string): NextResponse {
  const res = NextResponse.redirect(targetUrl);
  res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
  return res;
}

export async function GET(request: NextRequest) {
  const origin = getOriginFromRequest(request);
  const sp = request.nextUrl.searchParams;

  const errorParam = sp.get("error")?.trim();
  if (errorParam) {
    return buildNoStoreRedirect(`${origin}/forgot-password?error=recovery_expired`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return buildNoStoreRedirect(`${origin}/forgot-password?error=auth_unavailable`);
  }

  const code = sp.get("code")?.trim();
  const tokenHash = sp.get("token_hash")?.trim();
  const type = sp.get("type")?.trim();

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return buildNoStoreRedirect(`${origin}/forgot-password?error=recovery_expired`);
      }
      return buildNoStoreRedirect(`${origin}/reset-password`);
    }

    if (tokenHash && (!type || type === "recovery")) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "recovery",
      });
      if (error) {
        return buildNoStoreRedirect(`${origin}/forgot-password?error=recovery_expired`);
      }
      return buildNoStoreRedirect(`${origin}/reset-password`);
    }

    // Check whether an active recovery session already arrived via client cookie
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      return buildNoStoreRedirect(`${origin}/reset-password`);
    }

    return buildNoStoreRedirect(`${origin}/forgot-password?error=recovery_expired`);
  } catch {
    return buildNoStoreRedirect(`${origin}/forgot-password?error=recovery_expired`);
  }
}
