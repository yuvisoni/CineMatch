import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  jsonError,
  parseOptionalFloatParam,
  parseOptionalIntParam,
  parsePositiveIntParam,
  readBoundedJsonBody,
} from "@/lib/api/validation";
import type { MovieSortOption } from "@/lib/ml";
import { executeHybridCatalogSearch } from "@/lib/tmdb";
import type { TmdbDiscoveryFeed } from "@/lib/tmdb/types";

export const runtime = "nodejs";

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

const VALID_FEEDS = new Set<TmdbDiscoveryFeed>([
  "trending",
  "now_playing",
  "popular",
  "upcoming",
  "top_rated",
]);

function parseGenresParam(raw: string | null): string[] | undefined {
  if (!raw) return undefined;
  const list = raw
    .split(",")
    .map((g) => g.trim())
    .filter((g) => g && g !== "All");
  return list.length > 0 ? list.slice(0, 20) : undefined;
}

function parseBoundedIdArray(
  raw: unknown,
  fieldName: string
): { ids: Set<number> | undefined } | { error: NextResponse } {
  if (raw === undefined || raw === null) {
    return { ids: undefined };
  }
  if (!Array.isArray(raw)) {
    return {
      error: jsonError(
        400,
        "INVALID_ID_ARRAY",
        `Field '${fieldName}' must be an array of movie IDs.`
      ),
    };
  }
  if (raw.length > 5000) {
    return {
      error: jsonError(
        400,
        "TOO_MANY_IDS",
        `Field '${fieldName}' cannot exceed 5,000 IDs.`
      ),
    };
  }
  const ids = new Set<number>();
  for (const val of raw) {
    const id = Number(val);
    if (!Number.isInteger(id) || id <= 0) {
      return {
        error: jsonError(
          400,
          "INVALID_MOVIE_ID",
          `Every entry in '${fieldName}' must be a positive integer.`
        ),
      };
    }
    ids.add(id);
  }
  return { ids };
}

function normalizeSourceParam(
  raw: unknown
): "hybrid" | "local" | "historical" {
  if (raw === "local") return "local";
  if (raw === "historical") return "historical";
  return "hybrid";
}

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const query = sp.get("q") ?? sp.get("query") ?? "";
    if (query.length > 200) {
      return jsonError(
        400,
        "QUERY_TOO_LONG",
        "Search query cannot exceed 200 characters."
      );
    }

    const pageRes = parsePositiveIntParam(sp.get("page"), 1, 1, 10_000, "page");
    if ("error" in pageRes) return pageRes.error;

    const limitRes = parsePositiveIntParam(sp.get("limit"), 24, 1, 100, "limit");
    if ("error" in limitRes) return limitRes.error;

    const minYearRes = parseOptionalIntParam(
      sp.get("minYear"),
      1880,
      2035,
      "minYear"
    );
    if ("error" in minYearRes) return minYearRes.error;

    const maxYearRes = parseOptionalIntParam(
      sp.get("maxYear"),
      1880,
      2035,
      "maxYear"
    );
    if ("error" in maxYearRes) return maxYearRes.error;

    if (
      minYearRes.value !== undefined &&
      maxYearRes.value !== undefined &&
      minYearRes.value > maxYearRes.value
    ) {
      return jsonError(
        400,
        "INVALID_YEAR_RANGE",
        "'minYear' cannot be greater than 'maxYear'."
      );
    }

    const minRatingRes = parseOptionalFloatParam(
      sp.get("minRating"),
      0,
      5,
      "minRating"
    );
    if ("error" in minRatingRes) return minRatingRes.error;

    const minVotesRes = parseOptionalIntParam(
      sp.get("minVotes"),
      0,
      100_000,
      "minVotes"
    );
    if ("error" in minVotesRes) return minVotesRes.error;

    const sortRaw = sp.get("sort")?.trim();
    if (sortRaw && !VALID_SORTS.has(sortRaw as MovieSortOption)) {
      return jsonError(
        400,
        "INVALID_SORT",
        "Parameter 'sort' must be one of: relevance, popular, weighted, rating, year_desc, year_asc, title, title_desc."
      );
    }

    const genreModeRaw = sp.get("genreMode")?.trim();
    if (genreModeRaw && genreModeRaw !== "any" && genreModeRaw !== "all") {
      return jsonError(
        400,
        "INVALID_GENRE_MODE",
        "Parameter 'genreMode' must be 'any' or 'all'."
      );
    }

    const feedRaw = sp.get("feed")?.trim();
    const feed =
      feedRaw && VALID_FEEDS.has(feedRaw as TmdbDiscoveryFeed)
        ? (feedRaw as TmdbDiscoveryFeed)
        : undefined;

    const genres = parseGenresParam(sp.get("genre") ?? sp.get("genres"));
    const payload = await executeHybridCatalogSearch({
      query,
      genres,
      genreMode: (genreModeRaw as "any" | "all" | undefined) ?? "any",
      minYear: minYearRes.value,
      maxYear: maxYearRes.value,
      minRating: minRatingRes.value,
      minVotes: minVotesRes.value,
      sort: sortRaw as MovieSortOption | undefined,
      page: pageRes.value,
      limit: limitRes.value,
      surprise: sp.get("surprise") === "true",
      feed,
      source: normalizeSourceParam(sp.get("source")?.trim()),
    });

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control":
          sp.get("surprise") === "true"
            ? "no-store"
            : "public, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to search movies.";
    return jsonError(500, "SEARCH_ERROR", message);
  }
}

