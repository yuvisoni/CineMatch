import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import {
  addCloudWatchlistMovie,
  clearCloudWatchlist,
  removeCloudWatchlistMovie,
  sanitizeValidCatalogMovieId,
} from "@/lib/supabase/preferences";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

export async function POST(request: NextRequest) {
  const bodyRes = await readBoundedJsonBody(request, 4096);
  if ("error" in bodyRes) return bodyRes.error;

  const movieId = sanitizeValidCatalogMovieId(bodyRes.data.movieId);
  if (movieId === null) {
    return jsonError(
      400,
      "INVALID_MOVIE_ID",
      "A valid catalog movieId is required."
    );
  }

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

    await addCloudWatchlistMovie(supabase, user.id, movieId);
    return NextResponse.json(
      { ok: true, movieId },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "WATCHLIST_UPDATE_FAILED",
          message: "Unable to save movie to cloud watchlist.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const bodyRes = await readBoundedJsonBody(request, 4096);
  if ("error" in bodyRes) return bodyRes.error;

  const clearAll = bodyRes.data.clearAll === true;
  const movieId = clearAll
    ? null
    : sanitizeValidCatalogMovieId(bodyRes.data.movieId);

  if (!clearAll && movieId === null) {
    return jsonError(
      400,
      "INVALID_MOVIE_ID",
      "A valid catalog movieId or clearAll=true is required."
    );
  }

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

    if (clearAll) {
      await clearCloudWatchlist(supabase, user.id);
    } else if (movieId !== null) {
      await removeCloudWatchlistMovie(supabase, user.id, movieId);
    }

    return NextResponse.json(
      { ok: true, clearAll, movieId },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "WATCHLIST_DELETE_FAILED",
          message: "Unable to update cloud watchlist.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
