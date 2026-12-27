import type { DisplayMovie } from "../../components/home/types";
import { normalizeSearchString } from "../ml/text-normalize";

export type LibraryCollectionTab =
  | "all"
  | "watchlist"
  | "favorites"
  | "rated";

export type LibrarySortOption =
  | "recent"
  | "title-asc"
  | "title-desc"
  | "user-rating-desc"
  | "community-rating-desc"
  | "year-desc"
  | "year-asc";

export interface LibraryMovieEntry {
  movie: DisplayMovie;
  inWatchlist: boolean;
  inFavorites: boolean;
  userRating?: number;
  addedAt: number | null;
  insertionOrder: number;
}

export interface LibraryCounts {
  all: number;
  watchlist: number;
  favorites: number;
  rated: number;
}

export interface LibraryFilterInput {
  tab: LibraryCollectionTab;
  query?: string;
  genre?: string;
  minYear?: number | null;
  maxYear?: number | null;
  sort?: LibrarySortOption;
}

export function buildCombinedLibraryEntries(params: {
  watchlist: DisplayMovie[];
  favorites: DisplayMovie[];
  ratings: Record<number, number>;
  ratedMoviesById: Record<number, DisplayMovie>;
  watchlistTimestamps?: Record<number, number>;
  favoriteTimestamps?: Record<number, number>;
  ratingTimestamps?: Record<number, number>;
}): LibraryMovieEntry[] {
  const {
    watchlist,
    favorites,
    ratings,
    ratedMoviesById,
    watchlistTimestamps = {},
    favoriteTimestamps = {},
    ratingTimestamps = {},
  } = params;

  const entryMap = new Map<number, LibraryMovieEntry>();
  let seq = 0;

  const upsertEntry = (movie: DisplayMovie) => {
    const existing = entryMap.get(movie.movieId);
    if (existing) return existing;
    const created: LibraryMovieEntry = {
      movie,
      inWatchlist: false,
      inFavorites: false,
      userRating: undefined,
      addedAt: null,
      insertionOrder: seq++,
    };
    entryMap.set(movie.movieId, created);
    return created;
  };

  for (const m of watchlist) {
    const entry = upsertEntry(m);
    entry.inWatchlist = true;
    const ts = watchlistTimestamps[m.movieId];
    if (typeof ts === "number" && Number.isFinite(ts)) {
      entry.addedAt = entry.addedAt === null ? ts : Math.max(entry.addedAt, ts);
    }
  }

  for (const m of favorites) {
    const entry = upsertEntry(m);
    entry.inFavorites = true;
    const ts = favoriteTimestamps[m.movieId];
    if (typeof ts === "number" && Number.isFinite(ts)) {
      entry.addedAt = entry.addedAt === null ? ts : Math.max(entry.addedAt, ts);
    }
  }

  // Include all rated films in reverse insertion/timestamp order when metadata is available
  const ratedIds = Object.keys(ratings)
    .map((k) => Number(k))
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => (ratingTimestamps[b] ?? 0) - (ratingTimestamps[a] ?? 0));

  for (const movieId of ratedIds) {
    const ratingVal = ratings[movieId];
    if (typeof ratingVal !== "number") continue;
    const resolved =
      entryMap.get(movieId)?.movie ?? ratedMoviesById[movieId] ?? null;
    if (!resolved) continue;
    const entry = upsertEntry(resolved);
    entry.userRating = ratingVal;
    const ts = ratingTimestamps[movieId];
    if (typeof ts === "number" && Number.isFinite(ts)) {
      entry.addedAt = entry.addedAt === null ? ts : Math.max(entry.addedAt, ts);
    }
  }

  return Array.from(entryMap.values());
}

export function computeLibraryCounts(params: {
  watchlist: DisplayMovie[];
  favorites: DisplayMovie[];
  ratings: Record<number, number>;
}): LibraryCounts {
  const uniqueIds = new Set<number>();
  for (const m of params.watchlist) uniqueIds.add(m.movieId);
  for (const m of params.favorites) uniqueIds.add(m.movieId);
  for (const key of Object.keys(params.ratings)) {
    const id = Number(key);
    if (Number.isInteger(id) && id > 0) uniqueIds.add(id);
  }

  return {
    all: uniqueIds.size,
    watchlist: params.watchlist.length,
    favorites: params.favorites.length,
    rated: Object.keys(params.ratings).length,
  };
}

