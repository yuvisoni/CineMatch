import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { DisplayMovie } from "../../components/home/types";
import {
  buildCombinedLibraryEntries,
  computeLibraryCounts,
  extractLibraryGenres,
  filterAndSortLibraryEntries,
} from "../../lib/library/library-utils";
import {
  getUserPreferencesSnapshot,
  removeMovieRating,
  resetUserPreferencesStoreForTests,
  setMovieRating,
  syncPreferencesWithAuth,
  toggleFavoriteMovie,
  toggleWatchlistMovie,
} from "../../lib/state/user-preferences-store";

function makeMovie(
  movieId: number,
  cleanTitle: string,
  year: number,
  genres: string[],
  voteAverage: number
): DisplayMovie {
  return {
    movieId,
    title: `${cleanTitle} (${year})`,
    cleanTitle,
    year,
    genres,
    voteAverage,
    voteCount: 250,
    weightedRating: voteAverage,
    tmdbId: movieId + 1000,
    posterPath: null,
    backdropPath: null,
    tmdbRating: null,
    overview: null,
    runtime: null,
  };
}

function setupMockBrowserEnvironment() {
  const storage = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;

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

  return {
    storage,
    restore: () => {
      (globalThis as { window?: unknown }).window = prevWindow;
    },
  };
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3098;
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
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Next.js server not ready at ${url}`);
}

describe("My Library Deduplication, Filtering, Search & Sorting", () => {
  const inception = makeMovie(79132, "Inception", 2010, ["Action", "Sci-Fi"], 4.4);
  const amelie = makeMovie(4973, "Amélie", 2001, ["Comedy", "Romance"], 4.3);
  const matrix = makeMovie(2571, "The Matrix", 1999, ["Action", "Sci-Fi"], 4.5);

  it("deduplicates overlapping collections and computes exact counts", () => {
    const entries = buildCombinedLibraryEntries({
      watchlist: [inception, amelie],
      favorites: [amelie, matrix],
      ratings: { 79132: 4.5, 2571: 3.5 },
      ratedMoviesById: {},
      watchlistTimestamps: { 79132: 1000, 4973: 2000 },
      favoriteTimestamps: { 4973: 3000, 2571: 2500 },
      ratingTimestamps: { 79132: 4000, 2571: 1500 },
    });

    assert.equal(entries.length, 3);
    const counts = computeLibraryCounts({
      watchlist: [inception, amelie],
      favorites: [amelie, matrix],
      ratings: { 79132: 4.5, 2571: 3.5 },
    });
    assert.deepEqual(counts, {
      all: 3,
      watchlist: 2,
      favorites: 2,
      rated: 2,
    });
    assert.deepEqual(extractLibraryGenres(entries), [
      "Action",
      "Comedy",
      "Romance",
      "Sci-Fi",
    ]);
  });

  it("supports unicode search, genre filter, release year bounds, and all sort orders", () => {
    const entries = buildCombinedLibraryEntries({
      watchlist: [inception, amelie],
      favorites: [amelie, matrix],
      ratings: { 79132: 4.5, 2571: 3.5, 4973: 5.0 },
      ratedMoviesById: {},
      watchlistTimestamps: { 79132: 1000, 4973: 2000 },
      favoriteTimestamps: { 4973: 3000, 2571: 5000 },
      ratingTimestamps: { 79132: 4000, 2571: 1500, 4973: 6000 },
    });

    // Unicode-insensitive search ("Amelie" matches "Amélie")
    const searched = filterAndSortLibraryEntries(entries, {
      tab: "all",
      query: "amelie",
    });
    assert.deepEqual(
      searched.map((e) => e.movie.movieId),
      [4973]
    );

    // Genre + Year filter
    const filtered = filterAndSortLibraryEntries(entries, {
      tab: "all",
      genre: "Sci-Fi",
      minYear: 2000,
      maxYear: 2015,
    });
    assert.deepEqual(
      filtered.map((e) => e.movie.movieId),
      [79132]
    );

    // Sort by userRating descending
    const byUserRating = filterAndSortLibraryEntries(entries, {
      tab: "rated",
      sort: "user-rating-desc",
    });
    assert.deepEqual(
      byUserRating.map((e) => e.movie.movieId),
      [4973, 79132, 2571]
    );

    // Sort by title ASC and Z-A
    const byTitleAsc = filterAndSortLibraryEntries(entries, {
      tab: "all",
      sort: "title-asc",
    });
    assert.deepEqual(
      byTitleAsc.map((e) => e.movie.cleanTitle),
      ["Amélie", "Inception", "The Matrix"]
    );

    // Sort by release year oldest -> newest
    const byYearAsc = filterAndSortLibraryEntries(entries, {
      tab: "all",
      sort: "year-asc",
    });
    assert.deepEqual(
      byYearAsc.map((e) => e.movie.movieId),
      [2571, 4973, 79132]
    );

    // Sort by recently added in watchlist tab uses watchlistTimestamps
    const recentWatchlist = filterAndSortLibraryEntries(
      entries,
      { tab: "watchlist", sort: "recent" },
      { watchlistTimestamps: { 79132: 1000, 4973: 2000 } }
    );
    assert.deepEqual(
      recentWatchlist.map((e) => e.movie.movieId),
      [4973, 79132]
    );
  });
});

describe("Half-Star Ratings, Timestamps & Account Isolation in Store", () => {
  it("supports 0.5-increment ratings, timestamps, and account switching isolation (Mocked)", async () => {
    const env = setupMockBrowserEnvironment();
    const prevFetch = globalThis.fetch;

    const inception = makeMovie(79132, "Inception", 2010, ["Sci-Fi"], 4.4);
    const cloudByUser: Record<
      string,
      {
        watchlist: DisplayMovie[];
        favorites: DisplayMovie[];
        ratings: Record<number, number>;
        ratingTimestamps: Record<number, number>;
        watchlistTimestamps: Record<number, number>;
        favoriteTimestamps: Record<number, number>;
      }
    > = {
      "user-a": {
        watchlist: [inception],
        favorites: [],
        ratings: { 79132: 3.5 },
        ratingTimestamps: { 79132: 1700000000000 },
        watchlistTimestamps: { 79132: 1700000001000 },
        favoriteTimestamps: {},
      },
      "user-b": {
        watchlist: [],
        favorites: [],
        ratings: {},
        ratingTimestamps: {},
        watchlistTimestamps: {},
        favoriteTimestamps: {},
      },
    };
    let currentUser = "user-a";

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/preferences")) {
        const lib = cloudByUser[currentUser]!;
        return new Response(
          JSON.stringify({
            ...lib,
            stats: {
              watchlistCount: lib.watchlist.length,
              favoritesCount: lib.favorites.length,
              ratingsCount: Object.keys(lib.ratings).length,
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    try {
      resetUserPreferencesStoreForTests();

      // 1. Guest mode half-star rating & timestamps
      toggleWatchlistMovie(inception);
      toggleFavoriteMovie(inception);
      setMovieRating(79132, 3.5);
      let snap = getUserPreferencesSnapshot();
      assert.equal(snap.mode, "guest");
      assert.equal(snap.ratings[79132], 3.5);
      assert.equal(typeof snap.watchlistTimestamps[79132], "number");
      assert.equal(typeof snap.favoriteTimestamps[79132], "number");
      assert.equal(typeof snap.ratingTimestamps[79132], "number");

      setMovieRating(79132, 4.5);
      assert.equal(getUserPreferencesSnapshot().ratings[79132], 4.5);
      removeMovieRating(79132);
      assert.equal(getUserPreferencesSnapshot().ratings[79132], undefined);

      // 2. Authenticate User A -> hydrates cloud state & lastSyncedAt
      currentUser = "user-a";
      await syncPreferencesWithAuth("authenticated", "user-a");
      snap = getUserPreferencesSnapshot();
      assert.equal(snap.mode, "authenticated");
      assert.equal(snap.ratings[79132], 3.5);
      assert.equal(typeof snap.lastSyncedAt, "number");

      // 3. Switch to User B -> User A state is isolated and cleared immediately
      currentUser = "user-b";
      await syncPreferencesWithAuth("authenticated", "user-b");
      snap = getUserPreferencesSnapshot();
      assert.equal(snap.activeUserId, "user-b");
      assert.equal(snap.watchlist.length, 0);
      assert.equal(snap.ratings[79132], undefined);
    } finally {
      resetUserPreferencesStoreForTests();
      globalThis.fetch = prevFetch;
      env.restore();
    }
  });
});

describe("My Library & Account Settings Routes (Next.js Production Server)", () => {
  let port = 3098;
  let baseUrl = "";
  let serverProc: ReturnType<typeof spawn> | null = null;

  before(async () => {
    const workdir = process.cwd();
    assert.ok(
      fs.existsSync(path.join(workdir, ".next", "BUILD_ID")),
      "Run npm run build before integration tests"
    );

    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(
      process.execPath,
      [
        path.join(workdir, "node_modules", "next", "dist", "bin", "next"),
        "start",
        "-p",
        String(port),
      ],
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

  it("serves /library and /settings cleanly in Guest Mode with no-store headers and no destructive delete controls", async () => {
    const libRes = await fetch(`${baseUrl}/library`, { redirect: "manual" });
    assert.equal(libRes.status, 200);
    assert.ok(
      libRes.headers.get("cache-control")?.includes("no-store"),
      "Expected private no-store cache-control on /library"
    );
    const libHtml = await libRes.text();
    assert.ok(libHtml.includes("My Library"));
    assert.ok(libHtml.includes("All Saved"));
    assert.ok(libHtml.includes("Rated Movies"));

    const settingsRes = await fetch(`${baseUrl}/settings`, { redirect: "manual" });
    assert.equal(settingsRes.status, 200);
    assert.ok(
      settingsRes.headers.get("cache-control")?.includes("no-store"),
      "Expected private no-store cache-control on /settings"
    );
    const settingsHtml = await settingsRes.text();
    assert.ok(settingsHtml.includes("Account Settings"));
    assert.ok(settingsHtml.includes("Browsing in Guest Mode"));
    assert.ok(settingsHtml.includes("Cloud Synchronisation"));
    assert.ok(settingsHtml.includes("Library Statistics"));
    assert.equal(settingsHtml.includes("Delete Account"), false);
  });
});
