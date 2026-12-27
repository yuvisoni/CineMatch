import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { sanitizeRedirectPath } from "../auth/redirects";
import { isSupabaseConfigured } from "./config";
import { createSupabaseServerClient } from "./server";

export interface AuthenticatedSessionResult {
  configured: boolean;
  user: User | null;
  error: string | null;
}

/**
 * Verifies the active session via Supabase Auth server validation (getUser).
 * Never trusts client-decoded or unverified session claims for authorization.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedSessionResult> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      user: null,
      error: "Supabase authentication is not configured.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return {
        configured: false,
        user: null,
        error: "Supabase client could not be initialized.",
      };
    }

    const { data, error } = await supabase.auth.getUser();
    if (error) {
      return {
        configured: true,
        user: null,
        error: error.message,
      };
    }

    return {
      configured: true,
      user: data.user ?? null,
      error: null,
    };
  } catch {
    return {
      configured: true,
      user: null,
      error: "Unable to verify session.",
    };
  }
}

export async function requireAuthenticatedUser(
  returnPath = "/profile"
): Promise<User> {
  const { user } = await getAuthenticatedUser();
  if (!user) {
    const safeNext = sanitizeRedirectPath(returnPath, "/profile");
    redirect(`/login?next=${encodeURIComponent(safeNext)}`);
  }
  return user;
}