export async function POST(request: NextRequest) {
  try {
    const bodyRes = await readBoundedJsonBody(request, 65_536);
    if ("error" in bodyRes) return bodyRes.error;
    const body = bodyRes.data;

    const query = typeof body.query === "string" ? body.query : "";
    if (query.length > 200) {
      return jsonError(
        400,
        "QUERY_TOO_LONG",
        "Search query cannot exceed 200 characters."
      );
    }

    const page = Number(body.page ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > 10_000) {
      return jsonError(400, "INVALID_PAGE", "Field 'page' must be 1..10000.");
    }

    const limit = Number(body.limit ?? 24);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return jsonError(400, "INVALID_LIMIT", "Field 'limit' must be 1..100.");
    }

    const minYear =
      body.minYear !== undefined && body.minYear !== null
        ? Number(body.minYear)
        : undefined;
    const maxYear =
      body.maxYear !== undefined && body.maxYear !== null
        ? Number(body.maxYear)
        : undefined;

    if (
      minYear !== undefined &&
      (!Number.isInteger(minYear) || minYear < 1880 || minYear > 2035)
    ) {
      return jsonError(400, "INVALID_YEAR", "Field 'minYear' is out of range.");
    }
    if (
      maxYear !== undefined &&
      (!Number.isInteger(maxYear) || maxYear < 1880 || maxYear > 2035)
    ) {
      return jsonError(400, "INVALID_YEAR", "Field 'maxYear' is out of range.");
    }
    if (minYear !== undefined && maxYear !== undefined && minYear > maxYear) {
      return jsonError(
        400,
        "INVALID_YEAR_RANGE",
        "'minYear' cannot be greater than 'maxYear'."
      );
    }

    const minRating =
      body.minRating !== undefined && body.minRating !== null
        ? Number(body.minRating)
        : undefined;
    if (
      minRating !== undefined &&
      (!Number.isFinite(minRating) || minRating < 0 || minRating > 5)
    ) {
      return jsonError(
        400,
        "INVALID_MIN_RATING",
        "Field 'minRating' must be between 0 and 5."
      );
    }

    const minVotes =
      body.minVotes !== undefined && body.minVotes !== null
        ? Number(body.minVotes)
        : undefined;
    if (
      minVotes !== undefined &&
      (!Number.isInteger(minVotes) || minVotes < 0 || minVotes > 100_000)
    ) {
      return jsonError(
        400,
        "INVALID_MIN_VOTES",
        "Field 'minVotes' must be an integer between 0 and 100000."
      );
    }

    const genres = Array.isArray(body.genres)
      ? body.genres
          .filter((g): g is string => typeof g === "string")
          .map((g) => g.trim())
          .filter((g) => g && g !== "All")
          .slice(0, 20)
      : undefined;

    const genreMode: "any" | "all" =
      body.genreMode === "all" ? "all" : "any";

    const sortRaw = typeof body.sort === "string" ? body.sort.trim() : undefined;
    if (sortRaw && !VALID_SORTS.has(sortRaw as MovieSortOption)) {
      return jsonError(400, "INVALID_SORT", "Invalid 'sort' option.");
    }

    const excludeRes = parseBoundedIdArray(body.excludeIds, "excludeIds");
    if ("error" in excludeRes) return excludeRes.error;

    const includeRes = parseBoundedIdArray(body.includeIds, "includeIds");
    if ("error" in includeRes) return includeRes.error;

    const feedRaw = typeof body.feed === "string" ? body.feed.trim() : undefined;
    const feed =
      feedRaw && VALID_FEEDS.has(feedRaw as TmdbDiscoveryFeed)
        ? (feedRaw as TmdbDiscoveryFeed)
        : undefined;

    const payload = await executeHybridCatalogSearch({
      query,
      genres,
      genreMode,
      minYear,
      maxYear,
      minRating,
      minVotes,
      sort: sortRaw as MovieSortOption | undefined,
      page,
      limit,
      excludeIds: excludeRes.ids,
      includeIds: includeRes.ids,
      surprise: body.surprise === true,
      feed,
      source: normalizeSourceParam(body.source),
    });

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to search movies.";
    return jsonError(500, "SEARCH_ERROR", message);
  }
}
