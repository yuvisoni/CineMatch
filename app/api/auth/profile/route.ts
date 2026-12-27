import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import {
  buildProfileFallbackFromUser,
  ensureUserProfile,
  extractAuthProvider,
  type ProfileRecord,
} from "@/lib/auth/profile";
import { validateDisplayName } from "@/lib/auth/validation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        authenticated: false,
        user: null,
        profile: null,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { configured: false, authenticated: false, user: null, profile: null },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { configured: true, authenticated: false, user: null, profile: null },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const profile =
      (await ensureUserProfile(supabase, user)) ??
      buildProfileFallbackFromUser(user);

    return NextResponse.json(
      {
        configured: true,
        authenticated: true,
        user: {
          id: user.id,
          email: user.email ?? null,
          provider: extractAuthProvider(user),
          createdAt: user.created_at ?? null,
        },
        profile,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { configured: true, authenticated: false, user: null, profile: null },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return jsonError(
      503,
      "AUTH_UNAVAILABLE",
      "Supabase authentication is not configured."
    );
  }

  const bodyRes = await readBoundedJsonBody(request, 8192);
  if ("error" in bodyRes) return bodyRes.error;

  const rawName = bodyRes.data.displayName;
  if (typeof rawName !== "string") {
    return jsonError(
      400,
      "INVALID_DISPLAY_NAME",
      "Field 'displayName' must be a non-empty string."
    );
  }

  const nameError = validateDisplayName(rawName);
  if (nameError) {
    return jsonError(400, "INVALID_DISPLAY_NAME", nameError);
  }
  const cleanName = rawName.trim();

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return jsonError(
        503,
        "AUTH_UNAVAILABLE",
        "Authentication service unavailable."
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
    }

    await ensureUserProfile(supabase, user);

    const { data: updated, error } = await supabase
      .from("profiles")
      .update({
        display_name: cleanName,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("id, display_name, avatar_url, created_at, updated_at")
      .single<ProfileRecord>();

    if (error || !updated) {
      return jsonError(
        500,
        "PROFILE_UPDATE_FAILED",
        "Unable to save your display name right now."
      );
    }

    return NextResponse.json(
      { profile: updated },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return jsonError(
      500,
      "PROFILE_UPDATE_FAILED",
      "Unable to save your display name right now."
    );
  }
}
