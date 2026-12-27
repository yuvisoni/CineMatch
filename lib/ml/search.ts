import type { MovieRecord, PaginatedMoviesResult } from "@/types";
import { loadMlState } from "./artifact-loader";
import { toMovieRecord } from "./catalog";
import { normalizeSearchString } from "./text-normalize";
import type { CatalogMovieRow } from "./types";

export type MovieSortOption =
  | "relevance"
  | "popular"
  | "weighted"
  | "rating"
  | "year_desc"
  | "year_asc"
  | "title"
  | "title_desc";

export interface SearchMoviesOptions {
  query?: string;
  genre?: string;
  genres?: string[];
  genreMode?: "any" | "all";
  minYear?: number;
  maxYear?: number;
  minRating?: number;
  minVotes?: number;
  sort?: MovieSortOption;
  page?: number;
  limit?: number;
  excludeIds?: Set<number>;
  includeIds?: Set<number>;
}

function boundedLevenshtein(a: string, b: string, maxDist = 2): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  let prev = Array.from({ length: lenB + 1 }, (_, i) => i);
  for (let i = 1; i <= lenA; i += 1) {
    const curr = [i];
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        (prev[j] ?? 99) + 1,
        (curr[j - 1] ?? 99) + 1,
        (prev[j - 1] ?? 99) + cost
      );
      curr.push(val);
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    prev = curr;
  }
  return prev[lenB] ?? maxDist + 1;
}

function extractYearQualifiedQuery(raw: string): {
  titleQuery: string;
  year: number | null;
} {
  const match = raw.match(/^(.*?)\s*\(?((?:19|20)\d{2})\)?$/);
  if (!match) return { titleQuery: raw, year: null };
  const stripped = (match[1] ?? "").trim();
  const yr = Number(match[2]);
  if (!stripped || !Number.isInteger(yr)) {
    return { titleQuery: raw, year: null };
  }
  return { titleQuery: stripped, year: yr };
}

function compareMovies(
  a: CatalogMovieRow,
  b: CatalogMovieRow,
  sort: MovieSortOption,
  relevanceScore?: Map<number, number>
): number {
  switch (sort) {
    case "relevance": {
      if (relevanceScore) {
        const ra = relevanceScore.get(a.movieId) ?? 0;
        const rb = relevanceScore.get(b.movieId) ?? 0;
        if (rb !== ra) return rb - ra;
      }
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      if (b.weightedRating !== a.weightedRating)
        return b.weightedRating - a.weightedRating;
      return a.movieId - b.movieId;
    }
    case "weighted":
      if (b.weightedRating !== a.weightedRating)
        return b.weightedRating - a.weightedRating;
      return b.voteCount - a.voteCount;
    case "rating":
      if (b.voteAverage !== a.voteAverage) return b.voteAverage - a.voteAverage;
      return b.voteCount - a.voteCount;
    case "year_desc": {
      const ay = a.year ?? -1;
      const by = b.year ?? -1;
      if (by !== ay) return by - ay;
      return b.voteCount - a.voteCount;
    }
    case "year_asc": {
      const ay = a.year ?? 99999;
      const by = b.year ?? 99999;
      if (ay !== by) return ay - by;
      return b.voteCount - a.voteCount;
    }
    case "title":
      return a.cleanTitle.localeCompare(b.cleanTitle);
    case "title_desc":
      return b.cleanTitle.localeCompare(a.cleanTitle);
    case "popular":
    default:
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      if (b.voteAverage !== a.voteAverage) return b.voteAverage - a.voteAverage;
      return a.movieId - b.movieId;
  }
}

