import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import {
  mergeGuestPreferencesToCloud,
  sanitizeRatingValue,
  sanitizeValidCatalogMovieId,
} from "@/lib/supabase/preferences";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

function parseIdArray(raw: unknown): number[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 2000) return null;
  const ids: number[] = [];
  for (const val of raw) {
    const clean = sanitizeValidCatalogMovieId(val);
    if (clean !== null) ids.push(clean);
  }
  return ids;
}

export async function POST(request: NextRequest) {
  const bodyRes = await readBoundedJsonBody(request, 131_072);
  if ("error" in bodyRes) return bodyRes.error;

  const watchlistIds = parseIdArray(bodyRes.data.watchlistIds);
  const favoriteIds = parseIdArray(bodyRes.data.favoriteIds);
  if (!watchlistIds || !favoriteIds) {
    return jsonError(
      400,
      "INVALID_MIGRATION_PAYLOAD",
      "Watchlist and favourite lists must be bounded arrays."
    );
  }

  const rawRatings = bodyRes.data.ratings;
  const cleanRatings: Record<number, number> = {};
  if (rawRatings !== undefined && rawRatings !== null) {
    if (typeof rawRatings !== "object" || Array.isArray(rawRatings)) {
      return jsonError(
        400,
        "INVALID_RATINGS",
        "Field 'ratings' must be a movieId -> rating object."
      );
    }
    const entries = Object.entries(rawRatings as Record<string, unknown>);
    if (entries.length > 2000) {
      return jsonError(400, "TOO_MANY_RATINGS", "Too many ratings to migrate.");
    }
    for (const [k, v] of entries) {
      const mid = sanitizeValidCatalogMovieId(Number(k));
      const val = sanitizeRatingValue(v);
      if (mid !== null && val !== null) {
        cleanRatings[mid] = val;
      }
    }
  }

  const overwriteExistingRatings =
    bodyRes.data.overwriteExistingRatings === true;

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return jsonError(503, "AUTH_UNAVAILABLE", "Service unavailable.");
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

    const result = await mergeGuestPreferencesToCloud(supabase, user.id, {
      watchlistIds,
      favoriteIds,
      ratings: cleanRatings,
      overwriteExistingRatings,
    });

    const status = result.partialFailures.length > 0 ? 207 : 200;
    return NextResponse.json(result, {
      status,
      headers: NO_STORE_HEADERS,
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "MIGRATION_FAILED",
          message: "Unable to migrate guest preferences right now.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
