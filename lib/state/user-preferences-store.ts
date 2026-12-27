"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { DisplayMovie } from "../../components/home/types";
import type { CloudLibraryPayload, GuestMigrationResult } from "../supabase/preferences";

export const WATCHLIST_STORAGE_KEY = "cinematch.watchlist.v1";
export const FAVORITES_STORAGE_KEY = "cinematch.favorites.v1";
export const PREFS_STORAGE_KEY = "cinematch.preferences.v1";
export const RECENT_SEARCHES_STORAGE_KEY = "cinematch.recent-searches.v1";

export type PreferencesMode = "guest" | "authenticated";
export type AuthResolutionStatus = "loading" | "authenticated" | "unauthenticated";

export interface PendingMigrationSummary {
  guestWatchlistCount: number;
  guestFavoritesCount: number;
  guestRatingsCount: number;
  guestHash: string;
}

export interface ActionFeedbackNotice {
  id: number;
  type: "success" | "error";
  message: string;
}

export interface UserPreferencesSnapshot {
  hydrated: boolean;
  mode: PreferencesMode;
  authStatus: AuthResolutionStatus;
  activeUserId: string | null;
  cloudSyncing: boolean;
  lastSyncedAt: number | null;
  syncError: string | null;
  lastActionNotice: ActionFeedbackNotice | null;
  pendingMigrationPrompt: PendingMigrationSummary | null;
  watchlist: DisplayMovie[];
  favorites: DisplayMovie[];
  ratings: Record<number, number>;
  ratingTimestamps: Record<number, number>;
  watchlistTimestamps: Record<number, number>;
  favoriteTimestamps: Record<number, number>;
  contentWeight: number;
}

interface StoredPrefsShape {
  ratings?: Record<number, number>;
  ratingTimestamps?: Record<number, number>;
  watchlistTimestamps?: Record<number, number>;
  favoriteTimestamps?: Record<number, number>;
  contentWeight?: number;
}

interface MigrationReceipt {
  completedHash: string;
  status: "merged" | "kept_account";
  updatedAt: string;
}

type StoreListener = () => void;

const PREFS_CHANNEL_NAME = "cinematch.prefs.sync.v1";
const FOCUS_REFETCH_COOLDOWN_MS = 2000;

const listeners = new Set<StoreListener>();

const SSR_INITIAL_SNAPSHOT: UserPreferencesSnapshot = {
  hydrated: false,
  mode: "guest",
  authStatus: "loading",
  activeUserId: null,
  cloudSyncing: false,
  lastSyncedAt: null,
  syncError: null,
  lastActionNotice: null,
  pendingMigrationPrompt: null,
  watchlist: [],
  favorites: [],
  ratings: {},
  ratingTimestamps: {},
  watchlistTimestamps: {},
  favoriteTimestamps: {},
  contentWeight: 0.5,
};

function getServerPreferencesSnapshot(): UserPreferencesSnapshot {
  return SSR_INITIAL_SNAPSHOT;
}

let state: UserPreferencesSnapshot = { ...SSR_INITIAL_SNAPSHOT };

let storageListenerAttached = false;
let prefsChannel: BroadcastChannel | null = null;
let syncEpoch = 0;
let mutationCounter = 0;
let noticeSeq = 0;
const keyMutationSeq = new Map<string, number>();
const deferredSessionUsers = new Set<string>();

let inFlightCloudFetch: {
  userId: string;
  promise: Promise<void>;
} | null = null;
let lastCloudFetchAt = 0;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function setNotice(type: "success" | "error", message: string) {
  noticeSeq += 1;
  state = {
    ...state,
    lastActionNotice: { id: noticeSeq, type, message },
  };
}

export function clearPreferencesNotice(): void {
  if (!state.lastActionNotice) return;
  state = { ...state, lastActionNotice: null };
  emit();
}

function broadcastPrefsEvent(
  payload:
    | { type: "cloud_mutated"; userId: string }
    | { type: "guest_updated" }
) {
  try {
    prefsChannel?.postMessage(payload);
  } catch {
    // ignore unsupported BroadcastChannel environments
  }
}

function getMigrationStorageKey(userId: string): string {
  return `cinematch.migrated.${userId}`;
}

function safeReadArray(key: string): DisplayMovie[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as DisplayMovie[]) : [];
  } catch {
    return [];
  }
}

