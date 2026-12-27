import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const PORT = 3107;
const BASE_URL = `http://127.0.0.1:${PORT}`;

let serverProc: ChildProcess | null = null;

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

describe("TMDB Backend Route Handlers & Preview Isolation Regression Tests", () => {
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
      env: { ...process.env, TMDB_READ_ACCESS_TOKEN: "" },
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

  it("returns graceful fallback for /details, /cast, /trailers when TMDB is unavailable or tmdbId is null", async () => {
    const [detailsRes, castRes, trailersRes, missingRes, notFoundRes, badIdRes] =
      await Promise.all([
        fetch(`${BASE_URL}/api/movies/2571/details`),
        fetch(`${BASE_URL}/api/movies/2571/cast`),
        fetch(`${BASE_URL}/api/movies/2571/trailers`),
        fetch(`${BASE_URL}/api/movies/791/details`),
        fetch(`${BASE_URL}/api/movies/9999999/details`),
        fetch(`${BASE_URL}/api/movies/abc/details`),
      ]);

    assert.equal(detailsRes.status, 200);
    assert.equal(castRes.status, 200);
    assert.equal(trailersRes.status, 200);
    assert.equal(missingRes.status, 200);
    assert.equal(notFoundRes.status, 404);
    assert.equal(badIdRes.status, 400);

    const detailsJson = (await detailsRes.json()) as {
      movie: { movieId: number; cleanTitle: string; voteAverage: number };
      tmdbStatus: string;
      tmdb: null;
    };
    assert.equal(detailsJson.movie.movieId, 2571);
    assert.equal(detailsJson.movie.cleanTitle, "The Matrix");
    assert.equal(detailsJson.tmdbStatus, "unavailable");

    const missingJson = (await missingRes.json()) as {
      tmdbStatus: string;
      tmdb: null;
    };
    assert.equal(missingJson.tmdbStatus, "missing_tmdb_id");
    assert.equal(missingJson.tmdb, null);
  });

  it("validates POST /api/movies/enrich bounds, preserves order, and enforces 404 on /preview/tmdb in production", async () => {
    const [okRes, emptyRes, tooManyRes, badIdRes, oversizedRes, previewRes] =
      await Promise.all([
        fetch(`${BASE_URL}/api/movies/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieIds: [2571, 791, 1, 9999999, 2571] }),
        }),
        fetch(`${BASE_URL}/api/movies/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieIds: [] }),
        }),
        fetch(`${BASE_URL}/api/movies/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            movieIds: Array.from({ length: 51 }, (_, i) => i + 1),
          }),
        }),
        fetch(`${BASE_URL}/api/movies/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieIds: [-5] }),
        }),
        fetch(`${BASE_URL}/api/movies/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ padding: "a".repeat(20_000) }),
        }),
        fetch(`${BASE_URL}/preview/tmdb`),
      ]);

    assert.equal(okRes.status, 200);
    assert.equal(emptyRes.status, 400);
    assert.equal(tooManyRes.status, 400);
    assert.equal(badIdRes.status, 400);
    assert.equal(oversizedRes.status, 413);
    assert.equal(previewRes.status, 404);

    const okJson = (await okRes.json()) as {
      count: number;
      items: Array<{ movieId: number; status: string }>;
    };
    assert.equal(okJson.count, 5);
    assert.deepEqual(
      okJson.items.map((i) => i.movieId),
      [2571, 791, 1, 9999999, 2571]
    );
    assert.equal(okJson.items[1]?.status, "missing_tmdb_id");
    assert.equal(okJson.items[3]?.status, "not_found");
  });
});