function collectFilteredMatches(options: SearchMoviesOptions): {
  matches: CatalogMovieRow[];
  relevanceScores: Map<number, number>;
} {
  const state = loadMlState();
  const rawQ = options.query?.trim().toLowerCase() ?? "";
  const normQ = rawQ ? normalizeSearchString(rawQ) : "";

  const genreList =
    options.genres && options.genres.length > 0
      ? options.genres.map((g) => g.trim()).filter((g) => g && g !== "All")
      : options.genre && options.genre.trim() && options.genre.trim() !== "All"
        ? [options.genre.trim()]
        : [];
  const genreMode = options.genreMode ?? "any";

  const minYear = options.minYear;
  const maxYear = options.maxYear;
  const minRating = options.minRating ?? 0;
  const minVotes = options.minVotes ?? 0;
  const excludeIds = options.excludeIds;
  const includeIds = options.includeIds;

  const baseCandidates: CatalogMovieRow[] = [];
  for (const movie of state.catalog.movies) {
    if (includeIds && !includeIds.has(movie.movieId)) continue;
    if (excludeIds && excludeIds.has(movie.movieId)) continue;

    if (genreList.length > 0) {
      const genreOk =
        genreMode === "all"
          ? genreList.every((g) => movie.genres.includes(g))
          : genreList.some((g) => movie.genres.includes(g));
      if (!genreOk) continue;
    }

    if (minYear !== undefined || maxYear !== undefined) {
      // Preserve MovieService behavior when simple single-query filtering,
      // while also supporting year bounds strictly when both/either are specified via UI
      if (movie.year !== null) {
        if (minYear !== undefined && movie.year < minYear) continue;
        if (maxYear !== undefined && movie.year > maxYear) continue;
      } else if (genreList.length > 0 || rawQ || minRating > 0) {
        // retain unknown year in legacy compatibility unless strict
      }
    }

    if (minRating > 0 && movie.voteAverage < minRating) continue;
    if (minVotes > 0 && movie.voteCount < minVotes) continue;

    baseCandidates.push(movie);
  }

  const relevanceScores = new Map<number, number>();
  if (!rawQ) {
    return { matches: baseCandidates, relevanceScores };
  }

  // Primary exact + substring + normalized matching (preserves Python parity)
  const matches: CatalogMovieRow[] = [];
  for (const movie of baseCandidates) {
    const cleanLower = movie.cleanTitle.toLowerCase();
    const matchesRaw =
      cleanLower.includes(rawQ) || movie.title.toLowerCase().includes(rawQ);
    const matchesNorm = normQ ? movie.searchTitle.includes(normQ) : false;
    if (!matchesRaw && !matchesNorm) continue;

    let score = 1;
    if (cleanLower === rawQ || movie.searchTitle === normQ) score = 100;
    else if (
      cleanLower.startsWith(rawQ) ||
      (normQ && movie.searchTitle.startsWith(normQ))
    ) {
      score = 60;
    } else if (matchesRaw) {
      score = 30;
    } else {
      score = 15;
    }
    relevanceScores.set(movie.movieId, score);
    matches.push(movie);
  }

  if (matches.length > 0) {
    return { matches, relevanceScores };
  }

  // Secondary fallback 1: Year-qualified search (e.g. "Inception 2010" or "Matrix (1999)")
  const { titleQuery, year: extractedYear } = extractYearQualifiedQuery(rawQ);
  if (extractedYear !== null) {
    const normTitleQ = normalizeSearchString(titleQuery);
    for (const movie of baseCandidates) {
      if (movie.year !== extractedYear) continue;
      const cleanLower = movie.cleanTitle.toLowerCase();
      if (
        cleanLower.includes(titleQuery) ||
        (normTitleQ && movie.searchTitle.includes(normTitleQ))
      ) {
        relevanceScores.set(
          movie.movieId,
          cleanLower === titleQuery || movie.searchTitle === normTitleQ ? 95 : 50
        );
        matches.push(movie);
      }
    }
    if (matches.length > 0) {
      return { matches, relevanceScores };
    }
  }

  // Secondary fallback 2: Spelling-tolerant fuzzy token matching when substring finds zero results
  const queryTokens = (normQ || rawQ)
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  if (queryTokens.length > 0) {
    for (const movie of baseCandidates) {
      const titleTokens = movie.searchTitle
        .split(" ")
        .filter((t) => t.length >= 3);
      if (titleTokens.length === 0) continue;

      let matchedTokenCount = 0;
      let totalDist = 0;
      for (const qt of queryTokens) {
        const maxDist = qt.length >= 6 ? 2 : 1;
        let best = maxDist + 1;
        for (const tt of titleTokens) {
          if (tt.includes(qt)) {
            best = 0;
            break;
          }
          const d = boundedLevenshtein(qt, tt, maxDist);
          if (d < best) best = d;
        }
        if (best <= maxDist) {
          matchedTokenCount += 1;
          totalDist += best;
        }
      }

      if (matchedTokenCount === queryTokens.length) {
        relevanceScores.set(movie.movieId, Math.max(5, 20 - totalDist * 4));
        matches.push(movie);
      }
    }
  }

  return { matches, relevanceScores };
}

export function searchMovies(
  options: SearchMoviesOptions = {}
): PaginatedMoviesResult {
  const limit = Math.min(Math.max(1, options.limit ?? 24), 100);
  const page = Math.max(1, options.page ?? 1);
  const sort: MovieSortOption =
    options.sort ?? (options.query?.trim() ? "relevance" : "popular");

  const { matches, relevanceScores } = collectFilteredMatches(options);
  matches.sort((a, b) => compareMovies(a, b, sort, relevanceScores));

  const total = matches.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: matches.slice(start, start + limit).map(toMovieRecord),
    page: safePage,
    limit,
    total,
    totalPages,
  };
}

export function pickRandomMatchingMovie(
  options: SearchMoviesOptions = {}
): { movie: MovieRecord | null; totalMatching: number } {
  const { matches } = collectFilteredMatches(options);
  if (matches.length === 0) {
    return { movie: null, totalMatching: 0 };
  }
  const randomIdx = Math.floor(Math.random() * matches.length);
  const chosen = matches[randomIdx];
  return {
    movie: chosen ? toMovieRecord(chosen) : null,
    totalMatching: matches.length,
  };
}