function sanitizeTimestampMap(raw: unknown): Record<number, number> {
  if (typeof raw !== "object" || raw === null) return {};
  const result: Record<number, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(k);
    if (
      Number.isInteger(id) &&
      id > 0 &&
      typeof v === "number" &&
      Number.isFinite(v)
    ) {
      result[id] = v;
    }
  }
  return result;
}

function safeReadPrefs(): {
  ratings: Record<number, number>;
  ratingTimestamps: Record<number, number>;
  watchlistTimestamps: Record<number, number>;
  favoriteTimestamps: Record<number, number>;
  contentWeight: number;
} {
  if (typeof window === "undefined") {
    return {
      ratings: {},
      ratingTimestamps: {},
      watchlistTimestamps: {},
      favoriteTimestamps: {},
      contentWeight: 0.5,
    };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ratings: {},
        ratingTimestamps: {},
        watchlistTimestamps: {},
        favoriteTimestamps: {},
        contentWeight: 0.5,
      };
    }
    const parsed = JSON.parse(raw) as StoredPrefsShape;
    const rawRatings =
      parsed && typeof parsed.ratings === "object" && parsed.ratings !== null
        ? parsed.ratings
        : {};
    const sanitizedRatings: Record<number, number> = {};
    for (const [k, v] of Object.entries(rawRatings)) {
      const id = Number(k);
      if (
        Number.isInteger(id) &&
        id > 0 &&
        typeof v === "number" &&
        v >= 0.5 &&
        v <= 5
      ) {
        sanitizedRatings[id] = v;
      }
    }
    const sanitizedTimestamps = sanitizeTimestampMap(parsed?.ratingTimestamps);
    const watchlistTimestamps = sanitizeTimestampMap(parsed?.watchlistTimestamps);
    const favoriteTimestamps = sanitizeTimestampMap(parsed?.favoriteTimestamps);
    const cw =
      typeof parsed?.contentWeight === "number" &&
      parsed.contentWeight >= 0 &&
      parsed.contentWeight <= 1
        ? parsed.contentWeight
        : 0.5;
    return {
      ratings: sanitizedRatings,
      ratingTimestamps: sanitizedTimestamps,
      watchlistTimestamps,
      favoriteTimestamps,
      contentWeight: cw,
    };
  } catch {
    return {
      ratings: {},
      ratingTimestamps: {},
      watchlistTimestamps: {},
      favoriteTimestamps: {},
      contentWeight: 0.5,
    };
  }
}

function safeWrite(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function saveGuestPrefs(
  snapshot: Pick<
    UserPreferencesSnapshot,
    | "ratings"
    | "ratingTimestamps"
    | "watchlistTimestamps"
    | "favoriteTimestamps"
    | "contentWeight"
  >
) {
  safeWrite(PREFS_STORAGE_KEY, {
    ratings: snapshot.ratings,
    ratingTimestamps: snapshot.ratingTimestamps,
    watchlistTimestamps: snapshot.watchlistTimestamps,
    favoriteTimestamps: snapshot.favoriteTimestamps,
    contentWeight: snapshot.contentWeight,
  });
}

function safeReadGuestSnapshot(): {
  watchlist: DisplayMovie[];
  favorites: DisplayMovie[];
  ratings: Record<number, number>;
  ratingTimestamps: Record<number, number>;
  watchlistTimestamps: Record<number, number>;
  favoriteTimestamps: Record<number, number>;
  contentWeight: number;
} {
  const prefs = safeReadPrefs();
  return {
    watchlist: safeReadArray(WATCHLIST_STORAGE_KEY),
    favorites: safeReadArray(FAVORITES_STORAGE_KEY),
    ...prefs,
  };
}

export function computeGuestDatasetHash(
  watchlistIds: number[],
  favoriteIds: number[],
  ratings: Record<number, number>
): string {
  const w = [...new Set(watchlistIds)].sort((a, b) => a - b).join(",");
  const f = [...new Set(favoriteIds)].sort((a, b) => a - b).join(",");
  const r = Object.entries(ratings)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([k, v]) => `${k}:${v}`)
    .join(",");
  return `w[${w}]|f[${f}]|r[${r}]`;
}

function readMigrationReceipt(userId: string): MigrationReceipt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getMigrationStorageKey(userId));
    if (!raw) return null;
    return JSON.parse(raw) as MigrationReceipt;
  } catch {
    return null;
  }
}

