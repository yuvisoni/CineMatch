import type {
  MovieRecord,
  PaginatedMoviesResult,
  TmdbCardEnrichment,
} from "@/types";
import { getMovieById, getMovieByTmdbId } from "../ml";
import {
  pickRandomMatchingMovie,
  searchMovies,
  type MovieSortOption,
} from "../ml/search";
import { normalizeSearchString } from "../ml/text-normalize";
import { getOrDedupeCached, setCachedValue, TMDB_CACHE_TTL } from "./cache";
import { tmdbFetchJson } from "./client";
import {
  mapCineMatchGenresToTmdbIds,
  mapTmdbGenreIdsToNames,
} from "./genres";
import { decodeTmdbMovieId, encodeTmdbMovieId } from "./identity";
import {
  buildBackdropUrl,
  buildPosterUrl,
  sanitizeTmdbImagePath,
} from "./images";
import { getMovieTmdbDetailsByMovieId } from "./movies";
import type {
  TmdbApiMovieListItem,
  TmdbApiMovieListResponse,
  TmdbDiscoveryFeed,
  TmdbRequestOptions,
} from "./types";

const LIST_CACHE_TTL_MS = 15 * 60 * 1000;

export interface HybridTmdbHit {
  movie: MovieRecord;
  card: TmdbCardEnrichment;
  popularity: number;
}

export function resolveCanonicalMovieIdFromTmdbId(tmdbId: number): number {
  const existing = getMovieByTmdbId(tmdbId);
  if (existing) {
    return existing.movieId;
  }
  return encodeTmdbMovieId(tmdbId);
}

function parseReleaseYear(releaseDate: string | null | undefined): number | null {
  if (!releaseDate) return null;
  const m = releaseDate.match(/^(\d{4})/);
  if (!m) return null;
  const yr = Number(m[1]);
  return Number.isInteger(yr) && yr >= 1888 ? yr : null;
}

export function tmdbListItemToMovieAndCard(
  item: TmdbApiMovieListItem
): HybridTmdbHit {
  const localMatch = getMovieByTmdbId(item.id);
  const canonicalId = localMatch
    ? localMatch.movieId
    : encodeTmdbMovieId(item.id);

  const year =
    localMatch?.year ?? parseReleaseYear(item.release_date ?? undefined);
  const tmdbGenres = mapTmdbGenreIdsToNames(item.genre_ids);
  const genres =
    localMatch && localMatch.genres.length > 0
      ? localMatch.genres
      : tmdbGenres.length > 0
        ? tmdbGenres
        : ["Drama"];

  const cleanTitle = item.title?.trim() || localMatch?.cleanTitle || `Movie #${item.id}`;
  const tmdbRating =
    typeof item.vote_average === "number" && item.vote_average > 0
      ? Number(item.vote_average.toFixed(1))
      : null;
  const tmdbVotes =
    typeof item.vote_count === "number" && item.vote_count >= 0
      ? item.vote_count
      : 0;
  const rating5 = tmdbRating !== null ? Number((tmdbRating / 2).toFixed(2)) : 0;

  const movie: MovieRecord = localMatch ?? {
    movieId: canonicalId,
    title: year ? `${cleanTitle} (${year})` : cleanTitle,
    cleanTitle,
    year,
    genres,
    genresStr: genres.join(" | "),
    tagsText: item.overview?.trim() || "",
    voteCount: tmdbVotes,
    voteAverage: rating5,
    weightedRating: rating5,
    imdbId: null,
    tmdbId: item.id,
  };

  const posterPath = sanitizeTmdbImagePath(item.poster_path);
  const backdropPath = sanitizeTmdbImagePath(item.backdrop_path);

  const cardCore: Omit<TmdbCardEnrichment, "movieId"> = {
    tmdbId: item.id,
    status: "ok",
    title: cleanTitle,
    posterPath,
    posterUrl: buildPosterUrl(posterPath, "w500"),
    backdropPath,
    backdropUrl: buildBackdropUrl(backdropPath, "w1280"),
    releaseDate: item.release_date?.trim() || (year ? `${year}` : null),
    runtime: null,
    genres,
    tmdbRating,
    tmdbVoteCount: tmdbVotes,
    overview: item.overview?.trim() || null,
  };

  // Seed card cache so downstream /api/movies/enrich or SSR reuse hits memory immediately
  setCachedValue(`tmdb:card:${item.id}`, cardCore, TMDB_CACHE_TTL.MOVIE_METADATA_MS);

  return {
    movie,
    card: {
      movieId: canonicalId,
      ...cardCore,
    },
    popularity: typeof item.popularity === "number" ? item.popularity : 0,
  };
}

