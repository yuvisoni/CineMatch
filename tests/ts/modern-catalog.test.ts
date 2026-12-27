import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseDiscoverSearchParams } from "../../lib/discover/url-params";
import {
  getCatalogBounds,
  getMovieByTmdbId,
  recommendHybrid,
} from "../../lib/ml";
import {
  recommendPersonalizedWithModernRatings,
  recommendSimilarModernMovies,
} from "../../lib/ml/modern-content";
import {
  getCloudLibrary,
  mergeGuestPreferencesToCloud,
  sanitizeValidCatalogMovieId,
} from "../../lib/supabase/preferences";
import {
  decodeTmdbMovieId,
  encodeTmdbMovieId,
  isTmdbCanonicalId,
  MAX_CANONICAL_MOVIE_ID,
  resetTmdbCacheForTests,
  resolveCanonicalMovieIdFromTmdbId,
  searchTmdbMovies,
  TMDB_ID_OFFSET,
} from "../../lib/tmdb";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3115;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function waitForServer(url: string, timeoutMs = 25_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Next.js server not ready at ${url}`);
}

describe("Phase 08H Canonical Identity, Bounds & Collision Safety", () => {
  it("prevents ID collisions between MovieLens IDs and TMDB canonical IDs", () => {
    const bounds = getCatalogBounds();
    assert.ok(bounds.maxYear >= new Date().getUTCFullYear());

    // Inception (TMDB 27205) exists in MovieLens -> maps back to MovieLens ID 79132
    const mlInception = getMovieByTmdbId(27205);
    assert.ok(mlInception);
    assert.equal(mlInception.movieId, 79132);
    assert.equal(resolveCanonicalMovieIdFromTmdbId(27205), 79132);

    // Oppenheimer (TMDB 872585) is post-2018 -> deterministic offset > 100M <= INT4 max
    const canonicalOpp = resolveCanonicalMovieIdFromTmdbId(872585);
    assert.equal(canonicalOpp, TMDB_ID_OFFSET + 872585);
    assert.equal(isTmdbCanonicalId(canonicalOpp), true);
    assert.equal(decodeTmdbMovieId(canonicalOpp), 872585);
    assert.ok(canonicalOpp <= MAX_CANONICAL_MOVIE_ID);
    assert.equal(encodeTmdbMovieId(872585), canonicalOpp);

    // Invalid IDs between 193,609 and 100,000,000 remain rejected
    assert.equal(sanitizeValidCatalogMovieId(9999999), null);
    assert.equal(sanitizeValidCatalogMovieId(99999999), null);
    assert.equal(sanitizeValidCatalogMovieId(79132), 79132);
    assert.equal(sanitizeValidCatalogMovieId(canonicalOpp), canonicalOpp);

    // Discover URL params permit post-2018 modern release years & feeds
    const parsed = parseDiscoverSearchParams(
      { feed: "trending", minYear: "2022", maxYear: String(bounds.maxYear) },
      { minYear: bounds.minYear, maxYear: bounds.maxYear, validGenres: bounds.genres }
    );
    assert.equal(parsed.feed, "trending");
    assert.equal(parsed.minYear, 2022);
    assert.equal(parsed.maxYear, bounds.maxYear);
  });

  it("deduplicates TMDB search hits against MovieLens and degrades cleanly on failure (Mocked)", async () => {
    resetTmdbCacheForTests();
    process.env.TMDB_READ_ACCESS_TOKEN = "mock-token-08h";
    try {
      const res = await searchTmdbMovies(
        "Oppenheimer",
        {},
        {
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                page: 1,
                total_pages: 1,
                total_results: 2,
                results: [
                  {
                    id: 27205, // Existing MovieLens film (Inception)
                    title: "Inception",
                    release_date: "2010-07-16",
                    genre_ids: [28, 878],
                    vote_average: 8.4,
                    vote_count: 35000,
                    popularity: 95,
                  },
                  {
                    id: 872585, // Modern TMDB film (Oppenheimer)
                    title: "Oppenheimer",
                    release_date: "2023-07-19",
                    genre_ids: [18, 36],
                    vote_average: 8.1,
                    vote_count: 9000,
                    popularity: 110,
                  },
                ],
              }),
              { status: 200 }
            ),
        }
      );

      assert.equal(res.hits.length, 2);
      assert.equal(res.hits[0]?.movie.movieId, 79132);
      assert.equal(res.hits[1]?.movie.movieId, TMDB_ID_OFFSET + 872585);
      assert.equal(res.hits[1]?.movie.year, 2023);

      // Simulate TMDB outage -> returns empty hits without throwing
      resetTmdbCacheForTests();
      const outage = await searchTmdbMovies(
        "Dune",
        {},
        {
          fetchImpl: async () => {
            throw new Error("Network down");
          },
          maxRetries: 0,
        }
      );
      assert.deepEqual(outage.hits, []);
    } finally {
      resetTmdbCacheForTests();
      delete process.env.TMDB_READ_ACCESS_TOKEN;
    }
  });

  it("persists, migrates, and hydrates mixed MovieLens + TMDB canonical IDs in Supabase library (Mocked)", async () => {
    const oppCanonical = TMDB_ID_OFFSET + 872585;
    const db = {
      watchlist: new Set<number>([318]),
      favorites: new Set<number>(),
      ratings: new Map<number, number>(),
    };

    const mockSupabase = {
      from: (table: string) => ({
        upsert: async (rows: Array<{ movie_id: number; rating?: number }>) => {
          if (table === "watchlist") for (const r of rows) db.watchlist.add(r.movie_id);
          if (table === "favorites") for (const r of rows) db.favorites.add(r.movie_id);
          if (table === "ratings") for (const r of rows) db.ratings.set(r.movie_id, r.rating ?? 5);
          return { error: null };
        },
        select: () => ({
          eq: () => ({
            range: async (from: number) => ({
              data:
                from > 0
                  ? []
                  : Array.from(db.ratings.entries()).map(([mid, r]) => ({
                      movie_id: mid,
                      rating: r,
                    })),
              error: null,
            }),
            order: () => ({
              range: async (from: number) => {
                if (from > 0) return { data: [], error: null };
                if (table === "watchlist") {
                  return {
                    data: Array.from(db.watchlist).map((id) => ({
                      movie_id: id,
                      created_at: "2026-12-27T00:00:00Z",
                    })),
                    error: null,
                  };
                }
                if (table === "favorites") {
                  return {
                    data: Array.from(db.favorites).map((id) => ({
                      movie_id: id,
                      created_at: "2026-12-27T00:00:00Z",
                    })),
                    error: null,
                  };
                }
                return {
                  data: Array.from(db.ratings.entries()).map(([id, r]) => ({
                    movie_id: id,
                    rating: r,
                    updated_at: "2026-12-27T00:00:00Z",
                  })),
                  error: null,
                };
              },
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    // Even without TMDB token configured, fallback hydration never loses the canonical movie row
    const merged = await mergeGuestPreferencesToCloud(mockSupabase, "user-modern", {
      watchlistIds: [318, oppCanonical],
      favoriteIds: [oppCanonical],
      ratings: { [oppCanonical]: 4.5, 9999999: 5.0 },
    });
    assert.equal(merged.library.stats.watchlistCount, 2);
    assert.equal(merged.library.stats.favoritesCount, 1);
    assert.equal(merged.library.ratings[oppCanonical], 4.5);
    assert.equal(merged.library.ratings[9999999], undefined);

    const hydrated = await getCloudLibrary(mockSupabase, "user-modern");
    assert.ok(hydrated.watchlist.some((m) => m.movieId === oppCanonical));
    assert.ok(hydrated.watchlist.some((m) => m.movieId === 318));
  });

  it("preserves trained ML parity and avoids fabricating CF scores for modern movies (Mocked)", async () => {
    // Trained-only ratings match recommendHybrid identically
    const direct = recommendHybrid({ userRatings: { 1: 5, 318: 4.5, 79132: 5 }, topN: 10 });
    const viaModernRouter = await recommendPersonalizedWithModernRatings({
      mode: "hybrid",
      userRatings: { 1: 5, 318: 4.5, 79132: 5 },
      topN: 10,
    });
    assert.deepEqual(
      viaModernRouter.map((m) => m.movieId),
      direct.map((m) => m.movieId)
    );

    // Pure modern ratings generate honest content-based recommendations with undefined cfScore
    resetTmdbCacheForTests();
    process.env.TMDB_READ_ACCESS_TOKEN = "mock-token-08h";
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/movie/872585/recommendations") || url.includes("/movie/872585/similar")) {
        return new Response(
          JSON.stringify({
            page: 1,
            total_pages: 1,
            total_results: 1,
            results: [
              {
                id: 693134,
                title: "Dune: Part Two",
                release_date: "2024-02-27",
                genre_ids: [878, 12],
                overview: "Paul Atreides unites with Chani and the Fremen.",
                vote_average: 8.2,
                vote_count: 5000,
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/movie/872585?")) {
        return new Response(
          JSON.stringify({
            id: 872585,
            title: "Oppenheimer",
            release_date: "2023-07-19",
            runtime: 181,
            genres: [{ id: 18, name: "Drama" }, { id: 36, name: "History" }],
            overview: "The story of J. Robert Oppenheimer and the atomic bomb.",
            vote_average: 8.1,
            vote_count: 9000,
            keywords: { keywords: [{ id: 1, name: "atomic bomb" }, { id: 2, name: "scientist" }] },
            credits: {
              cast: [{ id: 1, name: "Cillian Murphy", character: "Oppenheimer", order: 0 }],
              crew: [{ id: 2, name: "Christopher Nolan", job: "Director" }],
            },
            videos: { results: [] },
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    try {
      const oppId = TMDB_ID_OFFSET + 872585;
      const similar = await recommendSimilarModernMovies(oppId, 12);
      assert.ok(similar.length >= 6);
      assert.equal(similar.some((m) => m.movieId === oppId), false);
      assert.equal(similar[0]?.cfScore, undefined);
      assert.ok(similar[0]?.reason.includes("Modern content match"));

      const personalized = await recommendPersonalizedWithModernRatings({
        mode: "hybrid",
        userRatings: { [oppId]: 5.0 },
        topN: 12,
      });
      assert.ok(personalized.length >= 6);
      assert.equal(personalized.some((m) => m.movieId === oppId), false);
      for (const item of personalized) {
        if (isTmdbCanonicalId(item.movieId)) {
          assert.equal(item.cfScore, undefined);
          assert.equal(item.predictedRating, undefined);
        }
      }
    } finally {
      globalThis.fetch = prevFetch;
      resetTmdbCacheForTests();
      delete process.env.TMDB_READ_ACCESS_TOKEN;
    }
  });
});

describe("Phase 08H Hybrid Search, Live 10-Title Verification & SSR Routes (Next.js Production Server)", () => {
  let port = 3115;
  let baseUrl = "";
  let serverProc: ReturnType<typeof spawn> | null = null;
  let hasLiveToken = false;

  before(async () => {
    const envLocalPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(envLocalPath);
    }
    hasLiveToken = Boolean(process.env.TMDB_READ_ACCESS_TOKEN?.trim());

    assert.ok(
      fs.existsSync(path.join(process.cwd(), ".next", "BUILD_ID")),
      "Run npm run build before integration tests"
    );

    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(
      process.execPath,
      [
        path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next"),
        "start",
        "-p",
        String(port),
      ],
      {
        cwd: process.cwd(),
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

  it("finds all 10 required global & regional movies via /api/search when live TMDB is configured", async () => {
    const classicAndModernTargets = [
      { query: "Interstellar 2014", expectYear: 2014, mustMatch: /interstellar/i },
      { query: "Inception 2010", expectYear: 2010, mustMatch: /inception/i },
    ];

    for (const target of classicAndModernTargets) {
      const res = await fetch(
        `${baseUrl}/api/search?q=${encodeURIComponent(target.query)}&limit=10`
      );
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        items: Array<{ movieId: number; cleanTitle: string; year: number | null }>;
      };
      const found = data.items.find(
        (m) => target.mustMatch.test(m.cleanTitle) && m.year === target.expectYear
      );
      assert.ok(found, `Expected classic title match for ${target.query}`);
    }

    if (!hasLiveToken) return;

    const liveModernTargets = [
      { query: "Avengers: Endgame 2019", mustMatch: /avengers.*endgame/i, expectYear: 2019 },
      { query: "Oppenheimer 2023", mustMatch: /oppenheimer/i, expectYear: 2023 },
      { query: "Dune: Part Two 2024", mustMatch: /dune.*part two/i, expectYear: 2024 },
      { query: "F1 2025", mustMatch: /^f1$/i, expectYear: 2025 },
      { query: "Jawan 2023", mustMatch: /jawan/i, expectYear: 2023 },
      { query: "Animal 2023", mustMatch: /animal/i, expectYear: 2023 },
      { query: "Pushpa 2: The Rule 2024", mustMatch: /pushpa 2/i, expectYear: 2024 },
      { query: "Kantara 2022", mustMatch: /kantara/i, expectYear: 2022 },
    ];

    let oppenheimerMovieId: number | null = null;
    const summaryLog: Array<{ query: string; movieId: number; title: string; year: number | null }> = [];

    for (const target of liveModernTargets) {
      const res = await fetch(
        `${baseUrl}/api/search?q=${encodeURIComponent(target.query)}&limit=10`
      );
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        items: Array<{ movieId: number; cleanTitle: string; year: number | null }>;
      };
      const found = data.items.find(
        (m) =>
          target.mustMatch.test(m.cleanTitle) &&
          (m.year === target.expectYear || m.year === target.expectYear - 1 || m.year === target.expectYear + 1)
      );
      assert.ok(found, `Expected live TMDB search hit for ${target.query}`);
      if (/oppenheimer/i.test(target.query)) {
        oppenheimerMovieId = found.movieId;
      }
      summaryLog.push({
        query: target.query,
        movieId: found.movieId,
        title: found.cleanTitle,
        year: found.year,
      });
    }

    console.log(`[LIVE_10_TITLES] ${JSON.stringify(summaryLog)}`);

    // Verify full dedicated SSR movie page & similar API for Oppenheimer (2023)
    if (oppenheimerMovieId) {
      const detailRes = await fetch(`${baseUrl}/movie/${oppenheimerMovieId}`);
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.ok(detailHtml.includes("Oppenheimer"));

      const simRes = await fetch(`${baseUrl}/api/movies/${oppenheimerMovieId}/similar?limit=12`);
      assert.equal(simRes.status, 200);
      const simJson = (await simRes.json()) as { items: Array<{ movieId: number }> };
      assert.ok(simJson.items.length >= 6);
      assert.equal(simJson.items.some((m) => m.movieId === oppenheimerMovieId), false);
    }

    // Verify Trending feed & Discover SSR modern year filter
    const trendingRes = await fetch(`${baseUrl}/api/search?feed=trending`);
    assert.equal(trendingRes.status, 200);
    const trendingJson = (await trendingRes.json()) as { items: Array<{ movieId: number }> };
    assert.ok(trendingJson.items.length >= 10);

    const discoverModern = await fetch(`${baseUrl}/discover?minYear=2023`);
    assert.equal(discoverModern.status, 200);
  });
});