function evaluatePendingGuestMigration(
  userId: string
): PendingMigrationSummary | null {
  if (deferredSessionUsers.has(userId)) return null;
  const guest = safeReadGuestSnapshot();
  const wCount = guest.watchlist.length;
  const fCount = guest.favorites.length;
  const rCount = Object.keys(guest.ratings).length;

  if (wCount === 0 && fCount === 0 && rCount === 0) {
    return null;
  }

  const hash = computeGuestDatasetHash(
    guest.watchlist.map((m) => m.movieId),
    guest.favorites.map((m) => m.movieId),
    guest.ratings
  );

  const receipt = readMigrationReceipt(userId);
  if (receipt && receipt.completedHash === hash) {
    return null;
  }

  return {
    guestWatchlistCount: wCount,
    guestFavoritesCount: fCount,
    guestRatingsCount: rCount,
    guestHash: hash,
  };
}

function attachBrowserListeners() {
  if (typeof window === "undefined") return;
  if (!storageListenerAttached) {
    storageListenerAttached = true;
    window.addEventListener("storage", (event) => {
      if (
        state.mode === "guest" &&
        (event.key === WATCHLIST_STORAGE_KEY ||
          event.key === FAVORITES_STORAGE_KEY ||
          event.key === PREFS_STORAGE_KEY)
      ) {
        const guest = safeReadGuestSnapshot();
        state = {
          ...state,
          hydrated: true,
          watchlist: guest.watchlist,
          favorites: guest.favorites,
          ratings: guest.ratings,
          ratingTimestamps: guest.ratingTimestamps,
          contentWeight: guest.contentWeight,
        };
        emit();
      }
    });

    if (typeof BroadcastChannel !== "undefined") {
      try {
        prefsChannel = new BroadcastChannel(PREFS_CHANNEL_NAME);
        if (typeof (prefsChannel as unknown as { unref?: () => void }).unref === "function") {
          (prefsChannel as unknown as { unref: () => void }).unref();
        }
        prefsChannel.onmessage = (
          ev: MessageEvent<{ type?: string; userId?: string }>
        ) => {
          if (
            ev.data?.type === "cloud_mutated" &&
            state.mode === "authenticated" &&
            state.activeUserId &&
            ev.data.userId === state.activeUserId
          ) {
            void refreshCloudPreferences(state.activeUserId, true);
          } else if (
            ev.data?.type === "guest_updated" &&
            state.mode === "guest"
          ) {
            const guest = safeReadGuestSnapshot();
            state = {
              ...state,
              hydrated: true,
              watchlist: guest.watchlist,
              favorites: guest.favorites,
              ratings: guest.ratings,
              ratingTimestamps: guest.ratingTimestamps,
              watchlistTimestamps: guest.watchlistTimestamps,
              favoriteTimestamps: guest.favoriteTimestamps,
              contentWeight: guest.contentWeight,
            };
            emit();
          }
        };
      } catch {
        // ignore unsupported BroadcastChannel
      }
    }
  }
}

export function hydrateUserPreferences(): void {
  if (typeof window === "undefined") return;
  attachBrowserListeners();

  // If authentication is actively managed or already authenticated, avoid leaking guest data over cloud state
  if (state.authStatus === "authenticated" || state.mode === "authenticated") {
    return;
  }

  if (state.hydrated && state.mode === "guest") return;

  const guest = safeReadGuestSnapshot();
  state = {
    ...state,
    hydrated: true,
    mode: "guest",
    watchlist: guest.watchlist,
    favorites: guest.favorites,
    ratings: guest.ratings,
    ratingTimestamps: guest.ratingTimestamps,
    watchlistTimestamps: guest.watchlistTimestamps,
    favoriteTimestamps: guest.favoriteTimestamps,
    contentWeight: guest.contentWeight,
  };
  emit();
}

