import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DisplayMovie } from "../../components/home/types";
import {
  clearWatchlistMovies,
  dismissGuestMigrationKeepCloud,
  executeGuestMigration,
  FAVORITES_STORAGE_KEY,
  getUserPreferencesSnapshot,
  PREFS_STORAGE_KEY,
  refreshCloudPreferences,
  removeMovieRating,
  resetUserPreferencesStoreForTests,
  setMovieRating,
  syncPreferencesWithAuth,
  toggleFavoriteMovie,
  toggleWatchlistMovie,
  WATCHLIST_STORAGE_KEY,
} from "../../lib/state/user-preferences-store";
import {
  getCloudLibrary,
  mergeGuestPreferencesToCloud,
} from "../../lib/supabase/preferences";

function makeDisplayMovie(movieId: number, cleanTitle: string): DisplayMovie {
  return {
    movieId,
    title: cleanTitle,
    cleanTitle,
    year: 2010,
    genres: ["Sci-Fi"],
    voteAverage: 4.1,
    voteCount: 140,
    weightedRating: 3.9,
    tmdbId: 27205,
    posterPath: null,
    backdropPath: null,
    tmdbRating: null,
    overview: null,
    runtime: null,
  };
}

function setupMockBrowserEnvironment(initialStorage?: Record<string, string>) {
  const storage = new Map<string, string>(Object.entries(initialStorage ?? {}));
  const channels = new Set<{
    onmessage: ((ev: { data: unknown }) => void) | null;
    postMessage: (msg: unknown) => void;
    close: () => void;
  }>();

  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevBroadcastChannel = (globalThis as { BroadcastChannel?: unknown })
    .BroadcastChannel;

  class MockBroadcastChannel {
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    constructor() {
      channels.add(this);
    }
    postMessage(msg: unknown) {
      for (const ch of channels) {
        if (ch !== this && ch.onmessage) {
          ch.onmessage({ data: msg });
        }
      }
    }
    close() {
      channels.delete(this);
    }
  }

  (globalThis as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    },
    addEventListener: () => {},
  };
  (globalThis as { BroadcastChannel: unknown }).BroadcastChannel =
    MockBroadcastChannel;

  return {
    storage,
    emitBroadcast: (msg: unknown) => {
      for (const ch of channels) {
        if (ch.onmessage) ch.onmessage({ data: msg });
      }
    },
    restore: () => {
      channels.clear();
      (globalThis as { window?: unknown }).window = prevWindow;
      (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel =
        prevBroadcastChannel;
    },
  };
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3094;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function waitForServer(url: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Next.js server not ready at ${url}`);
}

describe("Cloud Preference Service (Mocked Supabase PostgreSQL)", () => {
  it("fetches paginated records, deduplicates IDs, and validates ratings", async () => {
    const bigWatchlist = Array.from({ length: 1002 }, (_, idx) => ({
      movie_id: idx < 1001 ? 1 : 79132, // duplicate movieId 1 across page boundary
      created_at: "2026-12-26T00:00:00Z",
    }));

    const mockSupabase = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              range: async (from: number, to: number) => {
                if (table === "watchlist") {
                  return { data: bigWatchlist.slice(from, to + 1), error: null };
                }
                if (table === "favorites") {
                  return {
                    data:
                      from === 0
                        ? [{ movie_id: 318, created_at: "2026-12-26T00:00:00Z" }]
                        : [],
                    error: null,
                  };
                }
                return {
                  data:
                    from === 0
                      ? [
                          {
                            movie_id: 79132,
                            rating: "4.5",
                            updated_at: "2026-12-26T01:00:00Z",
                          },
                          { movie_id: 9999999, rating: 5 }, // invalid movieId skipped
                        ]
                      : [],
                  error: null,
                };
              },
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const lib = await getCloudLibrary(mockSupabase, "user-1");
    assert.deepEqual(
      lib.watchlist.map((m) => m.movieId),
      [1, 79132]
    );
    assert.deepEqual(
      lib.favorites.map((m) => m.movieId),
      [318]
    );
    assert.equal(lib.ratings[79132], 4.5);
    assert.equal(lib.ratings[9999999], undefined);
    assert.equal(lib.stats.watchlistCount, 2);
  });

  it("merges guest preferences idempotently and preserves cloud ratings unless overwrite is chosen", async () => {
    const db = {
      watchlist: new Set<number>([1]),
      favorites: new Set<number>([318]),
      ratings: new Map<number, number>([[79132, 3.0]]),
    };

    const mockSupabase = {
      from: (table: string) => ({
        upsert: async (
          rows: Array<{ movie_id: number; rating?: number }>,
          opts?: { ignoreDuplicates?: boolean }
        ) => {
          if (table === "watchlist") {
            for (const r of rows) db.watchlist.add(r.movie_id);
          } else if (table === "favorites") {
            for (const r of rows) db.favorites.add(r.movie_id);
          } else if (table === "ratings") {
            for (const r of rows) {
              if (!opts?.ignoreDuplicates || !db.ratings.has(r.movie_id)) {
                db.ratings.set(r.movie_id, r.rating ?? 5);
              }
            }
          }
          return { error: null };
        },
        select: () => ({
          eq: () => ({
            range: async (from: number) => ({
              data:
                from > 0
                  ? []
                  : Array.from(db.ratings.entries()).map(([mid, rating]) => ({
                      movie_id: mid,
                      rating,
                    })),
              error: null,
            }),
            order: () => ({
              range: async (from: number) => {
                if (from > 0) return { data: [], error: null };
                if (table === "watchlist") {
                  return {
                    data: Array.from(db.watchlist).map((id) => ({ movie_id: id })),
                    error: null,
                  };
                }
                if (table === "favorites") {
                  return {
                    data: Array.from(db.favorites).map((id) => ({ movie_id: id })),
                    error: null,
                  };
                }
                return {
                  data: Array.from(db.ratings.entries()).map(([id, r]) => ({
                    movie_id: id,
                    rating: r,
                  })),
                  error: null,
                };
              },
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    // 1. Preserve cloud rating on conflict (79132 stays 3.0, new 109487 gets added as 5.0)
    const preserveRes = await mergeGuestPreferencesToCloud(
      mockSupabase,
      "user-1",
      {
        watchlistIds: [1, 79132],
        favoriteIds: [318, 2571],
        ratings: { 79132: 5.0, 109487: 5.0 },
        overwriteExistingRatings: false,
      }
    );
    assert.equal(preserveRes.partialFailures.length, 0);
    assert.equal(preserveRes.skippedConflictingRatings, 1);
    assert.equal(preserveRes.library.ratings[79132], 3.0);
    assert.equal(preserveRes.library.ratings[109487], 5.0);
    assert.equal(preserveRes.library.stats.watchlistCount, 2);
    assert.equal(preserveRes.library.stats.favoritesCount, 2);

    // 2. Explicit overwrite updates conflicting rating
    const overwriteRes = await mergeGuestPreferencesToCloud(
      mockSupabase,
      "user-1",
      {
        watchlistIds: [1, 79132],
        favoriteIds: [],
        ratings: { 79132: 5.0 },
        overwriteExistingRatings: true,
      }
    );
    assert.equal(overwriteRes.skippedConflictingRatings, 0);
    assert.equal(overwriteRes.library.ratings[79132], 5.0);
  });
});

describe("Unified Store: Cloud Hydration, Rollback, Isolation, Stale Guards & Migration (Mocked)", () => {
  it("hydrates cloud state, rolls back failed optimistic updates, isolates accounts, and blocks stale responses", async () => {
    const env = setupMockBrowserEnvironment({
      [WATCHLIST_STORAGE_KEY]: JSON.stringify([makeDisplayMovie(1, "Toy Story")]),
      [FAVORITES_STORAGE_KEY]: JSON.stringify([makeDisplayMovie(260, "Star Wars")]),
      [PREFS_STORAGE_KEY]: JSON.stringify({
        ratings: { 1: 4 },
        contentWeight: 0.5,
      }),
    });

    const prevFetch = globalThis.fetch;
    let currentDbWatchlist = [makeDisplayMovie(79132, "Inception")];
    let currentDbFavorites: DisplayMovie[] = [];
    let currentDbRatings: Record<number, number> = { 79132: 5 };
    let failNextMutation = false;
    let slowGetResolve: ((res: Response) => void) | null = null;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url === "/api/preferences" && method === "GET") {
        if (failNextMutation) {
          return new Promise<Response>((resolve) => {
            slowGetResolve = resolve;
          });
        }
        return new Response(
          JSON.stringify({
            watchlist: currentDbWatchlist,
            favorites: currentDbFavorites,
            ratings: currentDbRatings,
            ratingTimestamps: {},
            stats: {
              watchlistCount: currentDbWatchlist.length,
              favoritesCount: currentDbFavorites.length,
              ratingsCount: Object.keys(currentDbRatings).length,
            },
          }),
          { status: 200 }
        );
      }

      if (failNextMutation) {
        return new Response(JSON.stringify({ error: "Simulated outage" }), {
          status: 500,
        });
      }

      if (url === "/api/preferences/watchlist" && method === "DELETE") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          clearAll?: boolean;
          movieId?: number;
        };
        if (body.clearAll) currentDbWatchlist = [];
        else
          currentDbWatchlist = currentDbWatchlist.filter(
            (m) => m.movieId !== body.movieId
          );
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      if (url === "/api/preferences/watchlist" && method === "POST") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      if (url === "/api/preferences/favorites") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      if (url === "/api/preferences/ratings") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      if (url === "/api/preferences/migrate" && method === "POST") {
        currentDbWatchlist = [
          makeDisplayMovie(1, "Toy Story"),
          makeDisplayMovie(79132, "Inception"),
        ];
        currentDbFavorites = [makeDisplayMovie(260, "Star Wars")];
        currentDbRatings = { 1: 4, 79132: 5 };
        return new Response(
          JSON.stringify({
            mergedWatchlistCount: 1,
            mergedFavoritesCount: 1,
            mergedRatingsCount: 1,
            skippedConflictingRatings: 0,
            partialFailures: [],
            library: {
              watchlist: currentDbWatchlist,
              favorites: currentDbFavorites,
              ratings: currentDbRatings,
              ratingTimestamps: {},
              stats: { watchlistCount: 2, favoritesCount: 1, ratingsCount: 2 },
            },
          }),
          { status: 200 }
        );
      }

      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }) as typeof fetch;

    try {
      resetUserPreferencesStoreForTests();

      // 1. Guest mode preserves local preferences
      await syncPreferencesWithAuth("unauthenticated", null);
      assert.equal(getUserPreferencesSnapshot().mode, "guest");
      assert.equal(getUserPreferencesSnapshot().watchlist[0]?.movieId, 1);

      // 2. Sign in User A -> hydrates cloud data AND prompts migration
      await syncPreferencesWithAuth("authenticated", "user-A");
      let snap = getUserPreferencesSnapshot();
      assert.equal(snap.mode, "authenticated");
      assert.equal(snap.activeUserId, "user-A");
      assert.deepEqual(
        snap.watchlist.map((m) => m.movieId),
        [79132]
      );
      assert.equal(snap.pendingMigrationPrompt?.guestWatchlistCount, 1);
      assert.equal(snap.pendingMigrationPrompt?.guestFavoritesCount, 1);
      assert.equal(snap.pendingMigrationPrompt?.guestRatingsCount, 1);

      // 3. Complete migration -> guest storage cleared, no duplicate prompt on refresh
      const migResult = await executeGuestMigration(false);
      assert.equal(migResult.ok, true);
      assert.equal(env.storage.has(WATCHLIST_STORAGE_KEY), false);
      assert.equal(getUserPreferencesSnapshot().pendingMigrationPrompt, null);
      assert.equal(getUserPreferencesSnapshot().watchlist.length, 2);

      // 4. Optimistic rollback on network/server failure (Watchlist, Favorites, Ratings)
      failNextMutation = true;
      const matrix = makeDisplayMovie(2571, "The Matrix");
      toggleWatchlistMovie(matrix); // optimistic add
      assert.equal(
        getUserPreferencesSnapshot().watchlist.some((m) => m.movieId === 2571),
        true
      );
      await new Promise((r) => setTimeout(r, 30)); // allow 500 response rollback
      assert.equal(
        getUserPreferencesSnapshot().watchlist.some((m) => m.movieId === 2571),
        false
      );
      assert.equal(getUserPreferencesSnapshot().lastActionNotice?.type, "error");

      toggleFavoriteMovie(matrix);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(
        getUserPreferencesSnapshot().favorites.some((m) => m.movieId === 2571),
        false
      );

      setMovieRating(2571, 4.5);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(getUserPreferencesSnapshot().ratings[2571], undefined);

      // Successful remove rating & clear watchlist when healthy
      failNextMutation = false;
      removeMovieRating(79132);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(getUserPreferencesSnapshot().ratings[79132], undefined);

      clearWatchlistMovies();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(getUserPreferencesSnapshot().watchlist.length, 0);

      // 5. Stale async refetch protection + Account Switching isolation (user-A -> user-B)
      failNextMutation = true; // makes GET hang via slowGetResolve
      const slowRefreshPromise = refreshCloudPreferences("user-A", true);
      failNextMutation = false;
      currentDbWatchlist = [makeDisplayMovie(318, "Shawshank")];
      currentDbRatings = { 318: 4.5 };

      await syncPreferencesWithAuth("authenticated", "user-B");
      assert.equal(getUserPreferencesSnapshot().activeUserId, "user-B");
      assert.deepEqual(
        getUserPreferencesSnapshot().watchlist.map((m) => m.movieId),
        [318]
      );

      // Now resolve the stale slow response from user-A!
      if (slowGetResolve) {
        (slowGetResolve as (r: Response) => void)(
          new Response(
            JSON.stringify({
              watchlist: [makeDisplayMovie(999, "Stale User A Movie")],
              favorites: [],
              ratings: { 999: 1.0 },
              ratingTimestamps: {},
              stats: { watchlistCount: 1, favoritesCount: 0, ratingsCount: 1 },
            }),
            { status: 200 }
          )
        );
      }
      await slowRefreshPromise;
      // Verify User B still has strictly User B's data
      assert.equal(getUserPreferencesSnapshot().watchlist[0]?.movieId, 318);
      assert.equal(getUserPreferencesSnapshot().ratings[999], undefined);

      // 6. Cross-tab sync broadcast updates User B
      currentDbWatchlist = [makeDisplayMovie(5618, "Spirited Away")];
      env.emitBroadcast({ type: "cloud_mutated", userId: "user-B" });
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(getUserPreferencesSnapshot().watchlist[0]?.movieId, 5618);

      // 7. Logout wipes User B state completely and switches cleanly back to guest
      await syncPreferencesWithAuth("unauthenticated", null);
      snap = getUserPreferencesSnapshot();
      assert.equal(snap.mode, "guest");
      assert.equal(snap.activeUserId, null);
      assert.equal(snap.watchlist.length, 0);
      assert.equal(Object.keys(snap.ratings).length, 0);

      // Keep account data only option clears prompt cleanly
      env.storage.set(
        WATCHLIST_STORAGE_KEY,
        JSON.stringify([makeDisplayMovie(480, "Jurassic Park")])
      );
      await syncPreferencesWithAuth("authenticated", "user-C");
      assert.equal(
        getUserPreferencesSnapshot().pendingMigrationPrompt?.guestWatchlistCount,
        1
      );
      dismissGuestMigrationKeepCloud();
      assert.equal(getUserPreferencesSnapshot().pendingMigrationPrompt, null);
      // Same guest hash does not re-prompt on next sign-in
      await syncPreferencesWithAuth("unauthenticated", null);
      await syncPreferencesWithAuth("authenticated", "user-C");
      assert.equal(getUserPreferencesSnapshot().pendingMigrationPrompt, null);
    } finally {
      resetUserPreferencesStoreForTests();
      globalThis.fetch = prevFetch;
      env.restore();
    }
  });
});

describe("Authenticated Preferences API Authorization (Next.js Production Server)", () => {
  let port = 3094;
  let baseUrl = "";
  let serverProc: ReturnType<typeof spawn> | null = null;

  before(async () => {
    const workdir = process.cwd();
    const buildIdPath = path.join(workdir, ".next", "BUILD_ID");
    assert.ok(fs.existsSync(buildIdPath), "Run npm run build first");

    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(
      process.execPath,
      [path.join(workdir, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)],
      {
        cwd: workdir,
        stdio: "ignore",
        env: { ...process.env, NODE_ENV: "production" },
      }
    );
    await waitForServer(`${baseUrl}/api/health`);
  });

  after(() => {
    if (serverProc && serverProc.pid && !serverProc.killed) {
      if (process.platform === "win32") {
        try {
          execFileSync("taskkill", ["/PID", String(serverProc.pid), "/T", "/F"], {
            stdio: "ignore",
          });
        } catch {
          serverProc.kill("SIGTERM");
        }
      } else {
        serverProc.kill("SIGTERM");
      }
    }
  });

  it("rejects unauthenticated requests to all /api/preferences/* routes with 401 and no-store", async () => {
    const getRes = await fetch(`${baseUrl}/api/preferences`);
    assert.equal(getRes.status, 401);
    assert.ok((getRes.headers.get("cache-control") ?? "").includes("no-store"));

    for (const [endpoint, method, body] of [
      ["/api/preferences/watchlist", "POST", { movieId: 79132 }],
      ["/api/preferences/favorites", "POST", { movieId: 79132 }],
      ["/api/preferences/ratings", "PUT", { movieId: 79132, rating: 4.5 }],
      ["/api/preferences/migrate", "POST", { watchlistIds: [79132] }],
    ] as const) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 401, `${method} ${endpoint} must require auth`);
      assert.ok((res.headers.get("cache-control") ?? "").includes("no-store"));
    }
  });
});