function extractQueryAndYear(raw: string): {
  titleQuery: string;
  year: number | null;
} {
  const match = raw.trim().match(/^(.*?)\s*\(?((?:19|20)\d{2})\)?$/);
  if (!match) return { titleQuery: raw.trim(), year: null };
  const stripped = (match[1] ?? "").trim();
  const yr = Number(match[2]);
  if (!stripped || !Number.isInteger(yr)) {
    return { titleQuery: raw.trim(), year: null };
  }
  return { titleQuery: stripped, year: yr };
}

export async function searchTmdbMovies(
  query: string,
  options?: {
    page?: number;
    minYear?: number;
    maxYear?: number;
    genres?: string[];
    genreMode?: "any" | "all";
    minRating?: number;
    minVotes?: number;
  },
  requestOptions?: TmdbRequestOptions
): Promise<{
  hits: HybridTmdbHit[];
  totalResults: number;
  totalPages: number;
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { hits: [], totalResults: 0, totalPages: 1 };
  }

  const { titleQuery, year: extractedYear } = extractQueryAndYear(trimmed);
  const page = Math.max(1, Math.min(options?.page ?? 1, 20));
  const yearParam = extractedYear ? `&year=${extractedYear}` : "";
  const endpoint = `/search/movie?query=${encodeURIComponent(
    titleQuery
  )}&include_adult=false&language=en-US&page=${page}${yearParam}`;

  const cacheKey = `tmdb:search:${titleQuery.toLowerCase()}:${extractedYear ?? ""}:${page}`;

  try {
    const raw = await getOrDedupeCached<TmdbApiMovieListResponse>(
      cacheKey,
      LIST_CACHE_TTL_MS,
      () => tmdbFetchJson<TmdbApiMovieListResponse>(endpoint, requestOptions)
    );

    const hits: HybridTmdbHit[] = [];
    const seenIds = new Set<number>();

    for (const item of raw.results ?? []) {
      if (!item || typeof item.id !== "number" || !item.title) continue;
      const converted = tmdbListItemToMovieAndCard(item);
      if (seenIds.has(converted.movie.movieId)) continue;

      // Apply optional active filters consistently
      const yr = converted.movie.year;
      if (
        options?.minYear !== undefined &&
        (yr === null || yr < options.minYear)
      ) {
        continue;
      }
      if (
        options?.maxYear !== undefined &&
        (yr === null || yr > options.maxYear)
      ) {
        continue;
      }
      if (options?.genres && options.genres.length > 0) {
        const movieGenres = converted.movie.genres;
        const ok =
          options.genreMode === "all"
            ? options.genres.every((g) => movieGenres.includes(g))
            : options.genres.some((g) => movieGenres.includes(g));
        if (!ok) continue;
      }
      if (
        options?.minRating !== undefined &&
        converted.movie.voteAverage < options.minRating
      ) {
        continue;
      }
      if (
        options?.minVotes !== undefined &&
        converted.movie.voteCount < options.minVotes
      ) {
        continue;
      }

      seenIds.add(converted.movie.movieId);
      hits.push(converted);
    }

    return {
      hits,
      totalResults: raw.total_results ?? hits.length,
      totalPages: Math.max(1, Math.min(raw.total_pages ?? 1, 500)),
    };
  } catch {
    return { hits: [], totalResults: 0, totalPages: 1 };
  }
}

const FEED_ENDPOINT_MAP: Record<TmdbDiscoveryFeed, string> = {
  trending: "/trending/movie/week?language=en-US",
  now_playing: "/movie/now_playing?language=en-US",
  popular: "/movie/popular?language=en-US",
  upcoming: "/movie/upcoming?language=en-US",
  top_rated: "/movie/top_rated?language=en-US",
};

