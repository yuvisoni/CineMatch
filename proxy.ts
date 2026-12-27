import { createServerClient } from "@supabase/ssr";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

const NO_STORE_PATH_PREFIXES = [
  "/profile",
  "/library",
  "/settings",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/auth",
];

function shouldBypassCache(pathname: string): boolean {
  return NO_STORE_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Keep development TMDB preview isolated from production builds
  if (pathname.startsWith("/preview/") || pathname === "/preview") {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.rewrite(new URL("/__not_found__", request.url));
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  if (shouldBypassCache(pathname)) {
    response.headers.set(
      "Cache-Control",
      "private, no-store, no-cache, must-revalidate"
    );
  }

  const cfg = getSupabaseConfig();
  if (!cfg) {
    if (pathname === "/profile" || pathname.startsWith("/profile/")) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      loginUrl.searchParams.set("error", "auth_unavailable");
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  const hasSupabaseCookies = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));
  const isProtectedProfile =
    pathname === "/profile" || pathname.startsWith("/profile/");

  // Only invoke Supabase Auth validation when session cookies are present or accessing /profile
  if (!hasSupabaseCookies && !isProtectedProfile) {
    return response;
  }

  const supabase = createServerClient(cfg.url, cfg.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({
          request: { headers: request.headers },
        });
        if (shouldBypassCache(pathname)) {
          response.headers.set(
            "Cache-Control",
            "private, no-store, no-cache, must-revalidate"
          );
        }
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (isProtectedProfile && !user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      const redirectResp = NextResponse.redirect(loginUrl);
      redirectResp.headers.set(
        "Cache-Control",
        "private, no-store, no-cache, must-revalidate"
      );
      return redirectResp;
    }
  } catch {
    if (isProtectedProfile) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