export function extractLibraryGenres(entries: LibraryMovieEntry[]): string[] {
  const genreSet = new Set<string>();
  for (const entry of entries) {
    for (const g of entry.movie.genres) {
      if (g) genreSet.add(g);
    }
  }
  return Array.from(genreSet).sort((a, b) => a.localeCompare(b));
}

export function filterAndSortLibraryEntries(
  entries: LibraryMovieEntry[],
  filters: LibraryFilterInput,
  timestamps?: {
    watchlistTimestamps?: Record<number, number>;
    favoriteTimestamps?: Record<number, number>;
    ratingTimestamps?: Record<number, number>;
  }
): LibraryMovieEntry[] {
  const normalizedQuery = normalizeSearchString(filters.query ?? "");
  const selectedGenre =
    filters.genre && filters.genre !== "All" ? filters.genre : null;
  const minYear =
    typeof filters.minYear === "number" && Number.isFinite(filters.minYear)
      ? filters.minYear
      : null;
  const maxYear =
    typeof filters.maxYear === "number" && Number.isFinite(filters.maxYear)
      ? filters.maxYear
      : null;

  const filtered = entries.filter((entry) => {
    if (filters.tab === "watchlist" && !entry.inWatchlist) return false;
    if (filters.tab === "favorites" && !entry.inFavorites) return false;
    if (filters.tab === "rated" && typeof entry.userRating !== "number") {
      return false;
    }

    if (selectedGenre && !entry.movie.genres.includes(selectedGenre)) {
      return false;
    }

    const year = entry.movie.year;
    if (minYear !== null && (year === null || year < minYear)) return false;
    if (maxYear !== null && (year === null || year > maxYear)) return false;

    if (normalizedQuery) {
      const haystack = normalizeSearchString(
        `${entry.movie.cleanTitle} ${entry.movie.title} ${entry.movie.genres.join(" ")} ${entry.movie.year ?? ""}`
      );
      if (!haystack.includes(normalizedQuery)) return false;
    }

    return true;
  });

  const getTabTimestamp = (entry: LibraryMovieEntry): number | null => {
    const id = entry.movie.movieId;
    if (filters.tab === "watchlist") {
      return timestamps?.watchlistTimestamps?.[id] ?? entry.addedAt;
    }
    if (filters.tab === "favorites") {
      return timestamps?.favoriteTimestamps?.[id] ?? entry.addedAt;
    }
    if (filters.tab === "rated") {
      return timestamps?.ratingTimestamps?.[id] ?? entry.addedAt;
    }
    return entry.addedAt;
  };

  const sort = filters.sort ?? "recent";

  return [...filtered].sort((a, b) => {
    if (sort === "recent") {
      const tsA = getTabTimestamp(a);
      const tsB = getTabTimestamp(b);
      if (tsA !== null && tsB !== null && tsA !== tsB) {
        return tsB - tsA;
      }
      if (tsA !== null && tsB === null) return -1;
      if (tsA === null && tsB !== null) return 1;
      return a.insertionOrder - b.insertionOrder;
    }

    if (sort === "title-asc") {
      return a.movie.cleanTitle.localeCompare(b.movie.cleanTitle);
    }

    if (sort === "title-desc") {
      return b.movie.cleanTitle.localeCompare(a.movie.cleanTitle);
    }

    if (sort === "user-rating-desc") {
      const rA = a.userRating ?? -1;
      const rB = b.userRating ?? -1;
      if (rB !== rA) return rB - rA;
      return a.movie.cleanTitle.localeCompare(b.movie.cleanTitle);
    }

    if (sort === "community-rating-desc") {
      const cA = a.movie.tmdbRating ?? a.movie.voteAverage ?? 0;
      const cB = b.movie.tmdbRating ?? b.movie.voteAverage ?? 0;
      if (cB !== cA) return cB - cA;
      return b.movie.weightedRating - a.movie.weightedRating;
    }

    if (sort === "year-desc") {
      const yA = a.movie.year ?? -1;
      const yB = b.movie.year ?? -1;
      if (yB !== yA) return yB - yA;
      return a.movie.cleanTitle.localeCompare(b.movie.cleanTitle);
    }

    if (sort === "year-asc") {
      const yA = a.movie.year ?? 9999;
      const yB = b.movie.year ?? 9999;
      if (yA !== yB) return yA - yB;
      return a.movie.cleanTitle.localeCompare(b.movie.cleanTitle);
    }

    return a.insertionOrder - b.insertionOrder;
  });
}
