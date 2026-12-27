import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, parsePositiveIntParam } from "@/lib/api/validation";
import { getMovieById, recommendSimilarMovies } from "@/lib/ml";
import { recommendSimilarModernMovies } from "@/lib/ml/modern-content";
import { isTmdbCanonicalId, MAX_CANONICAL_MOVIE_ID } from "@/lib/tmdb";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const idRes = parsePositiveIntParam(id, 0, 1, MAX_CANONICAL_MOVIE_ID, "id");
    if ("error" in idRes) return idRes.error;

    const limitRes = parsePositiveIntParam(
      request.nextUrl.searchParams.get("limit"),
      10,
      1,
      50,
      "limit"
    );
    if ("error" in limitRes) return limitRes.error;

    const movie = getMovieById(idRes.value);
    if (movie) {
      const items = recommendSimilarMovies(idRes.value, limitRes.value);
      return NextResponse.json(
        {
          movieId: idRes.value,
          count: items.length,
          items,
        },
        {
          status: 200,
          headers: {
            "Cache-Control":
              "public, s-maxage=3600, stale-while-revalidate=86400",
          },
        }
      );
    }

    if (isTmdbCanonicalId(idRes.value)) {
      const items = await recommendSimilarModernMovies(
        idRes.value,
        limitRes.value
      );
      return NextResponse.json(
        {
          movieId: idRes.value,
          count: items.length,
          items,
        },
        {
          status: 200,
          headers: {
            "Cache-Control":
              "public, s-maxage=1800, stale-while-revalidate=86400",
          },
        }
      );
    }

    return jsonError(
      404,
      "MOVIE_NOT_FOUND",
      `Movie with id ${idRes.value} was not found.`
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to compute similar movies.";
    return jsonError(500, "SIMILAR_MOVIES_ERROR", message);
  }
}
