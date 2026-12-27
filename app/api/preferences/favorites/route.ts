import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import {
  addCloudFavoriteMovie,
  removeCloudFavoriteMovie,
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

    await addCloudFavoriteMovie(supabase, user.id, movieId);
    return NextResponse.json(
      { ok: true, movieId },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "FAVORITES_UPDATE_FAILED",
          message: "Unable to save movie to cloud favourites.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest) {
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

    await removeCloudFavoriteMovie(supabase, user.id, movieId);
    return NextResponse.json(
      { ok: true, movieId },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "FAVORITES_DELETE_FAILED",
          message: "Unable to remove movie from cloud favourites.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
