import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, parsePositiveIntParam } from "@/lib/api/validation";
import {
  getHighestRatedMovies,
  getPopularMovies,
  searchMovies,
  type MovieSortOption,
} from "@/lib/ml";

export const runtime = "nodejs";

const VALID_CATEGORIES = new Set(["popular", "highest_rated", "all"]);
const VALID_SORTS = new Set<MovieSortOption>([
  "relevance",
  "popular",
  "weighted",
  "rating",
  "year_desc",
  "year_asc",
  "title",
  "title_desc",
]);

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const category = sp.get("category")?.trim() || "popular";
    if (!VALID_CATEGORIES.has(category)) {
      return jsonError(
        400,
        "INVALID_CATEGORY",
        "Parameter 'category' must be one of: popular, highest_rated, all."
      );
    }

    const pageRes = parsePositiveIntParam(sp.get("page"), 1, 1, 10_000, "page");
    if ("error" in pageRes) return pageRes.error;

    const limitRes = parsePositiveIntParam(sp.get("limit"), 12, 1, 100, "limit");
    if ("error" in limitRes) return limitRes.error;

    const sortRaw = sp.get("sort")?.trim();
    if (sortRaw && !VALID_SORTS.has(sortRaw as MovieSortOption)) {
      return jsonError(
        400,
        "INVALID_SORT",
        "Parameter 'sort' must be one of: popular, weighted, rating, year_desc, year_asc, title."
      );
    }

    const genre = sp.get("genre")?.trim() || undefined;

    if (category === "popular" && !sortRaw) {
      const result = getPopularMovies({
        page: pageRes.value,
        limit: limitRes.value,
        genre,
      });
      return NextResponse.json(result, {
        status: 200,
        headers: {
          "Cache-Control":
            "public, s-maxage=300, stale-while-revalidate=3600",
        },
      });
    }

    if (category === "highest_rated" && !sortRaw) {
      const result = getHighestRatedMovies({
        page: pageRes.value,
        limit: limitRes.value,
        genre,
      });
      return NextResponse.json(result, {
        status: 200,
        headers: {
          "Cache-Control":
            "public, s-maxage=300, stale-while-revalidate=3600",
        },
      });
    }

    const result = searchMovies({
      genre,
      sort: (sortRaw as MovieSortOption | undefined) ?? "popular",
      page: pageRes.value,
      limit: limitRes.value,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load movies.";
    return jsonError(500, "MOVIES_ERROR", message);
  }
}