export async function refreshCloudPreferences(
  expectedUserId?: string,
  force = false
): Promise<void> {
  const userId = expectedUserId ?? state.activeUserId;
  if (!userId || state.mode !== "authenticated") return;

  const now = Date.now();
  if (
    !force &&
    inFlightCloudFetch &&
    inFlightCloudFetch.userId === userId
  ) {
    return inFlightCloudFetch.promise;
  }
  if (!force && state.hydrated && now - lastCloudFetchAt < FOCUS_REFETCH_COOLDOWN_MS) {
    return;
  }

  const requestEpoch = syncEpoch;
  const mutationSeqAtStart = mutationCounter;

  const runFetch = async () => {
    state = { ...state, cloudSyncing: true, syncError: null };
    emit();

    try {
      const res = await fetch("/api/preferences", {
        method: "GET",
        cache: "no-store",
      });

      // Guard against stale async completion after logout, account switch, or concurrent user mutation
      if (
        requestEpoch !== syncEpoch ||
        state.mode !== "authenticated" ||
        state.activeUserId !== userId
      ) {
        return;
      }

      if (res.status === 401) {
        // Session expired cleanly: fall back without exposing cloud records
        state = {
          ...state,
          cloudSyncing: false,
          syncError: "Session expired. Sign in again to resume cloud sync.",
        };
        emit();
        return;
      }

      if (!res.ok) {
        throw new Error(`Cloud sync failed with status ${res.status}`);
      }

      const payload = (await res.json()) as CloudLibraryPayload;

      if (
        requestEpoch !== syncEpoch ||
        state.mode !== "authenticated" ||
        state.activeUserId !== userId
      ) {
        return;
      }

      // Prevent background refetch from overwriting newer optimistic user edits made while in-flight
      if (mutationCounter !== mutationSeqAtStart && state.hydrated) {
        state = { ...state, cloudSyncing: false };
        emit();
        return;
      }

      lastCloudFetchAt = Date.now();
      state = {
        ...state,
        hydrated: true,
        cloudSyncing: false,
        lastSyncedAt: lastCloudFetchAt,
        syncError: null,
        watchlist: payload.watchlist,
        favorites: payload.favorites,
        ratings: payload.ratings,
        ratingTimestamps: payload.ratingTimestamps,
        watchlistTimestamps: payload.watchlistTimestamps ?? {},
        favoriteTimestamps: payload.favoriteTimestamps ?? {},
        pendingMigrationPrompt: evaluatePendingGuestMigration(userId),
      };
      emit();
    } catch {
      if (
        requestEpoch === syncEpoch &&
        state.mode === "authenticated" &&
        state.activeUserId === userId
      ) {
        state = {
          ...state,
          hydrated: true,
          cloudSyncing: false,
          syncError: "Unable to synchronize with cloud right now.",
        };
        emit();
      }
    } finally {
      if (inFlightCloudFetch?.userId === userId) {
        inFlightCloudFetch = null;
      }
    }
  };

  const promise = runFetch();
  inFlightCloudFetch = { userId, promise };
  return promise;
}

/**
 * Transitions the unified store between guest mode and isolated user accounts.
 * Always wipes previous account data immediately upon logout or account switching.
 */
export async function syncPreferencesWithAuth(
  authStatus: AuthResolutionStatus,
  userId: string | null
): Promise<void> {
  attachBrowserListeners();

  if (authStatus === "loading") {
    state = {
      ...state,
      authStatus: "loading",
    };
    emit();
    return;
  }

  if (authStatus === "unauthenticated" || !userId) {
    syncEpoch += 1;
    inFlightCloudFetch = null;
    const guest = safeReadGuestSnapshot();
    state = {
      ...state,
      hydrated: true,
      mode: "guest",
      authStatus: "unauthenticated",
      activeUserId: null,
      cloudSyncing: false,
      lastSyncedAt: null,
      syncError: null,
      pendingMigrationPrompt: null,
      watchlist: guest.watchlist,
      favorites: guest.favorites,
      ratings: guest.ratings,
      ratingTimestamps: guest.ratingTimestamps,
      watchlistTimestamps: guest.watchlistTimestamps,
      favoriteTimestamps: guest.favoriteTimestamps,
      contentWeight: guest.contentWeight,
    };
    emit();
    return;
  }

  const accountChanged =
    state.activeUserId !== userId || state.mode !== "authenticated";

  if (accountChanged) {
    syncEpoch += 1;
    inFlightCloudFetch = null;
    lastCloudFetchAt = 0;
    // Immediately clear previous user's state so accounts never bleed into each other
    state = {
      ...state,
      hydrated: false,
      mode: "authenticated",
      authStatus: "authenticated",
      activeUserId: userId,
      cloudSyncing: true,
      lastSyncedAt: null,
      syncError: null,
      pendingMigrationPrompt: null,
      watchlist: [],
      favorites: [],
      ratings: {},
      ratingTimestamps: {},
      watchlistTimestamps: {},
      favoriteTimestamps: {},
    };
    emit();
    await refreshCloudPreferences(userId, true);
  }
}