export async function getTmdbDiscoveryFeed(
  feed: TmdbDiscoveryFeed,
  page = 1,
  requestOptions?: TmdbRequestOptions
): Promise<{
  hits: HybridTmdbHit[];
  totalResults: number;
  totalPages: number;
}> {
  const safePage = Math.max(1, Math.min(page, 20));
  const basePath = FEED_ENDPOINT_MAP[feed];
  const endpoint = `${basePath}&page=${safePage}`;
  const cacheKey = `tmdb:feed:${feed}:${safePage}`;

  try {
    const raw = await getOrDedupeCached<TmdbApiMovieListResponse>(
      cacheKey,
      LIST_CACHE_TTL_MS,
      () => tmdbFetchJson<TmdbApiMovieListResponse>(endpoint, requestOptions)
    );

    const hits: HybridTmdbHit[] = [];
    const seen = new Set<number>();
    for (const item of raw.results ?? []) {
      if (!item || typeof item.id !== "number" || !item.title) continue;
      const converted = tmdbListItemToMovieAndCard(item);
      if (seen.has(converted.movie.movieId)) continue;
      seen.add(converted.movie.movieId);
      hits.push(converted);
    }

    return {
      hits,
      totalResults: raw.total_results ?? hits.length,
      totalPages: Math.max(1, Math.min(raw.total_pages ?? 1, 500)),
    };
  } catch {
    return { hits: [], totalResults: 0, totalPages: 1 };
  }
}

function mapSortToTmdbDiscover(sort?: MovieSortOption): string {
  switch (sort) {
    case "rating":
    case "weighted":
      return "vote_average.desc";
    case "year_desc":
      return "primary_release_date.desc";
    case "year_asc":
      return "primary_release_date.asc";
    case "title":
      return "title.asc";
    case "title_desc":
      return "title.desc";
    case "popular":
    case "relevance":
    default:
      return "popularity.desc";
  }
}

export async function discoverTmdbMovies(
  options: {
    genres?: string[];
    genreMode?: "any" | "all";
    minYear?: number;
    maxYear?: number;
    minRating?: number;
    minVotes?: number;
    sort?: MovieSortOption;
    page?: number;
  },
  requestOptions?: TmdbRequestOptions
): Promise<PaginatedMoviesResult & { cards: TmdbCardEnrichment[] }> {
  const page = Math.max(1, Math.min(options.page ?? 1, 500));
  const params = new URLSearchParams({
    include_adult: "false",
    include_video: "false",
    language: "en-US",
    page: String(page),
    sort_by: mapSortToTmdbDiscover(options.sort),
  });

  if (options.genres && options.genres.length > 0) {
    const tmdbGenreIds = mapCineMatchGenresToTmdbIds(options.genres);
    if (tmdbGenreIds.length > 0) {
      params.set(
        "with_genres",
        tmdbGenreIds.join(options.genreMode === "all" ? "," : "|")
      );
    }
  }
  if (options.minYear !== undefined) {
    params.set("primary_release_date.gte", `${options.minYear}-01-01`);
  }
  if (options.maxYear !== undefined) {
    params.set("primary_release_date.lte", `${options.maxYear}-12-31`);
  }
  if (options.minRating !== undefined && options.minRating > 0) {
    params.set(
      "vote_average.gte",
      String(Math.min(10, Number((options.minRating * 2).toFixed(1))))
    );
  }
  const effectiveMinVotes =
    options.minVotes !== undefined && options.minVotes > 0
      ? options.minVotes
      : options.sort === "rating" || options.sort === "weighted"
        ? 100
        : 20;
  params.set("vote_count.gte", String(effectiveMinVotes));

  const queryStr = params.toString();
  const cacheKey = `tmdb:discover:${queryStr}`;

  try {
    const raw = await getOrDedupeCached<TmdbApiMovieListResponse>(
      cacheKey,
      LIST_CACHE_TTL_MS,
      () =>
        tmdbFetchJson<TmdbApiMovieListResponse>(
          `/discover/movie?${queryStr}`,
          requestOptions
        )
    );

    const hits: HybridTmdbHit[] = [];
    const seen = new Set<number>();
    for (const item of raw.results ?? []) {
      if (!item || typeof item.id !== "number" || !item.title) continue;
      const converted = tmdbListItemToMovieAndCard(item);
      if (seen.has(converted.movie.movieId)) continue;
      seen.add(converted.movie.movieId);
      hits.push(converted);
    }

    const totalPages = Math.max(1, Math.min(raw.total_pages ?? 1, 500));
    const total = raw.total_results ?? hits.length;

    return {
      items: hits.map((h) => h.movie),
      cards: hits.map((h) => h.card),
      page,
      limit: 20,
      total,
      totalPages,
    };
  } catch {
    return {
      items: [],
      cards: [],
      page,
      limit: 20,
      total: 0,
      totalPages: 1,
    };
  }
}

