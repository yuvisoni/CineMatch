import { getMovieById } from "../ml";
import type {
  MovieRecord,
  TmdbAvailabilityStatus,
  TmdbBackdropImage,
  TmdbCardEnrichment,
  TmdbCastMember,
  TmdbMovieCrew,
  TmdbMovieEnrichment,
  TmdbTrailer,
} from "@/types";
import {
  getCachedValue,
  getOrDedupeCached,
  setCachedValue,
  TMDB_CACHE_TTL,
} from "./cache";
import { TmdbClientError, tmdbFetchJson } from "./client";
import { normalizeTmdbGenreName } from "./genres";
import { decodeTmdbMovieId } from "./identity";
import { buildBackdropUrl, buildPosterUrl, buildProfileUrl, sanitizeTmdbImagePath } from "./images";
import type {
  TmdbApiCrewMember,
  TmdbApiImagesResponse,
  TmdbApiMovieDetailsResponse,
  TmdbApiVideo,
  TmdbRequestOptions,
} from "./types";

const SAFE_YOUTUBE_KEY_REGEX = /^[A-Za-z0-9_-]{6,20}$/;

export interface ResolvedTmdbCredits {
  director: string | null;
  crew?: TmdbMovieCrew;
  cast: TmdbCastMember[];
}

export interface ResolvedTmdbTrailers {
  primaryTrailer: TmdbTrailer | null;
  trailers: TmdbTrailer[];
}

interface ParsedFullMoviePayload {
  details: TmdbMovieEnrichment;
  credits: ResolvedTmdbCredits;
  trailers: ResolvedTmdbTrailers;
  keywords: string[];
  imdbId: string | null;
}

function getTrailerPriority(video: TmdbApiVideo): number | null {
  if (video.site !== "YouTube") return null;
  if (!SAFE_YOUTUBE_KEY_REGEX.test(video.key?.trim() ?? "")) return null;
  const official = Boolean(video.official);
  if (video.type === "Trailer" && official) return 1;
  if (video.type === "Trailer" && !official) return 2;
  if (video.type === "Teaser" && official) return 3;
  return null;
}

export function selectPrioritizedTrailers(
  rawVideos: TmdbApiVideo[] | undefined
): ResolvedTmdbTrailers {
  if (!rawVideos || rawVideos.length === 0) {
    return { primaryTrailer: null, trailers: [] };
  }

  const ranked: Array<{ priority: number; trailer: TmdbTrailer }> = [];
  const seenKeys = new Set<string>();

  for (const video of rawVideos) {
    const priority = getTrailerPriority(video);
    if (priority === null) continue;
    const key = video.key.trim();
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    ranked.push({
      priority,
      trailer: {
        id: video.id,
        key,
        name: video.name,
        site: "YouTube",
        type: video.type as "Trailer" | "Teaser",
        official: Boolean(video.official),
        publishedAt: video.published_at ?? null,
        embedUrl: `https://www.youtube-nocookie.com/embed/${key}?autoplay=1&rel=0`,
        watchUrl: `https://www.youtube.com/watch?v=${key}`,
      },
    });
  }

  ranked.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const dateA = a.trailer.publishedAt ?? "";
    const dateB = b.trailer.publishedAt ?? "";
    return dateB.localeCompare(dateA);
  });

  const trailers = ranked.map((r) => r.trailer);
  return {
    primaryTrailer: trailers[0] ?? null,
    trailers,
  };
}

function collectCrewNames(
  crewList: TmdbApiCrewMember[] | undefined,
  predicate: (member: TmdbApiCrewMember) => boolean,
  limit = 6
): string[] {
  if (!crewList || crewList.length === 0) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const member of crewList) {
    if (!predicate(member)) continue;
    const name = member.name?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
    if (names.length >= limit) break;
  }
  return names;
}

