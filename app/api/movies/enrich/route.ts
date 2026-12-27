import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import { enrichMoviesBatch, MAX_CANONICAL_MOVIE_ID } from "@/lib/tmdb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BATCH_IDS = 50;

export async function POST(request: NextRequest) {
  try {
    const bodyRes = await readBoundedJsonBody(request, 16_384);
    if ("error" in bodyRes) return bodyRes.error;

    const rawIds = bodyRes.data.movieIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return jsonError(
        400,
        "INVALID_MOVIE_IDS",
        "Field 'movieIds' must be a non-empty array of movie IDs."
      );
    }

    if (rawIds.length > MAX_BATCH_IDS) {
      return jsonError(
        400,
        "TOO_MANY_MOVIE_IDS",
        `Field 'movieIds' cannot contain more than ${MAX_BATCH_IDS} items.`
      );
    }

    const movieIds: number[] = [];
    for (const raw of rawIds) {
      const id = Number(raw);
      if (!Number.isInteger(id) || id <= 0 || id > MAX_CANONICAL_MOVIE_ID) {
        return jsonError(
          400,
          "INVALID_MOVIE_ID",
          "Every entry in 'movieIds' must be a positive integer."
        );
      }
      movieIds.push(id);
    }

    const items = await enrichMoviesBatch(movieIds, { concurrency: 5 });

    return NextResponse.json(
      {
        count: items.length,
        items,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to enrich movie metadata.";
    return jsonError(500, "ENRICH_ERROR", message);
  }
}
