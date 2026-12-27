import type { InsightsResponse, MovieRecord } from "@/types";
import { loadMlState } from "./artifact-loader";
import type { CatalogMovieRow } from "./types";

export function toMovieRecord(row: CatalogMovieRow): MovieRecord {
  return {
    movieId: row.movieId,
    title: row.title,
    cleanTitle: row.cleanTitle,
    year: row.year,
    genres: row.genres,
    genresStr: row.genresStr,
    tagsText: row.tagsText,
    voteCount: row.voteCount,
    voteAverage: row.voteAverage,
    weightedRating: row.weightedRating,
    imdbId: row.imdbId,
    tmdbId: row.tmdbId,
  };
}

export function getMovieById(movieId: number): MovieRecord | null {
  if (!Number.isInteger(movieId) || movieId <= 0) {
    return null;
  }
  const state = loadMlState();
  const idx = state.movieIdxById.get(movieId);
  if (idx === undefined) {
    return null;
  }
  const row = state.catalog.movies[idx];
  return row ? toMovieRecord(row) : null;
}

export function getMovieByTmdbId(tmdbId: number): MovieRecord | null {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return null;
  }
  const state = loadMlState();
  const idx = state.movieIdxByTmdbId.get(tmdbId);
  if (idx === undefined) {
    return null;
  }
  const row = state.catalog.movies[idx];
  return row ? toMovieRecord(row) : null;
}

export function getAllGenres(): string[] {
  const state = loadMlState();
  return [...state.catalog.genres];
}

export function isKnownUser(userId: number): boolean {
  if (!Number.isInteger(userId) || userId <= 0) {
    return false;
  }
  const state = loadMlState();
  return state.svd.userIdxById.has(userId);
}

export function getUserRatingsInternal(
  userId: number
): Record<number, number> | null {
  const state = loadMlState();
  const userMap = state.userRatingsById.get(userId);
  if (!userMap) {
    return null;
  }
  const result: Record<number, number> = {};
  for (const [mid, rating] of userMap.entries()) {
    result[mid] = rating;
  }
  return result;
}

export function getInsightsData(): InsightsResponse {
  const state = loadMlState();

  // Rating value distribution from historical ratings
  const ratingCounts = new Map<number, number>();
  for (const userMap of state.userRatingsById.values()) {
    for (const rating of userMap.values()) {
      ratingCounts.set(rating, (ratingCounts.get(rating) ?? 0) + 1);
    }
  }
  const ratingDistribution = Array.from(ratingCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rating, count]) => ({ rating, count }));

  // Genre counts across catalog
  const genreCounts = new Map<string, number>();
  const yearCounts = new Map<number, number>();
  for (const movie of state.catalog.movies) {
    for (const g of movie.genres) {
      genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    }
    if (movie.year !== null && movie.year >= 1920 && movie.year <= 2020) {
      yearCounts.set(movie.year, (yearCounts.get(movie.year) ?? 0) + 1);
    }
  }

  const genreDistribution = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([genre, count]) => ({ genre, count }));

  const releaseYearDistribution = Array.from(yearCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, count]) => ({ year, count }));

  return {
    evaluation: state.evaluationResults,
    analytics: {
      totalMovies: state.manifest.counts.movies,
      totalRatings: state.manifest.counts.ratings,
      totalUsers: state.manifest.counts.users,
      ratingDistribution,
      genreDistribution,
      releaseYearDistribution,
    },
  };
}

export function getCatalogBounds(): {
  totalMovies: number;
  minYear: number;
  maxYear: number;
  genres: string[];
} {
  const state = loadMlState();
  let minYear = 9999;
  let maxYear = 0;
  for (const movie of state.catalog.movies) {
    if (movie.year !== null) {
      if (movie.year < minYear) minYear = movie.year;
      if (movie.year > maxYear) maxYear = movie.year;
    }
  }
  const dynamicUpperYear = new Date().getUTCFullYear() + 2;
  return {
    totalMovies: state.manifest.counts.movies,
    minYear: minYear <= maxYear ? minYear : 1902,
    maxYear: Math.max(maxYear >= minYear ? maxYear : 2018, dynamicUpperYear),
    genres: [...state.catalog.genres],
  };
}

export function getHistoricalUserSummary(userId: number): {
  userId: number;
  exists: boolean;
  ratedCount: number;
  averageRating: number;
  sampleTopRated: Array<MovieRecord & { userRating: number }>;
} {
  const state = loadMlState();
  const userMap = state.userRatingsById.get(userId);
  if (!userMap || userMap.size === 0) {
    return {
      userId,
      exists: false,
      ratedCount: 0,
      averageRating: 0,
      sampleTopRated: [],
    };
  }

  let sum = 0;
  const entries: Array<{ movieId: number; rating: number }> = [];
  for (const [mid, rating] of userMap.entries()) {
    sum += rating;
    entries.push({ movieId: mid, rating });
  }
  entries.sort((a, b) => b.rating - a.rating || a.movieId - b.movieId);

  const sampleTopRated: Array<MovieRecord & { userRating: number }> = [];
  for (const item of entries.slice(0, 6)) {
    const idx = state.movieIdxById.get(item.movieId);
    const row = idx !== undefined ? state.catalog.movies[idx] : undefined;
    if (row) {
      sampleTopRated.push({
        ...toMovieRecord(row),
        userRating: item.rating,
      });
    }
  }

  return {
    userId,
    exists: true,
    ratedCount: entries.length,
    averageRating: Number((sum / entries.length).toFixed(2)),
    sampleTopRated,
  };
}