function parseFullMovieResponse(
  raw: TmdbApiMovieDetailsResponse
): ParsedFullMoviePayload {
  const posterPath = sanitizeTmdbImagePath(raw.poster_path);
  const backdropPath = sanitizeTmdbImagePath(raw.backdrop_path);

  const rawCrew = raw.credits?.crew ?? [];
  const directors = collectCrewNames(rawCrew, (m) => m.job === "Director", 4);
  const writers = collectCrewNames(
    rawCrew,
    (m) =>
      m.job === "Screenplay" ||
      m.job === "Writer" ||
      m.job === "Story" ||
      m.department === "Writing",
    5
  );
  const producers = collectCrewNames(
    rawCrew,
    (m) => m.job === "Producer" || m.job === "Executive Producer",
    5
  );
  const cinematographers = collectCrewNames(
    rawCrew,
    (m) => m.job === "Director of Photography",
    3
  );
  const composers = collectCrewNames(
    rawCrew,
    (m) => m.job === "Original Music Composer" || m.job === "Music",
    3
  );

  const director = directors[0] ?? null;

  const details: TmdbMovieEnrichment = {
    tmdbId: raw.id,
    title: raw.title,
    originalTitle: raw.original_title?.trim() || raw.title,
    posterPath,
    posterUrl: buildPosterUrl(posterPath, "w500"),
    backdropPath,
    backdropUrl: buildBackdropUrl(backdropPath, "w1280"),
    overview: raw.overview?.trim() || null,
    tagline: raw.tagline?.trim() || null,
    releaseDate: raw.release_date?.trim() || null,
    runtime:
      typeof raw.runtime === "number" && raw.runtime > 0 ? raw.runtime : null,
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
    originalLanguage: raw.original_language?.trim() || null,
    productionCompanies: (raw.production_companies ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      originCountry: c.origin_country?.trim() || null,
    })),
    director,
    budget:
      typeof raw.budget === "number" && raw.budget > 0 ? raw.budget : null,
    revenue:
      typeof raw.revenue === "number" && raw.revenue > 0 ? raw.revenue : null,
    status: raw.status?.trim() || null,
    productionCountries: (raw.production_countries ?? [])
      .filter((c) => Boolean(c.name?.trim()))
      .map((c) => ({
        iso31661: c.iso_3166_1,
        name: c.name.trim(),
      })),
    spokenLanguages: (raw.spoken_languages ?? [])
      .filter((l) => Boolean((l.english_name || l.name)?.trim()))
      .map((l) => ({
        iso6391: l.iso_639_1,
        englishName: (l.english_name || l.name).trim(),
        name: l.name?.trim() || (l.english_name || "").trim(),
      })),
  };

  const cast: TmdbCastMember[] = [...(raw.credits?.cast ?? [])]
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
    .slice(0, 20)
    .map((member, index) => {
      const profilePath = sanitizeTmdbImagePath(member.profile_path);
      return {
        id: member.id,
        name: member.name,
        character: member.character?.trim() || "",
        profilePath,
        profileUrl: buildProfileUrl(profilePath, "w185"),
        order: member.order ?? index,
      };
    });

  const trailers = selectPrioritizedTrailers(raw.videos?.results);
  const keywords = (raw.keywords?.keywords ?? [])
    .map((k) => k.name?.trim())
    .filter((n): n is string => Boolean(n))
    .slice(0, 20);
  const imdbId = raw.imdb_id?.trim() || null;

  return {
    details,
    credits: {
      director,
      crew: {
        directors,
        writers,
        producers,
        cinematographers,
        composers,
      },
      cast,
    },
    trailers,
    keywords,
    imdbId,
  };
}

function buildMovieRecordFromTmdbDetails(
  movieId: number,
  details: TmdbMovieEnrichment,
  keywords: string[] = [],
  imdbId: string | null = null
): MovieRecord {
  const yearMatch = details.releaseDate?.match(/^(\d{4})/);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const rating5 =
    details.tmdbRating !== null
      ? Number((details.tmdbRating / 2).toFixed(2))
      : 0;
  const genres = details.genres.length > 0 ? details.genres : ["Drama"];
  return {
    movieId,
    title: year ? `${details.title} (${year})` : details.title,
    cleanTitle: details.title,
    year,
    genres,
    genresStr: genres.join(" | "),
    tagsText: keywords.join(" "),
    voteCount: details.tmdbVoteCount,
    voteAverage: rating5,
    weightedRating: rating5,
    imdbId,
    tmdbId: details.tmdbId,
  };
}

