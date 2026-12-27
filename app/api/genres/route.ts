import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/validation";
import { getAllGenres } from "@/lib/ml";

export const runtime = "nodejs";

export async function GET() {
  try {
    const genres = getAllGenres();
    return NextResponse.json(
      { genres, count: genres.length },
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
      error instanceof Error ? error.message : "Failed to load genres.";
    return jsonError(500, "GENRES_ERROR", message);
  }
}
