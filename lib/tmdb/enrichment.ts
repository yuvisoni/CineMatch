import { getMovieById } from "../ml";
import type { MovieRecord, TmdbCardEnrichment, TmdbMovieEnrichment } from "@/types";
import {
  getCachedValue,
  getOrDedupeCached,
  setCachedValue,
  TMDB_CACHE_TTL,
} from "./cache";
import { TmdbClientError, tmdbFetchJson } from "./client";
import { normalizeTmdbGenreName } from "./genres";
import { decodeTmdbMovieId } from "./identity";
import {
  buildBackdropUrl,
  buildPosterUrl,
  sanitizeTmdbImagePath,
} from "./images";
import type { TmdbApiMovieDetailsResponse, TmdbRequestOptions } from "./types";

const DEFAULT_CONCURRENCY = 5;

function toCardFromFullDetails(
  movie: MovieRecord,
  details: TmdbMovieEnrichment
): TmdbCardEnrichment {
  return {
    movieId: movie.movieId,
    tmdbId: movie.tmdbId,
    status: "ok",
    title: details.title,
    posterPath: details.posterPath,
    posterUrl: details.posterUrl,
    backdropPath: details.backdropPath,
    backdropUrl: details.backdropUrl,
    releaseDate: details.releaseDate,
    runtime: details.runtime,
    genres: details.genres,
    tmdbRating: details.tmdbRating,
    tmdbVoteCount: details.tmdbVoteCount,
    overview: details.overview,
  };
}

function toUnavailableCard(
  movieId: number,
  movie: MovieRecord | null,
  status: TmdbCardEnrichment["status"]
): TmdbCardEnrichment {
  return {
    movieId,
    tmdbId: movie?.tmdbId ?? null,
    status,
    title: movie?.cleanTitle ?? `Movie #${movieId}`,
    posterPath: null,
    posterUrl: null,
    backdropPath: null,
    backdropUrl: null,
    releaseDate: movie?.year ? `${movie.year}` : null,
    runtime: null,
    genres: movie?.genres ?? [],
    tmdbRating: null,
    tmdbVoteCount: 0,
    overview: null,
  };
}

async function fetchCardForMovie(
  movie: MovieRecord,
  requestOptions?: TmdbRequestOptions
): Promise<TmdbCardEnrichment> {
  if (movie.tmdbId === null) {
    return toUnavailableCard(movie.movieId, movie, "missing_tmdb_id");
  }

  // Reuse full details cache if already populated
  const cachedFull = getCachedValue<TmdbMovieEnrichment | null>(
    `tmdb:details:${movie.tmdbId}`
  );
  if (cachedFull.found) {
    return cachedFull.value
      ? toCardFromFullDetails(movie, cachedFull.value)
      : toUnavailableCard(movie.movieId, movie, "not_found");
  }

  const cachedCard = getCachedValue<Omit<TmdbCardEnrichment, "movieId"> | null>(
    `tmdb:card:${movie.tmdbId}`
  );
  if (cachedCard.found) {
    return cachedCard.value
      ? { ...cachedCard.value, movieId: movie.movieId }
      : toUnavailableCard(movie.movieId, movie, "not_found");
  }

  try {
    const cardPayload = await getOrDedupeCached<Omit<
      TmdbCardEnrichment,
      "movieId"
    > | null>(
      `tmdb:card:${movie.tmdbId}`,
      TMDB_CACHE_TTL.MOVIE_METADATA_MS,
      async () => {
        try {
          const raw = await tmdbFetchJson<TmdbApiMovieDetailsResponse>(
            `/movie/${movie.tmdbId}?language=en-US`,
            requestOptions
          );
          const posterPath = sanitizeTmdbImagePath(raw.poster_path);
          const backdropPath = sanitizeTmdbImagePath(raw.backdrop_path);
          setCachedValue(
            `tmdb:images:${movie.tmdbId}`,
            { posterPath, backdropPath },
            TMDB_CACHE_TTL.IMAGE_PATHS_MS
          );
          return {
            tmdbId: raw.id,
            status: "ok" as const,
            title: raw.title,
            posterPath,
            posterUrl: buildPosterUrl(posterPath, "w500"),
            backdropPath,
            backdropUrl: buildBackdropUrl(backdropPath, "w1280"),
            releaseDate: raw.release_date?.trim() || null,
            runtime:
              typeof raw.runtime === "number" && raw.runtime > 0
                ? raw.runtime
                : null,
            genres: (raw.genres ?? [])
              .map((g) => normalizeTmdbGenreName(g.name))
              .filter(Boolean),
            tmdbRating:
              typeof raw.vote_average === "number" && raw.vote_average > 0
                ? Number(raw.vote_average.toFixed(1))
                : null,
            tmdbVoteCount:
              typeof raw.vote_count === "number" && raw.vote_count >= 0
                ? raw.vote_count
                : 0,
            overview: raw.overview?.trim() || null,
          };
        } catch (error) {
          if (error instanceof TmdbClientError && error.status === 404) {
            return null;
          }
          throw error;
        }
      },
      { negativeTtlMs: TMDB_CACHE_TTL.NEGATIVE_MS }
    );

    return cardPayload
      ? { ...cardPayload, movieId: movie.movieId }
      : toUnavailableCard(movie.movieId, movie, "not_found");
  } catch {
    return toUnavailableCard(movie.movieId, movie, "unavailable");
  }
}

export async function enrichMoviesBatch(
  movieIds: number[],
  options?: {
    concurrency?: number;
    requestOptions?: TmdbRequestOptions;
  }
): Promise<TmdbCardEnrichment[]> {
  if (movieIds.length === 0) {
    return [];
  }

  const concurrency = Math.min(
    Math.max(1, options?.concurrency ?? DEFAULT_CONCURRENCY),
    10
  );

  // Deduplicate unique MovieLens IDs before fetching upstream
  const uniqueIds: number[] = [];
  const seen = new Set<number>();
  for (const id of movieIds) {
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  const resultsById = new Map<number, TmdbCardEnrichment>();
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < uniqueIds.length) {
      const idx = cursor;
      cursor += 1;
      const movieId = uniqueIds[idx]!;
      let movie = getMovieById(movieId);
      if (!movie) {
        const decodedTmdb = decodeTmdbMovieId(movieId);
        if (decodedTmdb !== null) {
          movie = {
            movieId,
            title: `Movie #${decodedTmdb}`,
            cleanTitle: `Movie #${decodedTmdb}`,
            year: null,
            genres: [],
            genresStr: "",
            tagsText: "",
            voteCount: 0,
            voteAverage: 0,
            weightedRating: 0,
            imdbId: null,
            tmdbId: decodedTmdb,
          };
        }
      }
      if (!movie) {
        resultsById.set(movieId, toUnavailableCard(movieId, null, "not_found"));
        continue;
      }
      const card = await fetchCardForMovie(movie, options?.requestOptions);
      resultsById.set(movieId, card);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, uniqueIds.length) },
    () => worker()
  );
  await Promise.all(workers);

  // Preserve exact input ordering
  return movieIds.map(
    (id) => resultsById.get(id) ?? toUnavailableCard(id, null, "not_found")
  );
}