function resolveTargetMovieIdentity(movieId: number): {
  exists: boolean;
  movie: MovieRecord | null;
  isCanonicalTmdb: boolean;
} {
  const local = getMovieById(movieId);
  if (local) {
    return { exists: true, movie: local, isCanonicalTmdb: false };
  }
  const tmdbId = decodeTmdbMovieId(movieId);
  if (tmdbId === null) {
    return { exists: false, movie: null, isCanonicalTmdb: false };
  }

  // Build synthetic base MovieRecord from cached card/details if available
  const cachedFull = getCachedValue<TmdbMovieEnrichment | null>(
    `tmdb:details:${tmdbId}`
  );
  if (cachedFull.found && cachedFull.value) {
    const cachedKw = getCachedValue<string[]>(`tmdb:keywords:${tmdbId}`);
    const cachedImdb = getCachedValue<string | null>(`tmdb:imdb:${tmdbId}`);
    return {
      exists: true,
      movie: buildMovieRecordFromTmdbDetails(
        movieId,
        cachedFull.value,
        cachedKw.found ? cachedKw.value : [],
        cachedImdb.found ? cachedImdb.value : null
      ),
      isCanonicalTmdb: true,
    };
  }

  const cachedCard = getCachedValue<Omit<TmdbCardEnrichment, "movieId"> | null>(
    `tmdb:card:${tmdbId}`
  );
  if (cachedCard.found && cachedCard.value) {
    const card = cachedCard.value;
    const yearMatch = card.releaseDate?.match(/^(\d{4})/);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    const rating5 =
      card.tmdbRating !== null ? Number((card.tmdbRating / 2).toFixed(2)) : 0;
    const genres = card.genres.length > 0 ? card.genres : ["Drama"];
    return {
      exists: true,
      movie: {
        movieId,
        title: year ? `${card.title} (${year})` : card.title,
        cleanTitle: card.title,
        year,
        genres,
        genresStr: genres.join(" | "),
        tagsText: "",
        voteCount: card.tmdbVoteCount,
        voteAverage: rating5,
        weightedRating: rating5,
        imdbId: null,
        tmdbId,
      },
      isCanonicalTmdb: true,
    };
  }

  return {
    exists: true,
    movie: {
      movieId,
      title: `Movie #${tmdbId}`,
      cleanTitle: `Movie #${tmdbId}`,
      year: null,
      genres: [],
      genresStr: "",
      tagsText: "",
      voteCount: 0,
      voteAverage: 0,
      weightedRating: 0,
      imdbId: null,
      tmdbId,
    },
    isCanonicalTmdb: true,
  };
}

export function getCachedMovieKeywords(tmdbId: number): string[] {
  const cached = getCachedValue<string[]>(`tmdb:keywords:${tmdbId}`);
  return cached.found && Array.isArray(cached.value) ? cached.value : [];
}

async function fetchAndPopulateFullMovie(
  tmdbId: number,
  options?: TmdbRequestOptions
): Promise<ParsedFullMoviePayload | null> {
  return getOrDedupeCached<ParsedFullMoviePayload | null>(
    `tmdb:full:${tmdbId}`,
    TMDB_CACHE_TTL.MOVIE_METADATA_MS,
    async () => {
      try {
        const raw = await tmdbFetchJson<TmdbApiMovieDetailsResponse>(
          `/movie/${tmdbId}?append_to_response=credits,videos,keywords&language=en-US`,
          options
        );
        const parsed = parseFullMovieResponse(raw);
        setCachedValue(
          `tmdb:details:${tmdbId}`,
          parsed.details,
          TMDB_CACHE_TTL.MOVIE_METADATA_MS
        );
        setCachedValue(
          `tmdb:cast:${tmdbId}`,
          parsed.credits,
          TMDB_CACHE_TTL.CAST_CREDITS_MS
        );
        setCachedValue(
          `tmdb:trailers:${tmdbId}`,
          parsed.trailers,
          TMDB_CACHE_TTL.TRAILERS_MS
        );
        setCachedValue(
          `tmdb:keywords:${tmdbId}`,
          parsed.keywords,
          TMDB_CACHE_TTL.MOVIE_METADATA_MS
        );
        setCachedValue(
          `tmdb:imdb:${tmdbId}`,
          parsed.imdbId,
          TMDB_CACHE_TTL.MOVIE_METADATA_MS
        );
        setCachedValue(
          `tmdb:images:${tmdbId}`,
          {
            posterPath: parsed.details.posterPath,
            backdropPath: parsed.details.backdropPath,
          },
          TMDB_CACHE_TTL.IMAGE_PATHS_MS
        );
        return parsed;
      } catch (error) {
        if (error instanceof TmdbClientError && error.status === 404) {
          setCachedValue(
            `tmdb:details:${tmdbId}`,
            null,
            TMDB_CACHE_TTL.NEGATIVE_MS
          );
          setCachedValue(
            `tmdb:cast:${tmdbId}`,
            null,
            TMDB_CACHE_TTL.NEGATIVE_MS
          );
          setCachedValue(
            `tmdb:trailers:${tmdbId}`,
            null,
            TMDB_CACHE_TTL.NEGATIVE_MS
          );
          return null;
        }
        throw error;
      }
    },
    { negativeTtlMs: TMDB_CACHE_TTL.NEGATIVE_MS }
  );
}

