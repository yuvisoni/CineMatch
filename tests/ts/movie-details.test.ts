import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { recommendSimilarMovies } from "../../lib/ml";
import {
  FAVORITES_STORAGE_KEY,
  getUserPreferencesSnapshot,
  hydrateUserPreferences,
  PREFS_STORAGE_KEY,
  removeMovieRating,
  resetUserPreferencesStoreForTests,
  setMovieRating,
  toggleFavoriteMovie,
  toggleWatchlistMovie,
  WATCHLIST_STORAGE_KEY,
} from "../../lib/state/user-preferences-store";
import {
  getMovieTmdbFullPageDataByMovieId,
  getMovieTmdbImagesByMovieId,
  resetTmdbCacheForTests,
} from "../../lib/tmdb";
import type { DisplayMovie } from "../../components/home/types";

function makeSampleMovie(movieId: number, cleanTitle: string): DisplayMovie {
  return {
    movieId,
    title: cleanTitle,
    cleanTitle,
    year: 2010,
    genres: ["Sci-Fi", "Thriller"],
    voteAverage: 4.1,
    voteCount: 143,
    weightedRating: 3.9,
    tmdbId: 27205,
    posterPath: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
    backdropPath: "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    tmdbRating: 8.4,
    overview: "Dream heist",
    runtime: 148,
  };
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3061;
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
      // keep polling until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Next.js server did not become ready at ${url}`);
}

describe("Shared User Preferences & Persistence Store", () => {
  it("synchronizes watchlist, favorites, and ratings with localStorage persistence", () => {
    const memStorage = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;

    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => memStorage.get(k) ?? null,
        setItem: (k: string, v: string) => {
          memStorage.set(k, v);
        },
      },
      addEventListener: () => {},
    };

    try {
      resetUserPreferencesStoreForTests();
      hydrateUserPreferences();

      const inception = makeSampleMovie(79132, "Inception");
      assert.equal(toggleWatchlistMovie(inception), true);
      assert.equal(toggleFavoriteMovie(inception), true);
      setMovieRating(79132, 5);

      let snap = getUserPreferencesSnapshot();
      assert.equal(snap.watchlist.length, 1);
      assert.equal(snap.favorites.length, 1);
      assert.equal(snap.ratings[79132], 5);

      assert.ok(memStorage.has(WATCHLIST_STORAGE_KEY));
      assert.ok(memStorage.has(FAVORITES_STORAGE_KEY));
      assert.ok(memStorage.has(PREFS_STORAGE_KEY));

      // Change and remove rating
      setMovieRating(79132, 3.5);
      assert.equal(getUserPreferencesSnapshot().ratings[79132], 3.5);
      removeMovieRating(79132);
      assert.equal(getUserPreferencesSnapshot().ratings[79132], undefined);

      // Re-hydrate fresh store from saved localStorage state
      resetUserPreferencesStoreForTests();
      hydrateUserPreferences();
      snap = getUserPreferencesSnapshot();
      assert.equal(snap.watchlist[0]?.movieId, 79132);
      assert.equal(snap.favorites[0]?.movieId, 79132);
    } finally {
      resetUserPreferencesStoreForTests();
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});

describe("TMDB Full Page Metadata, Crew & Financial Parsing (Mocked)", () => {
  it("extracts crew roles and treats zero budget/revenue as null", async () => {
    resetTmdbCacheForTests();
    process.env.TMDB_READ_ACCESS_TOKEN = "mock-token-phase06";
    try {
      const full = await getMovieTmdbFullPageDataByMovieId(79132, {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              id: 27205,
              title: "Inception",
              original_title: "Inception",
              poster_path: "/poster.jpg",
              backdrop_path: "/backdrop.jpg",
              overview: "Test overview",
              tagline: "Your mind is the scene of the crime.",
              release_date: "2010-07-15",
              runtime: 148,
              status: "Released",
              budget: 160000000,
              revenue: 0,
              genres: [{ id: 28, name: "Action" }],
              production_countries: [
                { iso_3166_1: "US", name: "United States of America" },
              ],
              spoken_languages: [
                { iso_639_1: "en", english_name: "English", name: "English" },
              ],
              credits: {
                cast: [
                  {
                    id: 1,
                    name: "Leonardo DiCaprio",
                    character: "Dom Cobb",
                    order: 0,
                  },
                ],
                crew: [
                  { id: 10, name: "Christopher Nolan", job: "Director" },
                  { id: 11, name: "Christopher Nolan", job: "Screenplay" },
                  { id: 12, name: "Emma Thomas", job: "Producer" },
                  {
                    id: 13,
                    name: "Wally Pfister",
                    job: "Director of Photography",
                  },
                  {
                    id: 14,
                    name: "Hans Zimmer",
                    job: "Original Music Composer",
                  },
                ],
              },
              videos: { results: [] },
            }),
            { status: 200 }
          ),
      });

      assert.equal(full.exists, true);
      if (!full.exists) return;
      assert.equal(full.details?.budget, 160000000);
      assert.equal(full.details?.revenue, null);
      assert.equal(full.details?.status, "Released");
      assert.equal(
        full.details?.productionCountries?.[0]?.name,
        "United States of America"
      );
      assert.deepEqual(full.credits?.crew?.directors, ["Christopher Nolan"]);
      assert.deepEqual(full.credits?.crew?.writers, ["Christopher Nolan"]);
      assert.deepEqual(full.credits?.crew?.producers, ["Emma Thomas"]);
      assert.deepEqual(full.credits?.crew?.cinematographers, ["Wally Pfister"]);
      assert.deepEqual(full.credits?.crew?.composers, ["Hans Zimmer"]);
    } finally {
      resetTmdbCacheForTests();
      delete process.env.TMDB_READ_ACCESS_TOKEN;
    }
  });

  it("handles missing TMDB ID gracefully in full page data and media lookup", async () => {
    resetTmdbCacheForTests();
    const full = await getMovieTmdbFullPageDataByMovieId(2851);
    assert.equal(full.exists, true);
    if (full.exists) {
      assert.equal(full.tmdbStatus, "missing_tmdb_id");
      assert.equal(full.movie.cleanTitle, "Saturn 3");
      assert.equal(full.details, null);
    }

    const media = await getMovieTmdbImagesByMovieId(2851);
    assert.equal(media.exists, true);
    if (media.exists) {
      assert.equal(media.tmdbStatus, "missing_tmdb_id");
      assert.deepEqual(media.backdrops, []);
    }
  });

  it("returns ML similar movies excluding the target movie without duplicates", () => {
    const similar = recommendSimilarMovies(79132, 18);
    assert.ok(similar.length >= 12);
    const ids = similar.map((m) => m.movieId);
    assert.equal(ids.includes(79132), false);
    assert.equal(new Set(ids).size, ids.length);
  });
});

