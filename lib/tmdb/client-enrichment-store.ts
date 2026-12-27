"use client";

import { useEffect, useMemo, useState, type RefObject } from "react";
import { mergeDisplayWithCard, type DisplayMovie } from "../../components/home/types";
import type {
  TmdbAvailabilityStatus,
  TmdbCardEnrichment,
  TmdbMovieEnrichment,
} from "@/types";

export type ClientEnrichmentStatus =
  | "idle"
  | "loading"
  | "ok"
  | "missing_tmdb_id"
  | "not_found"
  | "unavailable";

export interface EnrichmentRecord {
  movieId: number;
  status: ClientEnrichmentStatus;
  data: TmdbCardEnrichment | null;
  attempts: number;
  lastUpdatedAt: number;
}

const MAX_BATCH_SIZE = 50;
const MAX_TRANSIENT_ATTEMPTS = 2;
const MAX_CONCURRENT_BATCHES = 2;

type Listener = () => void;

const storeState = {
  records: new Map<number, EnrichmentRecord>(),
  inFlight: new Map<number, Promise<void>>(),
  listeners: new Set<Listener>(),
  activeBatchCount: 0,
  batchWaitQueue: [] as Array<() => void>,
};

function notifyListeners(): void {
  for (const listener of storeState.listeners) {
    listener();
  }
}

function mergeSafeCard(
  existing: TmdbCardEnrichment | null,
  incoming: TmdbCardEnrichment
): TmdbCardEnrichment {
  if (!existing) return incoming;
  // Never overwrite valid media/metadata with null from incomplete or failed payloads
  return {
    movieId: incoming.movieId,
    tmdbId: incoming.tmdbId ?? existing.tmdbId,
    status:
      existing.status === "ok" && incoming.status === "unavailable"
        ? "ok"
        : incoming.status,
    title: incoming.title || existing.title,
    posterPath: incoming.posterPath ?? existing.posterPath,
    posterUrl: incoming.posterUrl ?? existing.posterUrl,
    backdropPath: incoming.backdropPath ?? existing.backdropPath,
    backdropUrl: incoming.backdropUrl ?? existing.backdropUrl,
    releaseDate: incoming.releaseDate ?? existing.releaseDate,
    runtime: incoming.runtime ?? existing.runtime,
    genres: incoming.genres.length > 0 ? incoming.genres : existing.genres,
    tmdbRating: incoming.tmdbRating ?? existing.tmdbRating,
    tmdbVoteCount:
      incoming.tmdbVoteCount > 0 ? incoming.tmdbVoteCount : existing.tmdbVoteCount,
    overview: incoming.overview ?? existing.overview,
  };
}

function shouldFetchMovie(
  movieId: number,
  forceRetry: boolean
): boolean {
  if (!Number.isInteger(movieId) || movieId <= 0) return false;
  if (storeState.inFlight.has(movieId)) return false;

  const rec = storeState.records.get(movieId);
  if (!rec) return true;
  if (rec.status === "idle") return true;
  if (rec.status === "loading") return false;
  if (
    rec.status === "ok" ||
    rec.status === "missing_tmdb_id" ||
    rec.status === "not_found"
  ) {
    return false;
  }
  // status === "unavailable"
  if (forceRetry) return true;
  return rec.attempts < MAX_TRANSIENT_ATTEMPTS;
}

async function acquireBatchSlot(): Promise<void> {
  if (storeState.activeBatchCount < MAX_CONCURRENT_BATCHES) {
    storeState.activeBatchCount += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    storeState.batchWaitQueue.push(() => {
      storeState.activeBatchCount += 1;
      resolve();
    });
  });
}

