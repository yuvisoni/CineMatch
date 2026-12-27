import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  parseDiscoverSearchParams,
  serializeDiscoverSearchParams,
} from "../../lib/discover/url-params";
import { resolveConfiguredSiteUrl } from "../../lib/seo";
import {
  getCatalogBounds,
  getHistoricalUserSummary,
  pickRandomMatchingMovie,
  recommendHybrid,
  searchMovies,
} from "../../lib/ml";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3071;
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

describe("Discover Filtering, Pagination, Surprise Me & URL Sync", () => {
  it("parses, validates, clamps, and serializes discover URL parameters without private state", () => {
    const bounds = getCatalogBounds();
    assert.ok(bounds.totalMovies === 9742);
    assert.ok(bounds.minYear < bounds.maxYear);

    const parsed = parseDiscoverSearchParams(
      {
        q: "  inception ",
        genre: "Action,Sci-Fi,FakeGenre",
        genreMode: "all",
        minYear: "2015",
        maxYear: "2005", // reversed intentionally to verify swap
        minRating: "4.0",
        minVotes: "50",
        sort: "weighted",
        page: "3",
      },
      {
        minYear: bounds.minYear,
        maxYear: bounds.maxYear,
        validGenres: bounds.genres,
      }
    );

    assert.equal(parsed.q, "inception");
    assert.deepEqual(parsed.genres, ["Action", "Sci-Fi"]);
    assert.equal(parsed.genreMode, "all");
    assert.equal(parsed.minYear, 2005);
    assert.equal(parsed.maxYear, 2015);
    assert.equal(parsed.minRating, 4);
    assert.equal(parsed.minVotes, 50);
    assert.equal(parsed.sort, "weighted");
    assert.equal(parsed.page, 3);

    const serialized = serializeDiscoverSearchParams(parsed);
    assert.ok(serialized.includes("genre=Action%2CSci-Fi"));
    assert.ok(serialized.includes("genreMode=all"));
    assert.ok(!serialized.includes("ratings"));
    assert.ok(!serialized.includes("watchlist"));

    const historical = parseDiscoverSearchParams(
      { source: "historical", sort: "weighted" },
      { minYear: bounds.minYear, maxYear: bounds.maxYear, validGenres: bounds.genres }
    );
    assert.equal(historical.source, "historical");
    assert.ok(serializeDiscoverSearchParams(historical).includes("source=historical"));
  });

  it("resolves canonical site URL strictly from environment without hardcoding domains", () => {
    const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
    const prevVercel = process.env.VERCEL_URL;
    try {
      delete process.env.NEXT_PUBLIC_SITE_URL;
      delete process.env.SITE_URL;
      delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
      delete process.env.VERCEL_URL;
      assert.equal(resolveConfiguredSiteUrl(), null);

      process.env.VERCEL_URL = "cinematch-preview.vercel.app";
      assert.equal(resolveConfiguredSiteUrl(), "https://cinematch-preview.vercel.app");

      process.env.NEXT_PUBLIC_SITE_URL = "https://cinematch.example.org/app";
      assert.equal(resolveConfiguredSiteUrl(), "https://cinematch.example.org");
    } finally {
      if (prevSite !== undefined) process.env.NEXT_PUBLIC_SITE_URL = prevSite;
      else delete process.env.NEXT_PUBLIC_SITE_URL;
      if (prevVercel !== undefined) process.env.VERCEL_URL = prevVercel;
      else delete process.env.VERCEL_URL;
    }
  });

  it("filters across entire catalogue before pagination for any/all genres and votes", () => {
    const anyGenres = searchMovies({
      genres: ["Action", "Sci-Fi"],
      genreMode: "any",
      minRating: 3.5,
      minVotes: 50,
      sort: "weighted",
      page: 1,
      limit: 24,
    });
    const allGenres = searchMovies({
      genres: ["Action", "Sci-Fi"],
      genreMode: "all",
      minRating: 3.5,
      minVotes: 50,
      sort: "weighted",
      page: 1,
      limit: 24,
    });

    assert.ok(anyGenres.total > allGenres.total);
    assert.ok(allGenres.total > 0);
    for (const m of allGenres.items) {
      assert.ok(m.genres.includes("Action"));
      assert.ok(m.genres.includes("Sci-Fi"));
      assert.ok(m.voteAverage >= 3.5);
      assert.ok(m.voteCount >= 50);
    }

    const page2 = searchMovies({
      genres: ["Action", "Sci-Fi"],
      genreMode: "any",
      minRating: 3.5,
      minVotes: 50,
      sort: "weighted",
      page: 2,
      limit: 24,
    });
    assert.equal(page2.page, 2);
    const page1Ids = new Set(anyGenres.items.map((m) => m.movieId));
    for (const m of page2.items) {
      assert.equal(page1Ids.has(m.movieId), false);
    }
  });

  it("supports year-qualified search, typo tolerance, exclusions, and Surprise Me", () => {
    const yearQualified = searchMovies({ query: "Inception 2010", limit: 5 });
    assert.equal(yearQualified.items[0]?.movieId, 79132);

    const typoHit = searchMovies({ query: "Inceptoin", limit: 5 });
    assert.equal(typoHit.items[0]?.movieId, 79132);

    const surprise = pickRandomMatchingMovie({
      genres: ["Animation"],
      minRating: 4.0,
      excludeIds: new Set([5618]),
    });
    assert.ok(surprise.movie !== null);
    assert.ok(surprise.movie?.genres.includes("Animation"));
    assert.notEqual(surprise.movie?.movieId, 5618);
  });

  it("preserves documented cold-start fallback vs historical SVD hybrid weights", () => {
    const newUserA = recommendHybrid({
      userRatings: { 79132: 5, 109487: 5, 2571: 5 },
      contentWeight: 0.1,
      topN: 10,
    });
    const newUserB = recommendHybrid({
      userRatings: { 79132: 5, 109487: 5, 2571: 5 },
      contentWeight: 0.9,
      topN: 10,
    });
    // Anonymous users use fixed 0.85/0.15 cold-start formula regardless of contentWeight
    assert.deepEqual(
      newUserA.map((m) => m.movieId),
      newUserB.map((m) => m.movieId)
    );
    assert.ok(newUserA[0]?.reason.includes("Cold-Start"));

    // Historical user uses genuine SVD + contentWeight
    const histSummary = getHistoricalUserSummary(1);
    assert.equal(histSummary.exists, true);
    assert.ok(histSummary.ratedCount > 100);
  });
});

