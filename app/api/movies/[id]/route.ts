import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, parsePositiveIntParam } from "@/lib/api/validation";
import { getMovieById } from "@/lib/ml";
import { MAX_CANONICAL_MOVIE_ID, resolveMovieRecordAsync } from "@/lib/tmdb";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const idRes = parsePositiveIntParam(id, 0, 1, MAX_CANONICAL_MOVIE_ID, "id");
    if ("error" in idRes) return idRes.error;

    const movie = getMovieById(idRes.value) ?? (await resolveMovieRecordAsync(idRes.value));
    if (!movie) {
      return jsonError(
        404,
        "MOVIE_NOT_FOUND",
        `Movie with id ${idRes.value} was not found.`
      );
    }

    return NextResponse.json(
      { movie },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch movie details.";
    return jsonError(500, "MOVIE_DETAIL_ERROR", message);
  }
}
