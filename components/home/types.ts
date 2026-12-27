import type { MovieRecord, TmdbCardEnrichment, TmdbTrailer } from "@/types";

export interface DisplayMovie {
  movieId: number;
  title: string;
  cleanTitle: string;
  year: number | null;
  genres: string[];
  voteAverage: number;
  voteCount: number;
  weightedRating: number;
  tmdbId: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  tmdbRating: number | null;
  overview: string | null;
  runtime: number | null;
  similarityScore?: number;
  predictedRating?: number;
  hybridScore?: number;
  reason?: string;
}

export interface HeroSlideMovie extends DisplayMovie {
  tagline: string | null;
  director: string | null;
  trailer: TmdbTrailer | null;
}

export interface MovieCollectionSpec {
  id: string;
  title: string;
  subtitle: string;
  movies: DisplayMovie[];
  preEnriched?: boolean;
  seeAllHref?: string;
}

export function mergeMovieWithCard(
  movie: MovieRecord,
  card?: TmdbCardEnrichment | null
): DisplayMovie {
  return {
    movieId: movie.movieId,
    title: movie.title,
    cleanTitle: card?.title || movie.cleanTitle,
    year: movie.year,
    genres: card?.genres && card.genres.length > 0 ? card.genres : movie.genres,
    voteAverage: movie.voteAverage,
    voteCount: movie.voteCount,
    weightedRating: movie.weightedRating,
    tmdbId: movie.tmdbId,
    posterPath: card?.posterPath ?? null,
    backdropPath: card?.backdropPath ?? null,
    tmdbRating: card?.tmdbRating ?? null,
    overview: card?.overview ?? null,
    runtime: card?.runtime ?? null,
  };
}

export function mergeDisplayWithCard(
  movie: DisplayMovie,
  card?: TmdbCardEnrichment | null
): DisplayMovie {
  if (!card) return movie;
  return {
    ...movie,
    cleanTitle: card.title || movie.cleanTitle,
    posterPath: card.posterPath ?? movie.posterPath,
    backdropPath: card.backdropPath ?? movie.backdropPath,
    tmdbRating: card.tmdbRating ?? movie.tmdbRating,
    overview: card.overview ?? movie.overview,
    runtime: card.runtime ?? movie.runtime,
  };
}