function releaseBatchSlot(): void {
  storeState.activeBatchCount = Math.max(0, storeState.activeBatchCount - 1);
  const next = storeState.batchWaitQueue.shift();
  if (next) next();
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface EnrichmentFetchDeps {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

export function seedEnrichedMovies(movies: DisplayMovie[]): void {
  let changed = false;

  for (const movie of movies) {
    if (movie.tmdbId === null) {
      const existing = storeState.records.get(movie.movieId);
      if (!existing) {
        storeState.records.set(movie.movieId, {
          movieId: movie.movieId,
          status: "missing_tmdb_id",
          data: null,
          attempts: 0,
          lastUpdatedAt: Date.now(),
        });
        changed = true;
      }
      continue;
    }

    if (movie.posterPath !== null || movie.overview !== null) {
      const existing = storeState.records.get(movie.movieId);
      const seededCard: TmdbCardEnrichment = {
        movieId: movie.movieId,
        tmdbId: movie.tmdbId,
        status: "ok",
        title: movie.cleanTitle,
        posterPath: movie.posterPath,
        posterUrl: movie.posterPath
          ? `https://image.tmdb.org/t/p/w500${movie.posterPath}`
          : null,
        backdropPath: movie.backdropPath,
        backdropUrl: movie.backdropPath
          ? `https://image.tmdb.org/t/p/w1280${movie.backdropPath}`
          : null,
        releaseDate: movie.year ? String(movie.year) : null,
        runtime: movie.runtime,
        genres: movie.genres,
        tmdbRating: movie.tmdbRating,
        tmdbVoteCount: 0,
        overview: movie.overview,
      };
      const merged = mergeSafeCard(existing?.data ?? null, seededCard);
      storeState.records.set(movie.movieId, {
        movieId: movie.movieId,
        status: "ok",
        data: merged,
        attempts: existing?.attempts ?? 1,
        lastUpdatedAt: Date.now(),
      });
      changed = true;
    }
  }

  if (changed) notifyListeners();
}

export function ingestDetailsEnrichment(
  movieId: number,
  tmdbStatus: TmdbAvailabilityStatus,
  tmdb: TmdbMovieEnrichment | null
): void {
  const existing = storeState.records.get(movieId);
  if (tmdb && tmdbStatus === "ok") {
    const card: TmdbCardEnrichment = {
      movieId,
      tmdbId: tmdb.tmdbId,
      status: "ok",
      title: tmdb.title,
      posterPath: tmdb.posterPath,
      posterUrl: tmdb.posterUrl,
      backdropPath: tmdb.backdropPath,
      backdropUrl: tmdb.backdropUrl,
      releaseDate: tmdb.releaseDate,
      runtime: tmdb.runtime,
      genres: tmdb.genres,
      tmdbRating: tmdb.tmdbRating,
      tmdbVoteCount: tmdb.tmdbVoteCount,
      overview: tmdb.overview,
    };
    storeState.records.set(movieId, {
      movieId,
      status: "ok",
      data: mergeSafeCard(existing?.data ?? null, card),
      attempts: (existing?.attempts ?? 0) + 1,
      lastUpdatedAt: Date.now(),
    });
    notifyListeners();
    return;
  }

  if (tmdbStatus === "missing_tmdb_id" || tmdbStatus === "not_found") {
    if (existing?.status !== "ok") {
      storeState.records.set(movieId, {
        movieId,
        status: tmdbStatus,
        data: existing?.data ?? null,
        attempts: (existing?.attempts ?? 0) + 1,
        lastUpdatedAt: Date.now(),
      });
      notifyListeners();
    }
  }
}

async function fetchBatchChunk(
  chunkIds: number[],
  deps?: EnrichmentFetchDeps
): Promise<void> {
  const fetchFn = deps?.fetchImpl ?? fetch;
  const sleepFn = deps?.sleepImpl ?? defaultSleep;

  await acquireBatchSlot();
  try {
    let remainingIds = [...chunkIds];

    for (let retryRound = 0; retryRound < MAX_TRANSIENT_ATTEMPTS; retryRound += 1) {
      if (remainingIds.length === 0) break;

      let response: Response;
      try {
        response = await fetchFn("/api/movies/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieIds: remainingIds }),
        });
      } catch {
        if (retryRound < MAX_TRANSIENT_ATTEMPTS - 1) {
          await sleepFn(350 * 2 ** retryRound);
          continue;
        }
        for (const id of remainingIds) {
          const prev = storeState.records.get(id);
          if (prev?.status !== "ok") {
            storeState.records.set(id, {
              movieId: id,
              status: "unavailable",
              data: prev?.data ?? null,
              attempts: (prev?.attempts ?? 0) + 1,
              lastUpdatedAt: Date.now(),
            });
          }
        }
        notifyListeners();
        return;
      }

      if (response.status === 429 || response.status >= 500) {
        if (retryRound < MAX_TRANSIENT_ATTEMPTS - 1) {
          const retryAfter = response.headers.get("retry-after");
          const waitMs =
            retryAfter && /^\d+$/.test(retryAfter.trim())
              ? Math.min(Number(retryAfter.trim()) * 1000, 5000)
              : 400 * 2 ** retryRound;
          await sleepFn(waitMs);
          continue;
        }
      }

      if (!response.ok) {
        for (const id of remainingIds) {
          const prev = storeState.records.get(id);
          if (prev?.status !== "ok") {
            storeState.records.set(id, {
              movieId: id,
              status: "unavailable",
              data: prev?.data ?? null,
              attempts: (prev?.attempts ?? 0) + 1,
              lastUpdatedAt: Date.now(),
            });
          }
        }
        notifyListeners();
        return;
      }

      const payload = (await response.json()) as {
        items?: TmdbCardEnrichment[];
      };
      const items = payload.items ?? [];
      const failedIds: number[] = [];

      for (const item of items) {
        const prev = storeState.records.get(item.movieId);
        if (item.status === "unavailable") {
          failedIds.push(item.movieId);
          if (prev?.status !== "ok") {
            storeState.records.set(item.movieId, {
              movieId: item.movieId,
              status: "unavailable",
              data: prev?.data ?? null,
              attempts: (prev?.attempts ?? 0) + 1,
              lastUpdatedAt: Date.now(),
            });
          }
        } else {
          storeState.records.set(item.movieId, {
            movieId: item.movieId,
            status: item.status,
            data: mergeSafeCard(prev?.data ?? null, item),
            attempts: (prev?.attempts ?? 0) + 1,
            lastUpdatedAt: Date.now(),
          });
        }
      }

      notifyListeners();

      if (failedIds.length === 0 || retryRound === MAX_TRANSIENT_ATTEMPTS - 1) {
        break;
      }

      remainingIds = failedIds;
      await sleepFn(400 * 2 ** retryRound);
    }
  } finally {
    releaseBatchSlot();
  }
}

export async function requestEnrichment(
  movieIds: number[],
  options?: { forceRetry?: boolean; deps?: EnrichmentFetchDeps }
): Promise<void> {
  const forceRetry = options?.forceRetry ?? false;
  const uniqueIds: number[] = [];
  const seen = new Set<number>();

  for (const id of movieIds) {
    if (!seen.has(id) && shouldFetchMovie(id, forceRetry)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  // Wait for any already-in-flight IDs from caller's list as well
  const existingPromises: Promise<void>[] = [];
  for (const id of movieIds) {
    const p = storeState.inFlight.get(id);
    if (p) existingPromises.push(p);
  }

  if (uniqueIds.length === 0) {
    if (existingPromises.length > 0) {
      await Promise.all(existingPromises);
    }
    return;
  }

  // Mark selected IDs as loading in store
  for (const id of uniqueIds) {
    const prev = storeState.records.get(id);
    if (prev?.status !== "ok") {
      storeState.records.set(id, {
        movieId: id,
        status: "loading",
        data: prev?.data ?? null,
        attempts: prev?.attempts ?? 0,
        lastUpdatedAt: Date.now(),
      });
    }
  }
  notifyListeners();

  // Split oversized requests into <= 50-item chunks
  const chunkPromises: Promise<void>[] = [];
  for (let i = 0; i < uniqueIds.length; i += MAX_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + MAX_BATCH_SIZE);
    const chunkPromise = fetchBatchChunk(chunk, options?.deps).finally(() => {
      for (const id of chunk) {
        storeState.inFlight.delete(id);
      }
    });
    for (const id of chunk) {
      storeState.inFlight.set(id, chunkPromise);
    }
    chunkPromises.push(chunkPromise);
  }

  await Promise.all([...existingPromises, ...chunkPromises]);
}

export function retryEnrichMovie(
  movieId: number,
  deps?: EnrichmentFetchDeps
): Promise<void> {
  return requestEnrichment([movieId], { forceRetry: true, deps });
}

export function getEnrichmentRecord(movieId: number): EnrichmentRecord | undefined {
  return storeState.records.get(movieId);
}

export function resetClientEnrichmentStoreForTests(): void {
  storeState.records.clear();
  storeState.inFlight.clear();
  storeState.listeners.clear();
  storeState.activeBatchCount = 0;
  storeState.batchWaitQueue = [];
}

export function useEnrichedMovies(movies: DisplayMovie[]): {
  resolvedMovies: DisplayMovie[];
  statusById: Record<number, ClientEnrichmentStatus>;
} {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    storeState.listeners.add(listener);
    return () => {
      storeState.listeners.delete(listener);
    };
  }, []);

  return useMemo(() => {
    void version;
    const statusById: Record<number, ClientEnrichmentStatus> = {};
    const resolvedMovies = movies.map((movie) => {
      const rec = storeState.records.get(movie.movieId);
      if (!rec) {
        if (movie.tmdbId === null) {
          statusById[movie.movieId] = "missing_tmdb_id";
        } else if (movie.posterPath !== null) {
          statusById[movie.movieId] = "ok";
        } else {
          statusById[movie.movieId] = "idle";
        }
        return movie;
      }

      statusById[movie.movieId] = rec.status;
      return mergeDisplayWithCard(movie, rec.data);
    });

    return { resolvedMovies, statusById };
  }, [movies, version]);
}

export function useViewportEnrichment(
  targetRef: RefObject<HTMLElement | null>,
  movies: DisplayMovie[],
  enabled = true
): void {
  useEffect(() => {
    if (!enabled || movies.length === 0) return;

    const idsToCheck = movies
      .filter((m) => m.tmdbId !== null)
      .map((m) => m.movieId);
    if (idsToCheck.length === 0) return;

    const target = targetRef.current;
    if (!target) return;

    let triggered = false;
    let observer: IntersectionObserver | null = null;

    const checkAndTrigger = () => {
      if (triggered) return;
      const rect = target.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 650 && rect.bottom >= -250) {
        triggered = true;
        observer?.disconnect();
        window.removeEventListener("scroll", checkAndTrigger);
        void requestEnrichment(idsToCheck);
      }
    };

    checkAndTrigger();
    if (triggered) return;

    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            triggered = true;
            observer?.disconnect();
            window.removeEventListener("scroll", checkAndTrigger);
            void requestEnrichment(idsToCheck);
          }
        },
        { rootMargin: "650px 0px" }
      );
      observer.observe(target);
    }

    window.addEventListener("scroll", checkAndTrigger, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", checkAndTrigger);
    };
  }, [enabled, movies, targetRef]);
}
