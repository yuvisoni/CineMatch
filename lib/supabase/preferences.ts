import type { SupabaseClient } from "@supabase/supabase-js";
import type { DisplayMovie } from "../../components/home/types";
import { getMovieById } from "../ml";
import { resolveMoviesBatchAsync } from "../tmdb/hybrid-catalog";
import { decodeTmdbMovieId, isTmdbCanonicalId } from "../tmdb/identity";

const PAGE_SIZE = 1000;
const UPSERT_CHUNK_SIZE = 500;

export interface CloudLibraryPayload {
  watchlist: DisplayMovie[];
  favorites: DisplayMovie[];
  ratings: Record<number, number>;
  ratingTimestamps: Record<number, number>;
  watchlistTimestamps?: Record<number, number>;
  favoriteTimestamps?: Record<number, number>;
  stats: {
    watchlistCount: number;
    favoritesCount: number;
    ratingsCount: number;
  };
}

export interface GuestMigrationInput {
  watchlistIds: number[];
  favoriteIds: number[];
  ratings: Record<number, number>;
  overwriteExistingRatings?: boolean;
}

export interface GuestMigrationResult {
  mergedWatchlistCount: number;
  mergedFavoritesCount: number;
  mergedRatingsCount: number;
  skippedConflictingRatings: number;
  partialFailures: string[];
  library: CloudLibraryPayload;
}

interface WatchlistRow {
  movie_id: number;
  created_at?: string;
}

interface FavoriteRow {
  movie_id: number;
  created_at?: string;
}

interface RatingRow {
  movie_id: number;
  rating: number | string;
  created_at?: string;
  updated_at?: string;
}

export function sanitizeRatingValue(raw: unknown): number | null {
  const num = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
  if (!Number.isFinite(num) || num < 0.5 || num > 5.0) return null;
  return Math.min(5, Math.max(0.5, Math.round(num * 2) / 2));
}

export function sanitizeValidCatalogMovieId(raw: unknown): number | null {
  const id = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(id) || id < 1) return null;
  if (getMovieById(id) !== null || isTmdbCanonicalId(id)) {
    return id;
  }
  return null;
}

function buildDisplayMovieFromRecord(
  record: NonNullable<ReturnType<typeof getMovieById>>
): DisplayMovie {
  return {
    movieId: record.movieId,
    title: record.title,
    cleanTitle: record.cleanTitle,
    year: record.year,
    genres: record.genres,
    voteAverage: record.voteAverage,
    voteCount: record.voteCount,
    weightedRating: record.weightedRating,
    tmdbId: record.tmdbId,
    posterPath: null,
    backdropPath: null,
    tmdbRating: null,
    overview: null,
    runtime: null,
  };
}

function movieIdToFallbackDisplayMovie(movieId: number): DisplayMovie | null {
  const record = getMovieById(movieId);
  if (record) return buildDisplayMovieFromRecord(record);

  const decodedTmdb = decodeTmdbMovieId(movieId);
  if (decodedTmdb === null) return null;

  return {
    movieId,
    title: `TMDB Film #${decodedTmdb}`,
    cleanTitle: `TMDB Film #${decodedTmdb}`,
    year: null,
    genres: [],
    voteAverage: 0,
    voteCount: 0,
    weightedRating: 0,
    tmdbId: decodedTmdb,
    posterPath: null,
    backdropPath: null,
    tmdbRating: null,
    overview: null,
    runtime: null,
  };
}

async function fetchPaginatedRows<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;

  // Bounded pagination safeguard up to 50 pages (50,000 rows max)
  for (let page = 0; page < 50; page += 1) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      throw new Error(error.message);
    }
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return all;
}

