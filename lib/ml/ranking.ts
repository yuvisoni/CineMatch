import type { PaginatedMoviesResult } from "@/types";
import { loadMlState } from "./artifact-loader";
import { toMovieRecord } from "./catalog";

export interface RankingOptions {
  limit?: number;
  page?: number;
  genre?: string;
}

function paginateRanking(
  rows: ReturnType<typeof toMovieRecord>[],
  page: number,
  limit: number
): PaginatedMoviesResult {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: rows.slice(start, start + limit),
    page: safePage,
    limit,
    total,
    totalPages,
  };
}

export function getPopularMovies(
  options: RankingOptions = {}
): PaginatedMoviesResult {
  const limit = Math.min(Math.max(1, options.limit ?? 12), 100);
  const page = Math.max(1, options.page ?? 1);
  const genre = options.genre?.trim();

  const state = loadMlState();
  const filtered =
    genre && genre !== "All"
      ? state.catalog.movies.filter((m) => m.genres.includes(genre))
      : state.catalog.movies;

  const sorted = [...filtered].sort((a, b) => {
    if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
    if (b.weightedRating !== a.weightedRating)
      return b.weightedRating - a.weightedRating;
    return a.movieId - b.movieId;
  });

  const start = (page - 1) * limit;
  const pageSlice = sorted.slice(start, start + limit).map(toMovieRecord);
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (page > totalPages && total > 0) {
    return paginateRanking(sorted.map(toMovieRecord), page, limit);
  }

  return {
    items: pageSlice,
    page,
    limit,
    total,
    totalPages,
  };
}

export function getHighestRatedMovies(
  options: RankingOptions = {}
): PaginatedMoviesResult {
  const limit = Math.min(Math.max(1, options.limit ?? 12), 100);
  const page = Math.max(1, options.page ?? 1);
  const genre = options.genre?.trim();

  const state = loadMlState();
  const filtered =
    genre && genre !== "All"
      ? state.catalog.movies.filter((m) => m.genres.includes(genre))
      : state.catalog.movies;

  const sorted = [...filtered].sort((a, b) => {
    if (b.weightedRating !== a.weightedRating)
      return b.weightedRating - a.weightedRating;
    if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
    return a.movieId - b.movieId;
  });

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: sorted.slice(start, start + limit).map(toMovieRecord),
    page: safePage,
    limit,
    total,
    totalPages,
  };
}
