import type { MovieSortOption } from "../ml/search";
import type { TmdbDiscoveryFeed } from "../tmdb/types";

export type GenreMatchMode = "any" | "all";

export type DiscoverSourceScope = "hybrid" | "historical";

export interface DiscoverFilterState {
  q: string;
  feed?: TmdbDiscoveryFeed;
  source?: DiscoverSourceScope;
  genres: string[];
  genreMode: GenreMatchMode;
  minYear?: number;
  maxYear?: number;
  minRating?: number;
  minVotes?: number;
  sort: MovieSortOption;
  page: number;
}

export const VALID_DISCOVER_FEEDS: readonly TmdbDiscoveryFeed[] = [
  "trending",
  "now_playing",
  "popular",
  "upcoming",
  "top_rated",
] as const;

const VALID_FEED_SET = new Set<string>(VALID_DISCOVER_FEEDS);

export const VALID_DISCOVER_SORTS: readonly MovieSortOption[] = [
  "relevance",
  "popular",
  "weighted",
  "rating",
  "year_desc",
  "year_asc",
  "title",
  "title_desc",
] as const;

const VALID_SORT_SET = new Set<string>(VALID_DISCOVER_SORTS);

function readSingleParam(
  raw: string | string[] | undefined | null
): string | undefined {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0];
  return undefined;
}

export function parseDiscoverSearchParams(
  rawParams: Record<string, string | string[] | undefined>,
  bounds: { minYear: number; maxYear: number; validGenres?: string[] }
): DiscoverFilterState {
  const qRaw = readSingleParam(rawParams.q) ?? readSingleParam(rawParams.query) ?? "";
  const q = qRaw.trim().slice(0, 200);

  const genreRaw =
    readSingleParam(rawParams.genre) ?? readSingleParam(rawParams.genres) ?? "";
  const allowedGenreSet = bounds.validGenres
    ? new Set(bounds.validGenres)
    : null;
  const genres = Array.from(
    new Set(
      genreRaw
        .split(",")
        .map((g) => g.trim())
        .filter(
          (g) =>
            g.length > 0 &&
            g !== "All" &&
            (!allowedGenreSet || allowedGenreSet.has(g))
        )
    )
  ).slice(0, 20);

  const modeRaw = readSingleParam(rawParams.genreMode)?.trim();
  const genreMode: GenreMatchMode = modeRaw === "all" ? "all" : "any";

  const minYearParsed = Number(readSingleParam(rawParams.minYear));
  let minYear =
    Number.isInteger(minYearParsed) &&
    minYearParsed >= bounds.minYear &&
    minYearParsed <= bounds.maxYear
      ? minYearParsed
      : undefined;

  const maxYearParsed = Number(readSingleParam(rawParams.maxYear));
  let maxYear =
    Number.isInteger(maxYearParsed) &&
    maxYearParsed >= bounds.minYear &&
    maxYearParsed <= bounds.maxYear
      ? maxYearParsed
      : undefined;

  if (minYear !== undefined && maxYear !== undefined && minYear > maxYear) {
    const tmp = minYear;
    minYear = maxYear;
    maxYear = tmp;
  }

  const minRatingParsed = Number(readSingleParam(rawParams.minRating));
  const minRating =
    Number.isFinite(minRatingParsed) &&
    minRatingParsed > 0 &&
    minRatingParsed <= 5
      ? Number(minRatingParsed.toFixed(1))
      : undefined;

  const minVotesParsed = Number(readSingleParam(rawParams.minVotes));
  const minVotes =
    Number.isInteger(minVotesParsed) &&
    minVotesParsed > 0 &&
    minVotesParsed <= 100_000
      ? minVotesParsed
      : undefined;

  const feedRaw = readSingleParam(rawParams.feed)?.trim();
  const feed =
    feedRaw && VALID_FEED_SET.has(feedRaw) && !q
      ? (feedRaw as TmdbDiscoveryFeed)
      : undefined;

  const sourceRaw = readSingleParam(rawParams.source)?.trim();
  const source: DiscoverSourceScope | undefined =
    sourceRaw === "historical" || sourceRaw === "local" ? "historical" : undefined;

  const sortRaw = readSingleParam(rawParams.sort)?.trim();
  const defaultSort: MovieSortOption = q ? "relevance" : "popular";
  const sort: MovieSortOption =
    sortRaw && VALID_SORT_SET.has(sortRaw)
      ? (sortRaw as MovieSortOption)
      : defaultSort;

  const pageParsed = Number(readSingleParam(rawParams.page));
  const page =
    Number.isInteger(pageParsed) && pageParsed >= 1 && pageParsed <= 10_000
      ? pageParsed
      : 1;

  return {
    q,
    feed,
    source,
    genres,
    genreMode,
    minYear,
    maxYear,
    minRating,
    minVotes,
    sort,
    page,
  };
}

export function serializeDiscoverSearchParams(
  state: DiscoverFilterState
): string {
  const sp = new URLSearchParams();
  if (state.q.trim()) sp.set("q", state.q.trim());
  if (state.feed && !state.q.trim()) sp.set("feed", state.feed);
  if (state.source === "historical" && !state.feed) sp.set("source", "historical");
  if (state.genres.length > 0) sp.set("genre", state.genres.join(","));
  if (state.genres.length > 1 && state.genreMode === "all") {
    sp.set("genreMode", "all");
  }
  if (state.minYear !== undefined) sp.set("minYear", String(state.minYear));
  if (state.maxYear !== undefined) sp.set("maxYear", String(state.maxYear));
  if (state.minRating !== undefined && state.minRating > 0) {
    sp.set("minRating", String(state.minRating));
  }
  if (state.minVotes !== undefined && state.minVotes > 0) {
    sp.set("minVotes", String(state.minVotes));
  }
  const defaultSort = state.q.trim() ? "relevance" : "popular";
  if (state.sort && state.sort !== defaultSort) {
    sp.set("sort", state.sort);
  }
  if (state.page > 1) {
    sp.set("page", String(state.page));
  }
  return sp.toString();
}