export async function getCloudLibrary(
  supabase: SupabaseClient,
  userId: string
): Promise<CloudLibraryPayload> {
  const [watchlistRows, favoriteRows, ratingRows] = await Promise.all([
    fetchPaginatedRows<WatchlistRow>((from, to) =>
      supabase
        .from("watchlist")
        .select("movie_id, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
    fetchPaginatedRows<FavoriteRow>((from, to) =>
      supabase
        .from("favorites")
        .select("movie_id, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
    fetchPaginatedRows<RatingRow>((from, to) =>
      supabase
        .from("ratings")
        .select("movie_id, rating, created_at, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .range(from, to)
    ),
  ]);

  const uniqueWatchlistIds: number[] = [];
  const seenWatchlist = new Set<number>();
  const watchlistTimestamps: Record<number, number> = {};
  for (const row of watchlistRows) {
    if (seenWatchlist.has(row.movie_id)) continue;
    if (sanitizeValidCatalogMovieId(row.movie_id) === null) continue;
    seenWatchlist.add(row.movie_id);
    uniqueWatchlistIds.push(row.movie_id);
    if (row.created_at) {
      const ms = Date.parse(row.created_at);
      if (Number.isFinite(ms)) watchlistTimestamps[row.movie_id] = ms;
    }
  }

  const uniqueFavoriteIds: number[] = [];
  const seenFavorites = new Set<number>();
  const favoriteTimestamps: Record<number, number> = {};
  for (const row of favoriteRows) {
    if (seenFavorites.has(row.movie_id)) continue;
    if (sanitizeValidCatalogMovieId(row.movie_id) === null) continue;
    seenFavorites.add(row.movie_id);
    uniqueFavoriteIds.push(row.movie_id);
    if (row.created_at) {
      const ms = Date.parse(row.created_at);
      if (Number.isFinite(ms)) favoriteTimestamps[row.movie_id] = ms;
    }
  }

  const ratings: Record<number, number> = {};
  const ratingTimestamps: Record<number, number> = {};
  for (const row of ratingRows) {
    const val = sanitizeRatingValue(row.rating);
    if (val === null || sanitizeValidCatalogMovieId(row.movie_id) === null) {
      continue;
    }
    ratings[row.movie_id] = val;
    const rawDate = row.updated_at ?? row.created_at;
    if (rawDate) {
      const ms = Date.parse(rawDate);
      if (Number.isFinite(ms)) {
        ratingTimestamps[row.movie_id] = ms;
      }
    }
  }

  // Batch-resolve canonical MovieLens + TMDB metadata cleanly in parallel
  const allSavedMovieIds = Array.from(
    new Set([...uniqueWatchlistIds, ...uniqueFavoriteIds])
  );
  const resolvedRecords = await resolveMoviesBatchAsync(allSavedMovieIds, {
    concurrency: 5,
    requestOptions: { timeoutMs: 2500, maxRetries: 0 },
  });
  const displayById = new Map<number, DisplayMovie>();
  for (const rec of resolvedRecords) {
    displayById.set(rec.movieId, buildDisplayMovieFromRecord(rec));
  }

  const watchlist: DisplayMovie[] = uniqueWatchlistIds
    .map((id) => displayById.get(id) ?? movieIdToFallbackDisplayMovie(id))
    .filter((m): m is DisplayMovie => m !== null);

  const favorites: DisplayMovie[] = uniqueFavoriteIds
    .map((id) => displayById.get(id) ?? movieIdToFallbackDisplayMovie(id))
    .filter((m): m is DisplayMovie => m !== null);

  return {
    watchlist,
    favorites,
    ratings,
    ratingTimestamps,
    watchlistTimestamps,
    favoriteTimestamps,
    stats: {
      watchlistCount: watchlist.length,
      favoritesCount: favorites.length,
      ratingsCount: Object.keys(ratings).length,
    },
  };
}

export async function addCloudWatchlistMovie(
  supabase: SupabaseClient,
  userId: string,
  movieId: number
): Promise<void> {
  const { error } = await supabase
    .from("watchlist")
    .upsert(
      { user_id: userId, movie_id: movieId },
      { onConflict: "user_id,movie_id", ignoreDuplicates: true }
    );
  if (error) throw new Error(error.message);
}

export async function removeCloudWatchlistMovie(
  supabase: SupabaseClient,
  userId: string,
  movieId: number
): Promise<void> {
  const { error } = await supabase
    .from("watchlist")
    .delete()
    .eq("user_id", userId)
    .eq("movie_id", movieId);
  if (error) throw new Error(error.message);
}

export async function clearCloudWatchlist(
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from("watchlist")
    .delete()
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function addCloudFavoriteMovie(
  supabase: SupabaseClient,
  userId: string,
  movieId: number
): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .upsert(
      { user_id: userId, movie_id: movieId },
      { onConflict: "user_id,movie_id", ignoreDuplicates: true }
    );
  if (error) throw new Error(error.message);
}

export async function removeCloudFavoriteMovie(
  supabase: SupabaseClient,
  userId: string,
  movieId: number
): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("user_id", userId)
    .eq("movie_id", movieId);
  if (error) throw new Error(error.message);
}

export async function upsertCloudRating(
  supabase: SupabaseClient,
  userId: string,
  movieId: number,
  rating: number
): Promise<void> {
  const clean = sanitizeRatingValue(rating);
  if (clean === null) {
    throw new Error("Rating must be between 0.5 and 5.0 in 0.5 increments.");
  }
  const { error } = await supabase
    .from("ratings")
    .upsert(
      {
        user_id: userId,
        movie_id: movieId,
        rating: clean,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,movie_id" }
    );
  if (error) throw new Error(error.message);
}

export async function removeCloudRating(
  supabase: SupabaseClient,
  userId: string,
  movieId: number
): Promise<void> {
  const { error } = await supabase
    .from("ratings")
    .delete()
    .eq("user_id", userId)
    .eq("movie_id", movieId);
  if (error) throw new Error(error.message);
}

export async function clearCloudRatings(
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from("ratings")
    .delete()
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function mergeGuestPreferencesToCloud(
  supabase: SupabaseClient,
  userId: string,
  input: GuestMigrationInput
): Promise<GuestMigrationResult> {
  const uniqueWatchlistIds = Array.from(
    new Set(
      input.watchlistIds
        .map((id) => sanitizeValidCatalogMovieId(id))
        .filter((id): id is number => id !== null)
    )
  ).slice(0, 2000);

  const uniqueFavoriteIds = Array.from(
    new Set(
      input.favoriteIds
        .map((id) => sanitizeValidCatalogMovieId(id))
        .filter((id): id is number => id !== null)
    )
  ).slice(0, 2000);

  const sanitizedRatings: Array<{ movie_id: number; rating: number }> = [];
  for (const [k, v] of Object.entries(input.ratings)) {
    const mid = sanitizeValidCatalogMovieId(Number(k));
    const r = sanitizeRatingValue(v);
    if (mid !== null && r !== null) {
      sanitizedRatings.push({ movie_id: mid, rating: r });
    }
    if (sanitizedRatings.length >= 2000) break;
  }

  const partialFailures: string[] = [];
  let mergedWatchlistCount = 0;
  let mergedFavoritesCount = 0;
  let mergedRatingsCount = 0;
  let skippedConflictingRatings = 0;

  // 1. Merge watchlist without duplicates
  for (let i = 0; i < uniqueWatchlistIds.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = uniqueWatchlistIds.slice(i, i + UPSERT_CHUNK_SIZE).map((mid) => ({
      user_id: userId,
      movie_id: mid,
    }));
    const { error } = await supabase
      .from("watchlist")
      .upsert(chunk, { onConflict: "user_id,movie_id", ignoreDuplicates: true });
    if (error) {
      partialFailures.push("watchlist");
    } else {
      mergedWatchlistCount += chunk.length;
    }
  }

  // 2. Merge favourites without duplicates
  for (let i = 0; i < uniqueFavoriteIds.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = uniqueFavoriteIds.slice(i, i + UPSERT_CHUNK_SIZE).map((mid) => ({
      user_id: userId,
      movie_id: mid,
    }));
    const { error } = await supabase
      .from("favorites")
      .upsert(chunk, { onConflict: "user_id,movie_id", ignoreDuplicates: true });
    if (error) {
      partialFailures.push("favorites");
    } else {
      mergedFavoritesCount += chunk.length;
    }
  }

  // 3. Merge ratings while preserving existing cloud ratings on conflicts unless explicit overwrite
  if (sanitizedRatings.length > 0) {
    try {
      const existingRatings = await fetchPaginatedRows<{ movie_id: number }>((from, to) =>
        supabase
          .from("ratings")
          .select("movie_id")
          .eq("user_id", userId)
          .range(from, to)
      );
      const existingSet = new Set(existingRatings.map((r) => r.movie_id));

      const toWrite: Array<{
        user_id: string;
        movie_id: number;
        rating: number;
        updated_at: string;
      }> = [];
      const nowIso = new Date().toISOString();

      for (const item of sanitizedRatings) {
        if (existingSet.has(item.movie_id) && !input.overwriteExistingRatings) {
          skippedConflictingRatings += 1;
          continue;
        }
        toWrite.push({
          user_id: userId,
          movie_id: item.movie_id,
          rating: item.rating,
          updated_at: nowIso,
        });
      }

      for (let i = 0; i < toWrite.length; i += UPSERT_CHUNK_SIZE) {
        const chunk = toWrite.slice(i, i + UPSERT_CHUNK_SIZE);
        const { error } = await supabase
          .from("ratings")
          .upsert(chunk, { onConflict: "user_id,movie_id" });
        if (error) {
          partialFailures.push("ratings");
        } else {
          mergedRatingsCount += chunk.length;
        }
      }
    } catch {
      partialFailures.push("ratings");
    }
  }

  const library = await getCloudLibrary(supabase, userId);

  return {
    mergedWatchlistCount,
    mergedFavoritesCount,
    mergedRatingsCount,
    skippedConflictingRatings,
    partialFailures: Array.from(new Set(partialFailures)),
    library,
  };
}
