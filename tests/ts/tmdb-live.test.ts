import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { getMovieById } from "../../lib/ml";
import {
  enrichMoviesBatch,
  getMovieTmdbCastByMovieId,
  getMovieTmdbDetailsByMovieId,
  getMovieTmdbTrailersByMovieId,
  getTmdbCacheStats,
  resetTmdbCacheForTests,
} from "../../lib/tmdb";

const PORT = 3106;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const LIVE_TEST_MOVIE_IDS = [
  79132, // Inception (2010)
  1, // Toy Story (1995)
  2571, // The Matrix (1999)
  318, // The Shawshank Redemption (1994)
  296, // Pulp Fiction (1994)
  58559, // The Dark Knight (2008)
  4973, // Amélie (2001)
  5618, // Spirited Away (2001)
  109487, // Interstellar (2014)
  480, // Jurassic Park (1993)
  122882, // Mad Max: Fury Road (2015)
  356, // Forrest Gump (1994)
];

let serverProc: ChildProcess | null = null;
let loadedEnvToken = false;

async function waitForServer(url: string, timeoutMs = 25_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

describe("Live TMDB API & Production Endpoint Integration Tests", () => {
  before(async () => {
    const envLocalPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(envLocalPath);
    }
    loadedEnvToken = Boolean(process.env.TMDB_READ_ACCESS_TOKEN?.trim());

    const nextBin = path.join(
      process.cwd(),
      "node_modules",
      "next",
      "dist",
      "bin",
      "next"
    );
    serverProc = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
    await waitForServer(BASE_URL);
  });

  after(() => {
    if (serverProc && serverProc.pid) {
      if (process.platform === "win32") {
        try {
          execFileSync("taskkill", ["/PID", String(serverProc.pid), "/T", "/F"], {
            stdio: "ignore",
          });
        } catch {
          serverProc.kill("SIGKILL");
        }
      } else {
        serverProc.kill("SIGTERM");
      }
    }
  });

  it("verifies live TMDB enrichment for 12 catalog movies, cast, trailers, missing TMDB ID, and caching", async () => {
    assert.equal(loadedEnvToken, true, "TMDB_READ_ACCESS_TOKEN must be configured in .env.local");
    resetTmdbCacheForTests();

    const tCold0 = performance.now();
    const enriched = await enrichMoviesBatch(LIVE_TEST_MOVIE_IDS, {
      concurrency: 5,
    });
    const coldMs = performance.now() - tCold0;

    assert.equal(enriched.length, 12);
    assert.deepEqual(
      enriched.map((e) => e.movieId),
      LIVE_TEST_MOVIE_IDS
    );

    let postersOk = 0;
    let backdropsOk = 0;
    const summaryRows: Array<{
      movieId: number;
      title: string;
      tmdbRating: number | null;
      hasPoster: boolean;
      hasBackdrop: boolean;
    }> = [];

    for (const item of enriched) {
      assert.equal(item.status, "ok", `Expected ok status for movieId ${item.movieId}`);
      assert.ok(item.title.length > 0);
      assert.ok(item.overview && item.overview.length > 10);
      if (item.posterUrl) {
        assert.ok(item.posterUrl.startsWith("https://image.tmdb.org/t/p/w500/"));
        postersOk += 1;
      }
      if (item.backdropUrl) {
        assert.ok(item.backdropUrl.startsWith("https://image.tmdb.org/t/p/w1280/"));
        backdropsOk += 1;
      }
      summaryRows.push({
        movieId: item.movieId,
        title: item.title,
        tmdbRating: item.tmdbRating,
        hasPoster: Boolean(item.posterUrl),
        hasBackdrop: Boolean(item.backdropUrl),
      });
    }

    assert.equal(postersOk, 12);
    assert.equal(backdropsOk, 12);

    // Warm batch call must hit cache cleanly
    const tWarm0 = performance.now();
    const warmEnriched = await enrichMoviesBatch(LIVE_TEST_MOVIE_IDS);
    const warmMs = performance.now() - tWarm0;
    assert.equal(warmEnriched.length, 12);

    // Detailed movie + cast + trailers for Inception (79132) and Toy Story (1)
    const [inceptionDetails, inceptionCast, inceptionTrailers, missingTmdb] =
      await Promise.all([
        getMovieTmdbDetailsByMovieId(79132),
        getMovieTmdbCastByMovieId(79132),
        getMovieTmdbTrailersByMovieId(79132),
        getMovieTmdbDetailsByMovieId(791),
      ]);

    assert.equal(inceptionDetails.exists, true);
    if (inceptionDetails.exists) {
      assert.equal(inceptionDetails.tmdbStatus, "ok");
      assert.equal(inceptionDetails.tmdb?.title, "Inception");
      assert.equal(inceptionDetails.tmdb?.director, "Christopher Nolan");
    }

    assert.equal(inceptionCast.exists, true);
    if (inceptionCast.exists) {
      assert.ok(inceptionCast.cast.length >= 10);
      assert.ok(
        inceptionCast.cast.some(
          (c) => c.name.includes("Leonardo DiCaprio") && Boolean(c.profileUrl)
        )
      );
    }

    assert.equal(inceptionTrailers.exists, true);
    if (inceptionTrailers.exists) {
      assert.ok(inceptionTrailers.primaryTrailer);
      assert.equal(inceptionTrailers.primaryTrailer?.site, "YouTube");
    }

    assert.equal(missingTmdb.exists, true);
    if (missingTmdb.exists) {
      assert.equal(missingTmdb.tmdbStatus, "missing_tmdb_id");
      assert.equal(missingTmdb.tmdb, null);
    }

    const cacheStats = getTmdbCacheStats();
    console.log(
      `[LIVE_TMDB] movies=${summaryRows.length} posters=${postersOk}/12 backdrops=${backdropsOk}/12 coldBatchMs=${coldMs.toFixed(1)} warmBatchMs=${warmMs.toFixed(2)} cacheHits=${cacheStats.hits}`
    );
    console.log(`[LIVE_TMDB_SAMPLE] ${JSON.stringify(summaryRows)}`);
    assert.ok(cacheStats.hits >= 12);
    assert.ok(warmMs < coldMs);
  });

  it("verifies TMDB API Route Handlers and production isolation of /preview/tmdb", async () => {
    const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim() ?? "";

    const [detailsRes, castRes, trailersRes, missingRes, notFoundRes, enrichRes, previewProdRes] =
      await Promise.all([
        fetch(`${BASE_URL}/api/movies/2571/details`),
        fetch(`${BASE_URL}/api/movies/2571/cast`),
        fetch(`${BASE_URL}/api/movies/2571/trailers`),
        fetch(`${BASE_URL}/api/movies/791/details`),
        fetch(`${BASE_URL}/api/movies/9999999/details`),
        fetch(`${BASE_URL}/api/movies/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieIds: [1, 791, 79132] }),
        }),
        fetch(`${BASE_URL}/preview/tmdb`),
      ]);

    assert.equal(detailsRes.status, 200);
    assert.equal(castRes.status, 200);
    assert.equal(trailersRes.status, 200);
    assert.equal(missingRes.status, 200);
    assert.equal(notFoundRes.status, 404);
    assert.equal(enrichRes.status, 200);
    assert.equal(previewProdRes.status, 404);

    const detailsText = await detailsRes.text();
    const castText = await castRes.text();
    const trailersText = await trailersRes.text();
    const enrichText = await enrichRes.text();

    // Ensure token never appears in any response
    if (token) {
      for (const body of [detailsText, castText, trailersText, enrichText]) {
        assert.ok(!body.includes(token));
      }
    }

    const detailsJson = JSON.parse(detailsText) as {
      movie: { movieId: number; voteAverage: number };
      tmdbStatus: string;
      tmdb: { title: string; tmdbRating: number | null; director: string | null } | null;
    };
    assert.equal(detailsJson.movie.movieId, 2571);
    assert.equal(detailsJson.tmdbStatus, "ok");
    assert.equal(detailsJson.tmdb?.title, "The Matrix");

    const mlMatrix = getMovieById(2571)!;
    assert.equal(detailsJson.movie.voteAverage, mlMatrix.voteAverage);

    const missingJson = (await missingRes.json()) as {
      tmdbStatus: string;
      tmdb: null;
    };
    assert.equal(missingJson.tmdbStatus, "missing_tmdb_id");
    assert.equal(missingJson.tmdb, null);

    const enrichJson = JSON.parse(enrichText) as {
      count: number;
      items: Array<{ movieId: number; status: string }>;
    };
    assert.equal(enrichJson.count, 3);
    assert.deepEqual(
      enrichJson.items.map((i) => i.movieId),
      [1, 791, 79132]
    );
    assert.equal(enrichJson.items[0]?.status, "ok");
    assert.equal(enrichJson.items[1]?.status, "missing_tmdb_id");
    assert.equal(enrichJson.items[2]?.status, "ok");
  });
});
