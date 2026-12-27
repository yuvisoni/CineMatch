import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, parsePositiveIntParam } from "@/lib/api/validation";
import { getMovieTmdbImagesByMovieId, MAX_CANONICAL_MOVIE_ID } from "@/lib/tmdb";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const idRes = parsePositiveIntParam(id, 0, 1, MAX_CANONICAL_MOVIE_ID, "id");
    if ("error" in idRes) return idRes.error;

    const result = await getMovieTmdbImagesByMovieId(idRes.value);
    if (!result.exists) {
      return jsonError(
        404,
        "MOVIE_NOT_FOUND",
        `Movie with id ${idRes.value} was not found.`
      );
    }

    const cacheControl =
      result.tmdbStatus === "unavailable"
        ? "no-store"
        : result.tmdbStatus === "not_found"
          ? "public, s-maxage=300"
          : "public, s-maxage=604800, stale-while-revalidate=604800";

    return NextResponse.json(
      {
        movieId: result.movieId,
        tmdbId: result.tmdbId,
        tmdbStatus: result.tmdbStatus,
        backdrops: result.backdrops,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": cacheControl,
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load movie media gallery.";
    return jsonError(500, "MOVIE_MEDIA_ERROR", message);
  }
}