export async function getMovieTmdbDetailsByMovieId(
  movieId: number,
  options?: TmdbRequestOptions
): Promise<
  | { exists: false }
  | {
      exists: true;
      movie: MovieRecord;
      tmdbStatus: TmdbAvailabilityStatus;
      tmdb: TmdbMovieEnrichment | null;
    }
> {
  const target = resolveTargetMovieIdentity(movieId);
  if (!target.exists || !target.movie) {
    return { exists: false };
  }
  const movie = target.movie;
  if (movie.tmdbId === null) {
    return {
      exists: true,
      movie,
      tmdbStatus: "missing_tmdb_id",
      tmdb: null,
    };
  }

  const cached = getCachedValue<TmdbMovieEnrichment | null>(
    `tmdb:details:${movie.tmdbId}`
  );
  if (cached.found) {
    if (!cached.value && target.isCanonicalTmdb) {
      return { exists: false };
    }
    const resolvedMovie =
      cached.value && target.isCanonicalTmdb
        ? buildMovieRecordFromTmdbDetails(
            movieId,
            cached.value,
            getCachedMovieKeywords(movie.tmdbId)
          )
        : movie;
    return {
      exists: true,
      movie: resolvedMovie,
      tmdbStatus: cached.value ? "ok" : "not_found",
      tmdb: cached.value,
    };
  }

  try {
    const parsed = await fetchAndPopulateFullMovie(movie.tmdbId, options);
    if (!parsed) {
      if (target.isCanonicalTmdb) {
        return { exists: false };
      }
      return {
        exists: true,
        movie,
        tmdbStatus: "not_found",
        tmdb: null,
      };
    }
    const resolvedMovie = target.isCanonicalTmdb
      ? buildMovieRecordFromTmdbDetails(
          movieId,
          parsed.details,
          parsed.keywords,
          parsed.imdbId
        )
      : movie;
    return {
      exists: true,
      movie: resolvedMovie,
      tmdbStatus: "ok",
      tmdb: parsed.details,
    };
  } catch {
    return {
      exists: true,
      movie,
      tmdbStatus: "unavailable",
      tmdb: null,
    };
  }
}

export async function getMovieTmdbCastByMovieId(
  movieId: number,
  options?: TmdbRequestOptions
): Promise<
  | { exists: false }
  | {
      exists: true;
      movieId: number;
      tmdbId: number | null;
      tmdbStatus: TmdbAvailabilityStatus;
      director: string | null;
      crew?: TmdbMovieCrew;
      cast: TmdbCastMember[];
    }
