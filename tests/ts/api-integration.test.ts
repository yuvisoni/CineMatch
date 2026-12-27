import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const PORT = 3105;
const BASE_URL = `http://127.0.0.1:${PORT}`;

let serverProc: ChildProcess | null = null;

async function waitForServer(url: string, timeoutMs = 25_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`Timed out waiting for Next.js production server at ${url}`);
}

describe("Backend API Integration Tests (Next.js Production Server)", () => {
  before(async () => {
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

  it("GET /api/health returns healthy ML status without exposing parameters or secrets", async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.status, "ok");
    assert.equal(body.schemaVersion, "1.0.0");
    assert.equal((body.counts as Record<string, unknown>).movies, 9742);
    assert.equal((body.counts as Record<string, unknown>).users, 610);
    const serialized = JSON.stringify(body);
    assert.ok(!serialized.includes("TMDB_READ_ACCESS_TOKEN"));
    assert.ok(!serialized.includes("userRatings"));
  });

  it("GET /api/genres returns sorted genres list", async () => {
    const res = await fetch(`${BASE_URL}/api/genres`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { genres: string[]; count: number };
    assert.equal(body.count, body.genres.length);
    assert.ok(body.genres.includes("Action"));
    assert.ok(body.genres.includes("Sci-Fi"));
  });

  it("GET /api/movies supports categories, genre filter, pagination, and input validation", async () => {
    const popRes = await fetch(`${BASE_URL}/api/movies?category=popular&limit=5&page=1`);
    assert.equal(popRes.status, 200);
    const pop = (await popRes.json()) as { items: Array<{ movieId: number; voteCount: number }>; total: number };
    assert.equal(pop.items.length, 5);
    assert.equal(pop.total, 9742);

    const topRes = await fetch(`${BASE_URL}/api/movies?category=highest_rated&genre=Sci-Fi&limit=5`);
    assert.equal(topRes.status, 200);
    const top = (await topRes.json()) as { items: Array<{ genres: string[] }> };
    assert.equal(top.items.length, 5);
    for (const m of top.items) {
      assert.ok(m.genres.includes("Sci-Fi"));
    }

    const badRes = await fetch(`${BASE_URL}/api/movies?category=invalid_cat`);
    assert.equal(badRes.status, 400);

    const badLimit = await fetch(`${BASE_URL}/api/movies?limit=999`);
    assert.equal(badLimit.status, 400);
  });

  it("GET /api/movies/[id] handles valid, missing-TMDB, not-found, and invalid IDs", async () => {
    const okRes = await fetch(`${BASE_URL}/api/movies/1`);
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { movie: { movieId: number; tmdbId: number | null } };
    assert.equal(okBody.movie.movieId, 1);
    assert.equal(okBody.movie.tmdbId, 862);

    const missingTmdbRes = await fetch(`${BASE_URL}/api/movies/791`);
    assert.equal(missingTmdbRes.status, 200);
    const missingBody = (await missingTmdbRes.json()) as { movie: { movieId: number; tmdbId: number | null } };
    assert.equal(missingBody.movie.movieId, 791);
    assert.equal(missingBody.movie.tmdbId, null);

    const notFound = await fetch(`${BASE_URL}/api/movies/9999999`);
    assert.equal(notFound.status, 404);

    const invalid = await fetch(`${BASE_URL}/api/movies/not-a-number`);
    assert.equal(invalid.status, 400);
  });

  it("GET /api/movies/[id]/similar returns similar movies and handles 404", async () => {
    const simRes = await fetch(`${BASE_URL}/api/movies/1/similar?limit=6`);
    assert.equal(simRes.status, 200);
    const simBody = (await simRes.json()) as {
      movieId: number;
      count: number;
      items: Array<{ movieId: number; similarityScore: number }>;
    };
    assert.equal(simBody.movieId, 1);
    assert.equal(simBody.count, 6);
    assert.ok(!simBody.items.some((m) => m.movieId === 1));

    const notFound = await fetch(`${BASE_URL}/api/movies/9999999/similar`);
    assert.equal(notFound.status, 404);
  });

  it("GET /api/search supports unicode queries, filters, empty results, and error checks", async () => {
    const amelieRes = await fetch(`${BASE_URL}/api/search?q=Amelie&limit=5`);
    assert.equal(amelieRes.status, 200);
    const amelie = (await amelieRes.json()) as { items: Array<{ movieId: number }> };
    assert.ok(amelie.items.some((m) => m.movieId === 4973));

    const emptyRes = await fetch(`${BASE_URL}/api/search?q=zzzxxyyynonexistent999`);
    assert.equal(emptyRes.status, 200);
    const emptyBody = (await emptyRes.json()) as { items: unknown[]; total: number };
    assert.equal(emptyBody.items.length, 0);
    assert.equal(emptyBody.total, 0);

    const badRange = await fetch(`${BASE_URL}/api/search?minYear=2020&maxYear=1990`);
    assert.equal(badRange.status, 400);
  });

  it("POST /api/recommendations supports hybrid, content, collaborative, cold-start, empty, and validation", async () => {
    // 1. Cold-start hybrid
    const coldRes = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "hybrid",
        ratings: { "1": 5, "260": 5, "2571": 4.5 },
        contentWeight: 0.6,
        topN: 8,
      }),
    });
    assert.equal(coldRes.status, 200);
    const coldBody = (await coldRes.json()) as {
      count: number;
      meta: { coldStart: boolean };
      items: Array<{ movieId: number; hybridScore: number }>;
    };
    assert.equal(coldBody.count, 8);
    assert.equal(coldBody.meta.coldStart, true);

    // 2. Historical user hybrid without leaking raw ratings
    const knownHybridRes = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "hybrid", userId: 1, contentWeight: 0.5, topN: 5 }),
    });
    assert.equal(knownHybridRes.status, 200);
    const knownHybridBody = (await knownHybridRes.json()) as {
      count: number;
      meta: { knownUser: boolean };
    };
    assert.equal(knownHybridBody.count, 5);
    assert.equal(knownHybridBody.meta.knownUser, true);

    // 3. Collaborative mode
    const cfRes = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "collaborative", userId: 1, topN: 5 }),
    });
    assert.equal(cfRes.status, 200);
    const cfBody = (await cfRes.json()) as { count: number };
    assert.equal(cfBody.count, 5);

    // 4. Collaborative mode unknown user -> 404
    const cfUnknown = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "collaborative", userId: 999999 }),
    });
    assert.equal(cfUnknown.status, 404);

    // 5. Empty profile -> graceful 200 empty
    const emptyRecs = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "hybrid", ratings: {} }),
    });
    assert.equal(emptyRecs.status, 200);
    const emptyRecsBody = (await emptyRecs.json()) as { count: number; items: unknown[] };
    assert.equal(emptyRecsBody.count, 0);
    assert.deepEqual(emptyRecsBody.items, []);

    // 6. Invalid weight -> 400
    const badWeight = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "hybrid", ratings: { "1": 5 }, contentWeight: 1.5 }),
    });
    assert.equal(badWeight.status, 400);

    // 7. Oversized payload (>32 KB) -> 413
    const huge = "x".repeat(35_000);
    const oversized = await fetch(`${BASE_URL}/api/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ padding: huge }),
    });
    assert.equal(oversized.status, 413);
  });

  it("GET /api/insights returns genuine evaluation benchmarks and dataset analytics", async () => {
    const res = await fetch(`${BASE_URL}/api/insights`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      evaluation: { rating_prediction: { svd_collaborative: { rmse: number } } };
      analytics: { totalMovies: number; totalRatings: number; totalUsers: number };
    };
    assert.equal(body.analytics.totalMovies, 9742);
    assert.equal(body.analytics.totalRatings, 100836);
    assert.equal(body.analytics.totalUsers, 610);
    assert.ok(body.evaluation.rating_prediction.svd_collaborative.rmse < 0.9);
  });
});