export async function resolveMovieRecordAsync(
  movieId: number,
  requestOptions?: TmdbRequestOptions
): Promise<MovieRecord | null> {
  const local = getMovieById(movieId);
  if (local) return local;

  const tmdbId = decodeTmdbMovieId(movieId);
  if (tmdbId === null) return null;

  const detailsRes = await getMovieTmdbDetailsByMovieId(movieId, {
    timeoutMs: 3500,
    maxRetries: 1,
    ...requestOptions,
  });
  if (!detailsRes.exists) return null;
  return detailsRes.movie;
}

export async function resolveMoviesBatchAsync(
  movieIds: number[],
  options?: { concurrency?: number; requestOptions?: TmdbRequestOptions }
): Promise<MovieRecord[]> {
  if (movieIds.length === 0) return [];
  const uniqueIds = Array.from(new Set(movieIds));
  const resolvedById = new Map<number, MovieRecord>();
  const pendingTmdbIds: number[] = [];

  for (const id of uniqueIds) {
    const local = getMovieById(id);
    if (local) {
      resolvedById.set(id, local);
    } else if (decodeTmdbMovieId(id) !== null) {
      pendingTmdbIds.push(id);
    }
  }

  if (pendingTmdbIds.length > 0) {
    const concurrency = Math.min(options?.concurrency ?? 5, 8);
    let cursor = 0;
    const worker = async () => {
      while (cursor < pendingTmdbIds.length) {
        const idx = cursor++;
        const id = pendingTmdbIds[idx]!;
        const rec = await resolveMovieRecordAsync(id, options?.requestOptions);
        if (rec) {
          resolvedById.set(id, rec);
        }
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(concurrency, pendingTmdbIds.length) },
        () => worker()
      )
    );
  }

  const ordered: MovieRecord[] = [];
  for (const id of uniqueIds) {
    const rec = resolvedById.get(id);
    if (rec) ordered.push(rec);
  }
  return ordered;
}

export interface HybridCatalogSearchParams {
  query: string;
  genres?: string[];
  genreMode: "any" | "all";
  minYear?: number;
  maxYear?: number;
  minRating?: number;
  minVotes?: number;
  sort?: MovieSortOption;
  page: number;
  limit: number;
  excludeIds?: Set<number>;
  includeIds?: Set<number>;
  surprise?: boolean;
  feed?: TmdbDiscoveryFeed;
  source?: "hybrid" | "local" | "historical";
}

function extractSearchQueryYear(raw: string): {
  normTitle: string;
  year: number | null;
} {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.*?)\s*\(?((?:19|20)\d{2})\)?$/);
  if (!match || !match[1]?.trim()) {
    return { normTitle: normalizeSearchString(trimmed), year: null };
  }
  return {
    normTitle: normalizeSearchString(match[1].trim()),
    year: Number(match[2]),
  };
}

function scoreHybridTitleHit(
  movie: MovieRecord,
  normQuery: string,
  queryYear: number | null,
  tmdbPopularity = 0
): number {
  const normClean = normalizeSearchString(movie.cleanTitle);
  let score = 0;

  if (normClean === normQuery) score += 200;
  else if (normClean.startsWith(normQuery)) score += 120;
  else if (normClean.includes(normQuery)) score += 60;

  if (queryYear !== null && movie.year === queryYear) score += 50;

  score += Math.min(35, Math.log10(movie.voteCount + 1) * 10);
  if (tmdbPopularity > 0) {
    score += Math.min(25, Math.log10(tmdbPopularity + 1) * 10);
  }
  if (movie.tmdbId !== null) score += 2;
  return score;
}