describe("Phase 07 Pages & API Routes (Next.js Production Server)", () => {
  let port = 3071;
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

  it("renders /discover, /for-you, /insights, and /robots.txt cleanly via SSR", async () => {
    const discoverRes = await fetch(
      `${baseUrl}/discover?genre=Sci-Fi&minRating=4&sort=weighted`
    );
    assert.equal(discoverRes.status, 200);
    const discoverHtml = await discoverRes.text();
    assert.ok(discoverHtml.includes("Discover Movies"));

    const historicalRes = await fetch(`${baseUrl}/discover?source=historical`);
    assert.equal(historicalRes.status, 200);
    const historicalHtml = await historicalRes.text();
    assert.ok(historicalHtml.includes("archive films"));
    assert.ok(historicalHtml.includes("9,742"));

    const forYouRes = await fetch(`${baseUrl}/for-you`);
    assert.equal(forYouRes.status, 200);
    const forYouHtml = await forYouRes.text();
    assert.ok(forYouHtml.includes("For You"));
    assert.ok(
      forYouHtml.includes(
        "Rate movies you love and discover your next favourite film."
      )
    );
    assert.ok(forYouHtml.includes("Advanced ML Explorer"));
    assert.ok(!forYouHtml.includes("9,742-film"));

    const insightsRes = await fetch(`${baseUrl}/insights`);
    assert.equal(insightsRes.status, 200);
    const insightsHtml = await insightsRes.text();
    assert.ok(insightsHtml.includes("Model Insights"));
    assert.ok(insightsHtml.includes("0.8797"));

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.ok(robotsTxt.includes("Disallow: /profile"));
    assert.ok(robotsTxt.includes("Disallow: /settings"));
    assert.ok(robotsTxt.includes("Disallow: /library"));
  });

  it("serves POST /api/search, POST /api/movies/lookup, and GET /api/recommendations/historical", async () => {
    const searchRes = await fetch(`${baseUrl}/api/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        genres: ["Action", "Sci-Fi"],
        genreMode: "all",
        minRating: 3.5,
        excludeIds: [2571],
        limit: 10,
      }),
    });
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      items: Array<{ movieId: number; genres: string[] }>;
    };
    assert.ok(searchJson.items.length > 0);
    assert.equal(
      searchJson.items.some((m) => m.movieId === 2571),
      false
    );

    const lookupRes = await fetch(`${baseUrl}/api/movies/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ movieIds: [79132, 109487] }),
    });
    assert.equal(lookupRes.status, 200);
    const lookupJson = (await lookupRes.json()) as { count: number };
    assert.equal(lookupJson.count, 2);

    const histRes = await fetch(
      `${baseUrl}/api/recommendations/historical?userId=1`
    );
    assert.equal(histRes.status, 200);
    const histJson = (await histRes.json()) as {
      summary: { exists: boolean; ratedCount: number };
    };
    assert.equal(histJson.summary.exists, true);
    assert.ok(histJson.summary.ratedCount > 100);
  });
});
