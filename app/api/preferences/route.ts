import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/validation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCloudLibrary } from "@/lib/supabase/preferences";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

export async function GET() {
  if (!isSupabaseConfigured()) {
    return jsonError(
      503,
      "AUTH_UNAVAILABLE",
      "Authentication service is unavailable."
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return jsonError(
        503,
        "AUTH_UNAVAILABLE",
        "Authentication service is unavailable."
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication is required." } },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const library = await getCloudLibrary(supabase, user.id);
    return NextResponse.json(library, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "PREFERENCES_FETCH_FAILED",
          message: "Unable to synchronize cloud library right now.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