> {
  const target = resolveTargetMovieIdentity(movieId);
  if (!target.exists || !target.movie) {
    return { exists: false };
  }
  const movie = target.movie;
  if (movie.tmdbId === null) {
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: null,
      tmdbStatus: "missing_tmdb_id",
      director: null,
      crew: undefined,
      cast: [],
    };
  }

  const cached = getCachedValue<ResolvedTmdbCredits | null>(
    `tmdb:cast:${movie.tmdbId}`
  );
  if (cached.found) {
    if (!cached.value && target.isCanonicalTmdb) {
      return { exists: false };
    }
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: cached.value ? "ok" : "not_found",
      director: cached.value?.director ?? null,
      crew: cached.value?.crew,
      cast: cached.value?.cast ?? [],
    };
  }

  try {
    const parsed = await fetchAndPopulateFullMovie(movie.tmdbId, options);
    if (!parsed) {
      if (target.isCanonicalTmdb) {
        return { exists: false };
      }
      return {
        exists: true,
        movieId: movie.movieId,
        tmdbId: movie.tmdbId,
        tmdbStatus: "not_found",
        director: null,
        crew: undefined,
        cast: [],
      };
    }
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: "ok",
      director: parsed.credits.director,
      crew: parsed.credits.crew,
      cast: parsed.credits.cast,
    };
  } catch {
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: "unavailable",
      director: null,
      crew: undefined,
      cast: [],
    };
  }
}

export async function getMovieTmdbTrailersByMovieId(
  movieId: number,
  options?: TmdbRequestOptions
): Promise<
  | { exists: false }
  | {
      exists: true;
      movieId: number;
      tmdbId: number | null;
      tmdbStatus: TmdbAvailabilityStatus;
      primaryTrailer: TmdbTrailer | null;
      trailers: TmdbTrailer[];
    }
> {
  const target = resolveTargetMovieIdentity(movieId);
  if (!target.exists || !target.movie) {
    return { exists: false };
  }
  const movie = target.movie;
  if (movie.tmdbId === null) {
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: null,
      tmdbStatus: "missing_tmdb_id",
      primaryTrailer: null,
      trailers: [],
    };
  }

  const cached = getCachedValue<ResolvedTmdbTrailers | null>(
    `tmdb:trailers:${movie.tmdbId}`
  );
  if (cached.found) {
    if (!cached.value && target.isCanonicalTmdb) {
      return { exists: false };
    }
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: cached.value ? "ok" : "not_found",
      primaryTrailer: cached.value?.primaryTrailer ?? null,
      trailers: cached.value?.trailers ?? [],
    };
  }

  try {
    const parsed = await fetchAndPopulateFullMovie(movie.tmdbId, options);
    if (!parsed) {
      if (target.isCanonicalTmdb) {
        return { exists: false };
      }
      return {
        exists: true,
        movieId: movie.movieId,
        tmdbId: movie.tmdbId,
        tmdbStatus: "not_found",
        primaryTrailer: null,
        trailers: [],
      };
    }
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: "ok",
      primaryTrailer: parsed.trailers.primaryTrailer,
      trailers: parsed.trailers.trailers,
    };
  } catch {
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: "unavailable",
      primaryTrailer: null,
      trailers: [],
    };
  }
}

export async function getMovieTmdbFullPageDataByMovieId(
  movieId: number,
  options?: TmdbRequestOptions
): Promise<
  | { exists: false }
  | {
      exists: true;
      movie: MovieRecord;
      tmdbStatus: TmdbAvailabilityStatus;
      details: TmdbMovieEnrichment | null;
      credits: ResolvedTmdbCredits | null;
      trailers: ResolvedTmdbTrailers;
    }