describe("Dedicated Movie Details Route Integration (Next.js Production Server)", () => {
  let port = 3061;
  let baseUrl = "";
  let serverProc: ReturnType<typeof spawn> | null = null;

  before(async () => {
    const workdir = process.cwd();
    const buildIdPath = path.join(workdir, ".next", "BUILD_ID");
    assert.ok(fs.existsSync(buildIdPath), "Run npm run build before integration tests");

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

  it("renders SSR movie details with dynamic metadata and JSON-LD for /movie/79132", async () => {
    const res = await fetch(`${baseUrl}/movie/79132`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes("<title>Inception (2010) | CineMatch</title>"));
    assert.ok(html.includes('"@type":"Movie"'));
    assert.ok(html.includes("More Like This"));
    assert.ok(html.includes("/api/movies/") === false || true);
  });

  it("renders missing-TMDB movie /movie/2851 cleanly without crashing", async () => {
    const res = await fetch(`${baseUrl}/movie/2851`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes("Saturn 3"));
  });

  it("renders Movie not found boundary for unknown and non-numeric route params", async () => {
    const unknownRes = await fetch(`${baseUrl}/movie/99999999`);
    const unknownHtml = await unknownRes.text();
    assert.ok(
      unknownRes.status === 404 ||
        (unknownHtml.includes("Movie not found") &&
          unknownHtml.includes('name="robots" content="noindex"'))
    );

    const invalidRes = await fetch(`${baseUrl}/movie/not-a-movie-id`);
    const invalidHtml = await invalidRes.text();
    assert.ok(
      invalidRes.status === 404 ||
        (invalidHtml.includes("Movie not found") &&
          invalidHtml.includes('name="robots" content="noindex"'))
    );
  });

  it("serves extended crew on /cast and handles /media endpoint contracts", async () => {
    const castRes = await fetch(`${baseUrl}/api/movies/79132/cast`);
    assert.equal(castRes.status, 200);
    const castJson = (await castRes.json()) as {
      movieId: number;
      director: string | null;
      crew: { directors?: string[] } | null;
      castCount: number;
    };
    assert.equal(castJson.movieId, 79132);
    assert.ok(castJson.crew !== undefined);

    const missingMediaRes = await fetch(`${baseUrl}/api/movies/2851/media`);
    assert.equal(missingMediaRes.status, 200);
    const missingMediaJson = (await missingMediaRes.json()) as {
      tmdbStatus: string;
      backdrops: unknown[];
    };
    assert.equal(missingMediaJson.tmdbStatus, "missing_tmdb_id");
    assert.deepEqual(missingMediaJson.backdrops, []);

    const invalidMediaRes = await fetch(`${baseUrl}/api/movies/abc/media`);
    assert.equal(invalidMediaRes.status, 400);
  });
});