export function getUserPreferencesSnapshot(): UserPreferencesSnapshot {
  return state;
}

export function subscribeUserPreferences(listener: StoreListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function nextKeySeq(key: string): number {
  mutationCounter += 1;
  const seq = (keyMutationSeq.get(key) ?? 0) + 1;
  keyMutationSeq.set(key, seq);
  return seq;
}

export function toggleWatchlistMovie(movie: DisplayMovie): boolean {
  if (state.mode === "guest") {
    hydrateUserPreferences();
  }
  const prevWatchlist = state.watchlist;
  const prevTimestamps = state.watchlistTimestamps;
  const exists = prevWatchlist.some((m) => m.movieId === movie.movieId);
  const nextWatchlist = exists
    ? prevWatchlist.filter((m) => m.movieId !== movie.movieId)
    : [movie, ...prevWatchlist.filter((m) => m.movieId !== movie.movieId)];
  const nextTimestamps = { ...prevTimestamps };
  if (exists) {
    delete nextTimestamps[movie.movieId];
  } else {
    nextTimestamps[movie.movieId] = Date.now();
  }

  const mutationKey = `watchlist:${movie.movieId}`;
  const seq = nextKeySeq(mutationKey);
  const capturedEpoch = syncEpoch;
  const capturedUserId = state.activeUserId;

  state = {
    ...state,
    watchlist: nextWatchlist,
    watchlistTimestamps: nextTimestamps,
  };
  setNotice(
    "success",
    exists ? `Removed ${movie.cleanTitle} from watchlist` : `Added ${movie.cleanTitle} to watchlist`
  );
  emit();

  if (state.mode === "guest") {
    safeWrite(WATCHLIST_STORAGE_KEY, nextWatchlist);
    saveGuestPrefs(state);
    broadcastPrefsEvent({ type: "guest_updated" });
    return !exists;
  }

  void (async () => {
    try {
      const res = await fetch("/api/preferences/watchlist", {
        method: exists ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId: movie.movieId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state = { ...state, lastSyncedAt: Date.now() };
      emit();
      if (capturedUserId) {
        broadcastPrefsEvent({ type: "cloud_mutated", userId: capturedUserId });
      }
    } catch {
      if (
        capturedEpoch === syncEpoch &&
        state.activeUserId === capturedUserId &&
        keyMutationSeq.get(mutationKey) === seq
      ) {
        state = {
          ...state,
          watchlist: prevWatchlist,
          watchlistTimestamps: prevTimestamps,
        };
        setNotice(
          "error",
          `Failed to sync ${movie.cleanTitle} watchlist change. Reverted.`
        );
        emit();
      }
    }
  })();

  return !exists;
}

export function clearWatchlistMovies(): void {
  if (state.mode === "guest") {
    hydrateUserPreferences();
  }
  const prevWatchlist = state.watchlist;
  const prevTimestamps = state.watchlistTimestamps;
  const seq = nextKeySeq("watchlist:clear");
  const capturedEpoch = syncEpoch;
  const capturedUserId = state.activeUserId;

  state = { ...state, watchlist: [], watchlistTimestamps: {} };
  setNotice("success", "Watchlist cleared");
  emit();

  if (state.mode === "guest") {
    safeWrite(WATCHLIST_STORAGE_KEY, []);
    saveGuestPrefs(state);
    broadcastPrefsEvent({ type: "guest_updated" });
    return;
  }

  void (async () => {
    try {
      const res = await fetch("/api/preferences/watchlist", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearAll: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state = { ...state, lastSyncedAt: Date.now() };
      emit();
      if (capturedUserId) {
        broadcastPrefsEvent({ type: "cloud_mutated", userId: capturedUserId });
      }
    } catch {
      if (
        capturedEpoch === syncEpoch &&
        state.activeUserId === capturedUserId &&
        keyMutationSeq.get("watchlist:clear") === seq
      ) {
        state = {
          ...state,
          watchlist: prevWatchlist,
          watchlistTimestamps: prevTimestamps,
        };
        setNotice("error", "Failed to clear cloud watchlist. Reverted.");
        emit();
      }
    }
  })();
}

export function toggleFavoriteMovie(movie: DisplayMovie): boolean {
  if (state.mode === "guest") {
    hydrateUserPreferences();
  }
  const prevFavorites = state.favorites;
  const prevTimestamps = state.favoriteTimestamps;
  const exists = prevFavorites.some((m) => m.movieId === movie.movieId);
  const nextFavorites = exists
    ? prevFavorites.filter((m) => m.movieId !== movie.movieId)
    : [movie, ...prevFavorites.filter((m) => m.movieId !== movie.movieId)];
  const nextTimestamps = { ...prevTimestamps };
  if (exists) {
    delete nextTimestamps[movie.movieId];
  } else {
    nextTimestamps[movie.movieId] = Date.now();
  }

  const mutationKey = `favorite:${movie.movieId}`;
  const seq = nextKeySeq(mutationKey);
  const capturedEpoch = syncEpoch;
  const capturedUserId = state.activeUserId;

  state = {
    ...state,
    favorites: nextFavorites,
    favoriteTimestamps: nextTimestamps,
  };
  setNotice(
    "success",
    exists ? `Removed ${movie.cleanTitle} from favourites` : `Added ${movie.cleanTitle} to favourites`
  );
  emit();

  if (state.mode === "guest") {
    safeWrite(FAVORITES_STORAGE_KEY, nextFavorites);
    saveGuestPrefs(state);
    broadcastPrefsEvent({ type: "guest_updated" });
    return !exists;
  }

  void (async () => {
    try {
      const res = await fetch("/api/preferences/favorites", {
        method: exists ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId: movie.movieId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state = { ...state, lastSyncedAt: Date.now() };
      emit();
      if (capturedUserId) {
        broadcastPrefsEvent({ type: "cloud_mutated", userId: capturedUserId });
      }
    } catch {
      if (
        capturedEpoch === syncEpoch &&
        state.activeUserId === capturedUserId &&
        keyMutationSeq.get(mutationKey) === seq
      ) {
        state = {
          ...state,
          favorites: prevFavorites,
          favoriteTimestamps: prevTimestamps,
        };
        setNotice(
          "error",
          `Failed to sync ${movie.cleanTitle} favourite change. Reverted.`
        );
        emit();
      }
    }
  })();

  return !exists;
}

export function setMovieRating(movieId: number, rating: number): void {
  if (state.mode === "guest") {
    hydrateUserPreferences();
  }
  const prevRatings = state.ratings;
  const prevTimestamps = state.ratingTimestamps;
  const clamped = Math.min(5, Math.max(0.5, Math.round(rating * 2) / 2));
  const nextRatings = { ...prevRatings, [movieId]: clamped };
  const nextTimestamps = { ...prevTimestamps, [movieId]: Date.now() };

  const mutationKey = `rating:${movieId}`;
  const seq = nextKeySeq(mutationKey);
  const capturedEpoch = syncEpoch;
  const capturedUserId = state.activeUserId;

  state = {
    ...state,
    ratings: nextRatings,
    ratingTimestamps: nextTimestamps,
  };
  setNotice("success", `Rating saved (${clamped.toFixed(1)} / 5)`);
  emit();

  if (state.mode === "guest") {
    saveGuestPrefs(state);
    broadcastPrefsEvent({ type: "guest_updated" });
    return;
  }

  void (async () => {
    try {
      const res = await fetch("/api/preferences/ratings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId, rating: clamped }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state = { ...state, lastSyncedAt: Date.now() };
      emit();
      if (capturedUserId) {
        broadcastPrefsEvent({ type: "cloud_mutated", userId: capturedUserId });
      }
    } catch {
      if (
        capturedEpoch === syncEpoch &&
        state.activeUserId === capturedUserId &&
        keyMutationSeq.get(mutationKey) === seq
      ) {
        state = {
          ...state,
          ratings: prevRatings,
          ratingTimestamps: prevTimestamps,
        };
        setNotice("error", "Could not save rating to cloud. Reverted.");
        emit();
      }
    }
  })();
}

export function removeMovieRating(movieId: number): void {
  if (state.mode === "guest") {
    hydrateUserPreferences();
  }
  const prevRatings = state.ratings;
  const prevTimestamps = state.ratingTimestamps;
  const nextRatings = { ...prevRatings };
  delete nextRatings[movieId];
  const nextTimestamps = { ...prevTimestamps };
  delete nextTimestamps[movieId];

  const mutationKey = `rating:${movieId}`;
  const seq = nextKeySeq(mutationKey);
  const capturedEpoch = syncEpoch;
  const capturedUserId = state.activeUserId;

  state = {
    ...state,
    ratings: nextRatings,
    ratingTimestamps: nextTimestamps,
  };
  setNotice("success", "Rating removed");
  emit();

  if (state.mode === "guest") {
    saveGuestPrefs(state);
    broadcastPrefsEvent({ type: "guest_updated" });
    return;
  }

  void (async () => {
    try {
      const res = await fetch("/api/preferences/ratings", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movieId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state = { ...state, lastSyncedAt: Date.now() };
      emit();
      if (capturedUserId) {
        broadcastPrefsEvent({ type: "cloud_mutated", userId: capturedUserId });
      }
    } catch {
      if (
        capturedEpoch === syncEpoch &&
        state.activeUserId === capturedUserId &&
        keyMutationSeq.get(mutationKey) === seq
      ) {
        state = {
          ...state,
          ratings: prevRatings,
          ratingTimestamps: prevTimestamps,
        };
        setNotice("error", "Could not remove cloud rating. Reverted.");
        emit();
      }
    }
  })();
}

export function setTasteContentWeight(weight: number): void {
  const clamped = Math.min(1, Math.max(0, weight));
  state = { ...state, contentWeight: clamped };
  if (state.mode === "guest") {
    safeWrite(PREFS_STORAGE_KEY, {
      ratings: state.ratings,
      ratingTimestamps: state.ratingTimestamps,
      contentWeight: clamped,
    });
  }
  emit();
}

export function resetTastePreferences(): void {
  if (state.mode === "guest") {
    hydrateUserPreferences();
  }
  const prevRatings = state.ratings;
  const prevTimestamps = state.ratingTimestamps;
  const seq = nextKeySeq("rating:clear");
  const capturedEpoch = syncEpoch;
  const capturedUserId = state.activeUserId;

  state = {
    ...state,
    ratings: {},
    ratingTimestamps: {},
    contentWeight: 0.5,
  };
  setNotice("success", "Ratings reset");
  emit();

  if (state.mode === "guest") {
    safeWrite(PREFS_STORAGE_KEY, {
      ratings: {},
      ratingTimestamps: {},
      contentWeight: 0.5,
    });
    broadcastPrefsEvent({ type: "guest_updated" });
    return;
  }

  void (async () => {
    try {
      const res = await fetch("/api/preferences/ratings", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearAll: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (capturedUserId) {
        broadcastPrefsEvent({ type: "cloud_mutated", userId: capturedUserId });
      }
    } catch {
      if (
        capturedEpoch === syncEpoch &&
        state.activeUserId === capturedUserId &&
        keyMutationSeq.get("rating:clear") === seq
      ) {
        state = {
          ...state,
          ratings: prevRatings,
          ratingTimestamps: prevTimestamps,
        };
        setNotice("error", "Failed to reset cloud ratings. Reverted.");
        emit();
      }
    }
  })();
}

export async function executeGuestMigration(
  overwriteExistingRatings = false
): Promise<{
  ok: boolean;
  message: string;
}> {
  const userId = state.activeUserId;
  if (state.mode !== "authenticated" || !userId) {
    return { ok: false, message: "Sign in required to migrate guest data." };
  }

  const guest = safeReadGuestSnapshot();
  const hash = computeGuestDatasetHash(
    guest.watchlist.map((m) => m.movieId),
    guest.favorites.map((m) => m.movieId),
    guest.ratings
  );

  try {
    const res = await fetch("/api/preferences/migrate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        watchlistIds: guest.watchlist.map((m) => m.movieId),
        favoriteIds: guest.favorites.map((m) => m.movieId),
        ratings: guest.ratings,
        overwriteExistingRatings,
      }),
    });

    if (!res.ok && res.status !== 207) {
      return {
        ok: false,
        message: "Migration failed. Your local guest data was preserved.",
      };
    }

    const result = (await res.json()) as GuestMigrationResult;
    if (result.partialFailures.length > 0) {
      // Preserve guest data intact when partial failure occurs
      state = {
        ...state,
        watchlist: result.library.watchlist,
        favorites: result.library.favorites,
        ratings: result.library.ratings,
        ratingTimestamps: result.library.ratingTimestamps,
      };
      emit();
      return {
        ok: false,
        message: `Some items (${result.partialFailures.join(", ")}) could not be migrated. Your local guest data has been kept safely so you can retry.`,
      };
    }

    // Confirmed full success: persist migration receipt and clear migrated guest storage
    const receipt: MigrationReceipt = {
      completedHash: hash,
      status: "merged",
      updatedAt: new Date().toISOString(),
    };
    safeWrite(getMigrationStorageKey(userId), receipt);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(WATCHLIST_STORAGE_KEY);
        window.localStorage.removeItem(FAVORITES_STORAGE_KEY);
        window.localStorage.removeItem(PREFS_STORAGE_KEY);
      } catch {
        // ignore
      }
    }

    state = {
      ...state,
      hydrated: true,
      lastSyncedAt: Date.now(),
      watchlist: result.library.watchlist,
      favorites: result.library.favorites,
      ratings: result.library.ratings,
      ratingTimestamps: result.library.ratingTimestamps,
      watchlistTimestamps: result.library.watchlistTimestamps ?? {},
      favoriteTimestamps: result.library.favoriteTimestamps ?? {},
      pendingMigrationPrompt: null,
    };
    setNotice("success", "Guest preferences migrated to your cloud account");
    emit();
    broadcastPrefsEvent({ type: "cloud_mutated", userId });

    return { ok: true, message: "Guest preferences merged successfully." };
  } catch {
    return {
      ok: false,
      message: "Network error during migration. Local guest data preserved.",
    };
  }
}

export function dismissGuestMigrationKeepCloud(): void {
  const userId = state.activeUserId;
  const pending = state.pendingMigrationPrompt;
  if (userId && pending) {
    const receipt: MigrationReceipt = {
      completedHash: pending.guestHash,
      status: "kept_account",
      updatedAt: new Date().toISOString(),
    };
    safeWrite(getMigrationStorageKey(userId), receipt);
  }
  state = { ...state, pendingMigrationPrompt: null };
  emit();
}

export function deferGuestMigrationLater(): void {
  if (state.activeUserId) {
    deferredSessionUsers.add(state.activeUserId);
  }
  state = { ...state, pendingMigrationPrompt: null };
  emit();
}

export function resetUserPreferencesStoreForTests(): void {
  syncEpoch += 1;
  mutationCounter = 0;
  noticeSeq = 0;
  inFlightCloudFetch = null;
  lastCloudFetchAt = 0;
  keyMutationSeq.clear();
  deferredSessionUsers.clear();
  storageListenerAttached = false;
  if (prefsChannel) {
    try {
      prefsChannel.close();
    } catch {
      // ignore close errors during test teardown
    }
    prefsChannel = null;
  }
  state = {
    hydrated: false,
    mode: "guest",
    authStatus: "loading",
    activeUserId: null,
    cloudSyncing: false,
    lastSyncedAt: null,
    syncError: null,
    lastActionNotice: null,
    pendingMigrationPrompt: null,
    watchlist: [],
    favorites: [],
    ratings: {},
    ratingTimestamps: {},
    watchlistTimestamps: {},
    favoriteTimestamps: {},
    contentWeight: 0.5,
  };
  emit();
}

export function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed || typeof window === "undefined") return readRecentSearches();
  const current = readRecentSearches().filter(
    (s) => s.toLowerCase() !== trimmed.toLowerCase()
  );
  const next = [trimmed, ...current].slice(0, 8);
  safeWrite(RECENT_SEARCHES_STORAGE_KEY, next);
  return next;
}

export function clearRecentSearches(): string[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}

export function useUserPreferences() {
  const snapshot = useSyncExternalStore(
    subscribeUserPreferences,
    getUserPreferencesSnapshot,
    getServerPreferencesSnapshot
  );

  useEffect(() => {
    attachBrowserListeners();
  }, []);

  return {
    ...snapshot,
    isInWatchlist: (movieId: number) =>
      snapshot.watchlist.some((m) => m.movieId === movieId),
    isFavorite: (movieId: number) =>
      snapshot.favorites.some((m) => m.movieId === movieId),
    toggleWatchlist: toggleWatchlistMovie,
    clearWatchlist: clearWatchlistMovies,
    toggleFavorite: toggleFavoriteMovie,
    setRating: setMovieRating,
    removeRating: removeMovieRating,
    setContentWeight: setTasteContentWeight,
    resetPreferences: resetTastePreferences,
  };
}
