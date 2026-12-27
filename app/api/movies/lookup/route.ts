import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import { resolveMoviesBatchAsync } from "@/lib/tmdb";
import type { MovieRecord } from "@/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const bodyRes = await readBoundedJsonBody(request, 32_768);
    if ("error" in bodyRes) return bodyRes.error;

    const rawIds = bodyRes.data.movieIds;
    if (!Array.isArray(rawIds)) {
      return jsonError(
        400,
        "INVALID_MOVIE_IDS",
        "Field 'movieIds' must be an array of positive integers."
      );
    }

    if (rawIds.length > 200) {
      return jsonError(
        400,
        "TOO_MANY_IDS",
        "At most 200 movie IDs may be resolved per lookup."
      );
    }

    const orderedIds: number[] = [];
    const seen = new Set<number>();

    for (const rawId of rawIds) {
      const id = Number(rawId);
      if (!Number.isInteger(id) || id <= 0) {
        return jsonError(
          400,
          "INVALID_MOVIE_ID",
          "Every entry in 'movieIds' must be a positive integer."
        );
      }
      if (seen.has(id)) continue;
      seen.add(id);
      orderedIds.push(id);
    }

    const items: MovieRecord[] = await resolveMoviesBatchAsync(orderedIds, {
      concurrency: 5,
    });

    return NextResponse.json(
      { count: items.length, items },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to lookup movies.";
    return jsonError(500, "LOOKUP_ERROR", message);
  }
}