> {
  const target = resolveTargetMovieIdentity(movieId);
  if (!target.exists || !target.movie) {
    return { exists: false };
  }
  const movie = target.movie;
  if (movie.tmdbId === null) {
    return {
      exists: true,
      movie,
      tmdbStatus: "missing_tmdb_id",
      details: null,
      credits: null,
      trailers: { primaryTrailer: null, trailers: [] },
    };
  }

  const cachedDetails = getCachedValue<TmdbMovieEnrichment | null>(
    `tmdb:details:${movie.tmdbId}`
  );
  const cachedCast = getCachedValue<ResolvedTmdbCredits | null>(
    `tmdb:cast:${movie.tmdbId}`
  );
  const cachedTrailers = getCachedValue<ResolvedTmdbTrailers | null>(
    `tmdb:trailers:${movie.tmdbId}`
  );

  if (cachedDetails.found && cachedCast.found && cachedTrailers.found) {
    if (!cachedDetails.value && target.isCanonicalTmdb) {
      return { exists: false };
    }
    const resolvedMovie =
      cachedDetails.value && target.isCanonicalTmdb
        ? buildMovieRecordFromTmdbDetails(
            movieId,
            cachedDetails.value,
            getCachedMovieKeywords(movie.tmdbId)
          )
        : movie;
    return {
      exists: true,
      movie: resolvedMovie,
      tmdbStatus: cachedDetails.value ? "ok" : "not_found",
      details: cachedDetails.value,
      credits: cachedCast.value,
      trailers: cachedTrailers.value ?? { primaryTrailer: null, trailers: [] },
    };
  }

  try {
    const parsed = await fetchAndPopulateFullMovie(movie.tmdbId, options);
    if (!parsed) {
      if (target.isCanonicalTmdb) {
        return { exists: false };
      }
      return {
        exists: true,
        movie,
        tmdbStatus: "not_found",
        details: null,
        credits: null,
        trailers: { primaryTrailer: null, trailers: [] },
      };
    }
    const resolvedMovie = target.isCanonicalTmdb
      ? buildMovieRecordFromTmdbDetails(
          movieId,
          parsed.details,
          parsed.keywords,
          parsed.imdbId
        )
      : movie;
    return {
      exists: true,
      movie: resolvedMovie,
      tmdbStatus: "ok",
      details: parsed.details,
      credits: parsed.credits,
      trailers: parsed.trailers,
    };
  } catch {
    return {
      exists: true,
      movie,
      tmdbStatus: "unavailable",
      details: null,
      credits: null,
      trailers: { primaryTrailer: null, trailers: [] },
    };
  }
}

export async function getMovieTmdbImagesByMovieId(
  movieId: number,
  options?: TmdbRequestOptions
): Promise<
  | { exists: false }
  | {
      exists: true;
      movieId: number;
      tmdbId: number | null;
      tmdbStatus: TmdbAvailabilityStatus;
      backdrops: TmdbBackdropImage[];
    }
> {
  const target = resolveTargetMovieIdentity(movieId);
  if (!target.exists || !target.movie) {
    return { exists: false };
  }
  const movie = target.movie;
  if (movie.tmdbId === null) {
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: null,
      tmdbStatus: "missing_tmdb_id",
      backdrops: [],
    };
  }

  try {
    const backdrops = await getOrDedupeCached<TmdbBackdropImage[] | null>(
      `tmdb:gallery-backdrops:${movie.tmdbId}`,
      TMDB_CACHE_TTL.IMAGE_PATHS_MS,
      async () => {
        try {
          const raw = await tmdbFetchJson<TmdbApiImagesResponse>(
            `/movie/${movie.tmdbId}/images?include_image_language=en,null`,
            options
          );
          const list: TmdbBackdropImage[] = [];
          const seen = new Set<string>();
          for (const item of raw.backdrops ?? []) {
            const safePath = sanitizeTmdbImagePath(item.file_path);
            if (!safePath || seen.has(safePath)) continue;
            seen.add(safePath);
            const url = buildBackdropUrl(safePath, "w1280");
            if (!url) continue;
            list.push({
              filePath: safePath,
              url,
              width: typeof item.width === "number" && item.width > 0 ? item.width : 1280,
              height: typeof item.height === "number" && item.height > 0 ? item.height : 720,
              aspectRatio:
                typeof item.aspect_ratio === "number" && item.aspect_ratio > 0
                  ? item.aspect_ratio
                  : 1.778,
            });
            if (list.length >= 12) break;
          }
          return list;
        } catch (err) {
          if (err instanceof TmdbClientError && err.status === 404) {
            return null;
          }
          throw err;
        }
      },
      { negativeTtlMs: TMDB_CACHE_TTL.NEGATIVE_MS }
    );

    if (backdrops === null) {
      return {
        exists: true,
        movieId: movie.movieId,
        tmdbId: movie.tmdbId,
        tmdbStatus: "not_found",
        backdrops: [],
      };
    }

    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: "ok",
      backdrops,
    };
  } catch {
    return {
      exists: true,
      movieId: movie.movieId,
      tmdbId: movie.tmdbId,
      tmdbStatus: "unavailable",
      backdrops: [],
    };
  }
}