function sortHybridMovieList<T extends { movie: MovieRecord; rankScore?: number }>(
  list: T[],
  sort: MovieSortOption
): T[] {
  const sorted = [...list];
  if (sort === "relevance") {
    sorted.sort((a, b) => (b.rankScore ?? 0) - (a.rankScore ?? 0));
  } else if (sort === "popular") {
    sorted.sort((a, b) => b.movie.voteCount - a.movie.voteCount);
  } else if (sort === "weighted" || sort === "rating") {
    sorted.sort((a, b) => b.movie.voteAverage - a.movie.voteAverage);
  } else if (sort === "year_desc") {
    sorted.sort((a, b) => (b.movie.year ?? -1) - (a.movie.year ?? -1));
  } else if (sort === "year_asc") {
    sorted.sort((a, b) => (a.movie.year ?? 9999) - (b.movie.year ?? 9999));
  } else if (sort === "title") {
    sorted.sort((a, b) => a.movie.cleanTitle.localeCompare(b.movie.cleanTitle));
  } else if (sort === "title_desc") {
    sorted.sort((a, b) => b.movie.cleanTitle.localeCompare(a.movie.cleanTitle));
  }
  return sorted;
}

export async function executeHybridCatalogSearch(
  params: HybridCatalogSearchParams,
  requestOptions?: TmdbRequestOptions
) {
  const trimmedQuery = params.query.trim();
  const sort = params.sort ?? (trimmedQuery ? "relevance" : "popular");
  const isHistoricalOnly =
    params.source === "local" || params.source === "historical";

  // 1. Explicit TMDB discovery feed (Trending / Now Playing / Popular / Upcoming / Top Rated)
  if (
    params.feed &&
    !trimmedQuery &&
    !params.includeIds &&
    !isHistoricalOnly
  ) {
    const feedRes = await getTmdbDiscoveryFeed(params.feed, params.page, {
      timeoutMs: 3000,
      maxRetries: 1,
      ...requestOptions,
    });

    const filteredHits = feedRes.hits.filter((h) => {
      if (params.excludeIds?.has(h.movie.movieId)) return false;
      if (params.genres && params.genres.length > 0) {
        const ok =
          params.genreMode === "all"
            ? params.genres.every((g) => h.movie.genres.includes(g))
            : params.genres.some((g) => h.movie.genres.includes(g));
        if (!ok) return false;
      }
      const yr = h.movie.year;
      if (params.minYear !== undefined && (yr === null || yr < params.minYear)) {
        return false;
      }
      if (params.maxYear !== undefined && (yr === null || yr > params.maxYear)) {
        return false;
      }
      if (
        params.minRating !== undefined &&
        h.movie.voteAverage < params.minRating
      ) {
        return false;
      }
      if (
        params.minVotes !== undefined &&
        h.movie.voteCount < params.minVotes
      ) {
        return false;
      }
      return true;
    });

    if (params.surprise) {
      const pick =
        filteredHits.length > 0
          ? filteredHits[Math.floor(Math.random() * filteredHits.length)]?.movie ??
            null
          : null;
      return {
        query: trimmedQuery,
        movie: pick,
        totalMatching: filteredHits.length,
        source: "tmdb_feed" as const,
      };
    }

    return {
      query: trimmedQuery,
      items: filteredHits.map((h) => h.movie),
      cards: filteredHits.map((h) => h.card),
      page: params.page,
      limit: filteredHits.length || 20,
      total: feedRes.totalResults,
      totalPages: feedRes.totalPages,
      source: "tmdb_feed" as const,
    };
  }

  // 2. Surprise Me
  if (params.surprise) {
    if (
      !isHistoricalOnly &&
      !params.includeIds &&
      params.minYear !== undefined &&
      params.minYear > 2018
    ) {
      const modern = await discoverTmdbMovies(
        {
          genres: params.genres,
          genreMode: params.genreMode,
          minYear: params.minYear,
          maxYear: params.maxYear,
          minRating: params.minRating,
          minVotes: params.minVotes,
          sort,
          page: 1,
        },
        requestOptions
      );
      const pool = modern.items.filter(
        (m) => !params.excludeIds?.has(m.movieId)
      );
      const picked =
        pool.length > 0
          ? pool[Math.floor(Math.random() * pool.length)] ?? null
          : null;
      return {
        query: trimmedQuery,
        movie: picked,
        totalMatching: modern.total,
        source: "tmdb_discover" as const,
      };
    }

    const picked = pickRandomMatchingMovie({
      query: trimmedQuery,
      genres: params.genres,
      genreMode: params.genreMode,
      minYear: params.minYear,
      maxYear: params.maxYear,
      minRating: params.minRating,
      minVotes: params.minVotes,
      excludeIds: params.excludeIds,
      includeIds: params.includeIds,
    });
    return {
      query: trimmedQuery,
      ...picked,
      source: "historical" as const,
    };
  }

  // 3. Explicit Historical Archive OR user library includeIds OR strictly pre-2019 year window
  const pre2019WindowOnly =
    params.maxYear !== undefined && params.maxYear < 2019;

  if (
    (!trimmedQuery && (isHistoricalOnly || pre2019WindowOnly)) ||
    params.includeIds ||
    (trimmedQuery && isHistoricalOnly)
  ) {
    const result = searchMovies({
      query: trimmedQuery,
      genres: params.genres,
      genreMode: params.genreMode,
      minYear: params.minYear,
      maxYear: params.maxYear,
      minRating: params.minRating,
      minVotes: params.minVotes,
      excludeIds: params.excludeIds,
      includeIds: params.includeIds,
      sort,
      page: params.page,
      limit: params.limit,
    });
    return {
      query: trimmedQuery,
      ...result,
      source: "historical" as const,
    };
  }

  // 4. Strictly Post-2018 Browse (minYear > 2018 without query) -> Live TMDB Discover
  if (!trimmedQuery && params.minYear !== undefined && params.minYear > 2018) {
    const discovered = await discoverTmdbMovies(
      {
        genres: params.genres,
        genreMode: params.genreMode,
        minYear: params.minYear,
        maxYear: params.maxYear,
        minRating: params.minRating,
        minVotes: params.minVotes,
        sort,
        page: params.page,
      },
      requestOptions
    );
    const visibleItems: MovieRecord[] = [];
    const visibleCards: TmdbCardEnrichment[] = [];
    for (let i = 0; i < discovered.items.length; i += 1) {
      const m = discovered.items[i]!;
      if (params.excludeIds?.has(m.movieId)) continue;
      visibleItems.push(m);
      const c = discovered.cards[i];
      if (c) visibleCards.push(c);
    }
    return {
      query: trimmedQuery,
      items: visibleItems,
      cards: visibleCards,
      page: discovered.page,
      limit: discovered.limit,
      total: discovered.total,
      totalPages: discovered.totalPages,
      source: "tmdb_discover" as const,
    };
  }

  // 5. Default Hybrid Discovery Browse (no text query -> blends 2019+ modern releases AND classic MovieLens archive)
  if (!trimmedQuery) {
    const halfLimit = Math.max(1, Math.floor(params.limit / 2));
    const modernMinYear = Math.max(2019, params.minYear ?? 2019);

    const [localRes, tmdbDisc] = await Promise.all([
      Promise.resolve(
        searchMovies({
          genres: params.genres,
          genreMode: params.genreMode,
          minYear: params.minYear,
          maxYear: params.maxYear,
          minRating: params.minRating,
          minVotes: params.minVotes,
          excludeIds: params.excludeIds,
          sort,
          page: params.page,
          limit: halfLimit,
        })
      ),
      discoverTmdbMovies(
        {
          genres: params.genres,
          genreMode: params.genreMode,
          minYear: modernMinYear,
          maxYear: params.maxYear,
          minRating: params.minRating,
          minVotes: params.minVotes,
          sort,
          page: params.page,
        },
        { timeoutMs: 2600, maxRetries: 1, ...requestOptions }
      ),
    ]);

    const seenIds = new Set<number>();
    const classicSlice: Array<{ movie: MovieRecord; card?: TmdbCardEnrichment }> =
      [];
    for (const m of localRes.items) {
      if (params.excludeIds?.has(m.movieId) || seenIds.has(m.movieId)) continue;
      seenIds.add(m.movieId);
      classicSlice.push({ movie: m });
    }

    const modernSlice: Array<{ movie: MovieRecord; card?: TmdbCardEnrichment }> =
      [];
    for (let i = 0; i < tmdbDisc.items.length; i += 1) {
      const m = tmdbDisc.items[i]!;
      if (params.excludeIds?.has(m.movieId) || seenIds.has(m.movieId)) continue;
      seenIds.add(m.movieId);
      modernSlice.push({ movie: m, card: tmdbDisc.cards[i] });
      if (modernSlice.length >= params.limit - classicSlice.length) break;
    }

    // Interleave balanced classic + modern films cleanly, or sort consistently when user chose year/title/rating sort
    const combined: Array<{ movie: MovieRecord; card?: TmdbCardEnrichment }> = [];
    if (sort === "popular" || sort === "relevance") {
      const maxLen = Math.max(modernSlice.length, classicSlice.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (modernSlice[i]) combined.push(modernSlice[i]!);
        if (classicSlice[i]) combined.push(classicSlice[i]!);
      }
    } else {
      combined.push(...sortHybridMovieList([...modernSlice, ...classicSlice], sort));
    }

    const items = combined.slice(0, params.limit).map((e) => e.movie);
    const cards = combined
      .slice(0, params.limit)
      .map((e) => e.card)
      .filter((c): c is TmdbCardEnrichment => Boolean(c));

    // If TMDB failed cleanly, fall back gracefully to full MovieLens page
    if (modernSlice.length === 0) {
      const fallbackLocal = searchMovies({
        genres: params.genres,
        genreMode: params.genreMode,
        minYear: params.minYear,
        maxYear: params.maxYear,
        minRating: params.minRating,
        minVotes: params.minVotes,
        excludeIds: params.excludeIds,
        sort,
        page: params.page,
        limit: params.limit,
      });
      return {
        query: trimmedQuery,
        ...fallbackLocal,
        source: "historical" as const,
      };
    }

    const totalPages = Math.max(localRes.totalPages, tmdbDisc.totalPages, 1);
    return {
      query: trimmedQuery,
      items,
      cards,
      page: params.page,
      limit: params.limit,
      total: localRes.total,
      historicalTotal: localRes.total,
      modernAvailable: true,
      totalPages,
      source: "hybrid_browse" as const,
    };
  }

  // 6. Hybrid Text Search (MovieLens + Live TMDB in parallel with canonical deduplication)
  const [localRes, tmdbRes] = await Promise.all([
    Promise.resolve(
      searchMovies({
        query: trimmedQuery,
        genres: params.genres,
        genreMode: params.genreMode,
        minYear: params.minYear,
        maxYear: params.maxYear,
        minRating: params.minRating,
        minVotes: params.minVotes,
        excludeIds: params.excludeIds,
        sort,
        page: 1,
        limit: Math.max(params.limit, 24),
      })
    ),
    searchTmdbMovies(
      trimmedQuery,
      {
        page: params.page,
        minYear: params.minYear,
        maxYear: params.maxYear,
        genres: params.genres,
        genreMode: params.genreMode,
        minRating: params.minRating,
        minVotes: params.minVotes,
      },
      { timeoutMs: 4500, maxRetries: 2, ...requestOptions }
    ),
  ]);

  const { normTitle: normQuery, year: queryYear } =
    extractSearchQueryYear(trimmedQuery);

  const mergedById = new Map<
    number,
    { movie: MovieRecord; card?: TmdbCardEnrichment; rankScore: number }
  >();

  for (const m of localRes.items) {
    if (params.excludeIds?.has(m.movieId)) continue;
    mergedById.set(m.movieId, {
      movie: m,
      rankScore: scoreHybridTitleHit(m, normQuery, queryYear, 0),
    });
  }

  for (const hit of tmdbRes.hits) {
    if (params.excludeIds?.has(hit.movie.movieId)) continue;
    const existing = mergedById.get(hit.movie.movieId);
    const tmdbRank = scoreHybridTitleHit(
      hit.movie,
      normQuery,
      queryYear,
      hit.popularity
    );
    if (existing) {
      existing.card = { ...hit.card, movieId: existing.movie.movieId };
      existing.rankScore = Math.max(existing.rankScore, tmdbRank);
    } else {
      mergedById.set(hit.movie.movieId, {
        movie: hit.movie,
        card: hit.card,
        rankScore: tmdbRank,
      });
    }
  }

  const sorted = sortHybridMovieList(Array.from(mergedById.values()), sort);
  const sliced = sorted.slice(0, params.limit);
  const items = sliced.map((entry) => entry.movie);
  const cards = sliced
    .map((entry) => entry.card)
    .filter((c): c is TmdbCardEnrichment => Boolean(c));

  const totalEstimate =
    params.page === 1
      ? Math.max(sorted.length, localRes.total, tmdbRes.totalResults)
      : Math.max(localRes.total, tmdbRes.totalResults);
  const totalPages = Math.max(
    1,
    Math.ceil(totalEstimate / params.limit),
    tmdbRes.totalPages
  );

  return {
    query: trimmedQuery,
    items,
    cards,
    page: params.page,
    limit: params.limit,
    total: totalEstimate,
    totalPages,
    source: tmdbRes.hits.length > 0 ? ("hybrid" as const) : ("historical" as const),
  };
}
