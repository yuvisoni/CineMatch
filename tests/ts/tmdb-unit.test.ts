import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { recommendHybrid } from "../../lib/ml";
import {
  buildBackdropUrl,
  buildPosterUrl,
  buildProfileUrl,
  enrichMoviesBatch,
  getMovieTmdbDetailsByMovieId,
  getOrDedupeCached,
  getTmdbCacheStats,
  resetTmdbCacheForTests,
  sanitizeTmdbImagePath,
  selectPrioritizedTrailers,
  TmdbClientError,
  tmdbFetchJson,
  type TmdbApiVideo,
} from "../../lib/tmdb";

const FAKE_SECRET = "test-secret-token-should-never-leak";

afterEach(() => {
  resetTmdbCacheForTests();
  delete process.env.TMDB_READ_ACCESS_TOKEN;
});

describe("TMDB Client, Caching, Trailers, Images & Resilience (Mocked)", () => {
  it("builds safe HTTPS TMDB image URLs and rejects invalid/external paths", () => {
    assert.equal(
      buildPosterUrl("/abc123.jpg", "w342"),
      "https://image.tmdb.org/t/p/w342/abc123.jpg"
    );
    assert.equal(
      buildPosterUrl("/abc123.jpg", "w500"),
      "https://image.tmdb.org/t/p/w500/abc123.jpg"
    );
    assert.equal(
      buildPosterUrl("/abc123.jpg", "w780"),
      "https://image.tmdb.org/t/p/w780/abc123.jpg"
    );
    assert.equal(
      buildBackdropUrl("/back99.jpg", "w1280"),
      "https://image.tmdb.org/t/p/w1280/back99.jpg"
    );
    assert.equal(
      buildProfileUrl("/cast77.jpg", "w185"),
      "https://image.tmdb.org/t/p/w185/cast77.jpg"
    );
    assert.equal(sanitizeTmdbImagePath("https://evil.com/x.jpg"), null);
    assert.equal(sanitizeTmdbImagePath("/../../etc/passwd"), null);
    assert.equal(sanitizeTmdbImagePath(null), null);
  });

  it("prioritizes official YouTube trailers, other trailers, then official teasers", () => {
    const videos: TmdbApiVideo[] = [
      {
        id: "1",
        key: "bad key with spaces",
        name: "Invalid",
        site: "YouTube",
        type: "Trailer",
        official: true,
      },
      {
        id: "2",
        key: "teaserOff1",
        name: "Official Teaser",
        site: "YouTube",
        type: "Teaser",
        official: true,
        published_at: "2020-01-01T00:00:00Z",
      },
      {
        id: "3",
        key: "unofficial1",
        name: "Fan Mirror Trailer",
        site: "YouTube",
        type: "Trailer",
        official: false,
        published_at: "2020-05-01T00:00:00Z",
      },
      {
        id: "4",
        key: "officialTr1",
        name: "Main Trailer",
        site: "YouTube",
        type: "Trailer",
        official: true,
        published_at: "2020-02-01T00:00:00Z",
      },
      {
        id: "5",
        key: "vimeo99999",
        name: "Vimeo Trailer",
        site: "Vimeo",
        type: "Trailer",
        official: true,
      },
    ];

    const res = selectPrioritizedTrailers(videos);
    assert.equal(res.trailers.length, 3);
    assert.equal(res.primaryTrailer?.key, "officialTr1");
    assert.deepEqual(
      res.trailers.map((t) => t.key),
      ["officialTr1", "unofficial1", "teaserOff1"]
    );
  });

  it("handles HTTP 401 and 403 without retrying or leaking credentials", async () => {
    process.env.TMDB_READ_ACCESS_TOKEN = FAKE_SECRET;
    let calls = 0;

    await assert.rejects(
      () =>
        tmdbFetchJson("/movie/27205", {
          fetchImpl: async () => {
            calls += 1;
            return new Response(JSON.stringify({ status_message: "Invalid API key" }), {
              status: 401,
            });
          },
          sleepImpl: async () => {},
        }),
      (err: unknown) => {
        assert.ok(err instanceof TmdbClientError);
        assert.equal(err.status, 401);
        assert.equal(err.code, "TMDB_UNAUTHORIZED");
        assert.ok(!err.message.includes(FAKE_SECRET));
        assert.ok(!JSON.stringify(err).includes(FAKE_SECRET));
        return true;
      }
    );
    assert.equal(calls, 1);

    await assert.rejects(
      () =>
        tmdbFetchJson("/movie/27205", {
          fetchImpl: async () => new Response("Forbidden", { status: 403 }),
          sleepImpl: async () => {},
        }),
      (err: unknown) => err instanceof TmdbClientError && err.code === "TMDB_FORBIDDEN"
    );
  });

  it("respects Retry-After on HTTP 429 and retries transient 5xx with backoff", async () => {
    process.env.TMDB_READ_ACCESS_TOKEN = FAKE_SECRET;
    const sleepCalls: number[] = [];
    let attempt = 0;

    const data = await tmdbFetchJson<{ id: number }>("/movie/862", {
      maxRetries: 2,
      baseDelayMs: 50,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      fetchImpl: async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response("Rate limited", {
            status: 429,
            headers: { "Retry-After": "1" },
          });
        }
        if (attempt === 2) {
          return new Response("Upstream error", { status: 503 });
        }
        return new Response(JSON.stringify({ id: 862 }), { status: 200 });
      },
    });

    assert.equal(data.id, 862);
    assert.equal(attempt, 3);
    assert.equal(sleepCalls[0], 1000);
    assert.equal(sleepCalls[1], 100);
  });

  it("handles network timeouts cleanly via AbortController", async () => {
    process.env.TMDB_READ_ACCESS_TOKEN = FAKE_SECRET;
    let attempts = 0;

    await assert.rejects(
      () =>
        tmdbFetchJson("/movie/603", {
          timeoutMs: 20,
          maxRetries: 1,
          baseDelayMs: 5,
          sleepImpl: async () => {},
          fetchImpl: async (_url, init) => {
            attempts += 1;
            return new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => {
                const abortErr = new Error("The operation was aborted");
                abortErr.name = "AbortError";
                reject(abortErr);
              });
            });
          },
        }),
      (err: unknown) =>
        err instanceof TmdbClientError &&
        err.code === "TMDB_TIMEOUT" &&
        err.status === 504
    );

    assert.equal(attempts, 2);
  });

  it("deduplicates concurrent in-flight requests and caches hits & negative 404s", async () => {
    let upstreamCount = 0;
    const [a, b, c] = await Promise.all([
      getOrDedupeCached("test:key:1", 60_000, async () => {
        upstreamCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { ok: true };
      }),
      getOrDedupeCached("test:key:1", 60_000, async () => {
        upstreamCount += 1;
        return { ok: true };
      }),
      getOrDedupeCached("test:key:1", 60_000, async () => {
        upstreamCount += 1;
        return { ok: true };
      }),
    ]);

    assert.equal(upstreamCount, 1);
    assert.deepEqual(a, { ok: true });
    assert.deepEqual(b, { ok: true });
    assert.deepEqual(c, { ok: true });

    await getOrDedupeCached("test:key:1", 60_000, async () => {
      upstreamCount += 1;
      return { ok: false };
    });
    assert.equal(upstreamCount, 1);

    const stats = getTmdbCacheStats();
    assert.equal(stats.dedupedInFlight, 2);
    assert.equal(stats.hits, 1);
  });

  it("gracefully handles missing TMDB IDs and preserves batch enrichment ordering & ML ranking", async () => {
    process.env.TMDB_READ_ACCESS_TOKEN = FAKE_SECRET;

    // Movie 791 has tmdbId=null in ml-latest-small
    const missing = await getMovieTmdbDetailsByMovieId(791, {
      fetchImpl: async () => {
        throw new Error("Should not call TMDB when tmdbId is null");
      },
    });
    assert.equal(missing.exists, true);
    if (missing.exists) {
      assert.equal(missing.tmdbStatus, "missing_tmdb_id");
      assert.equal(missing.tmdb, null);
    }

    // Verify recommendation ordering is preserved and partial failures never drop items
    const recs = recommendHybrid({
      userRatings: { 1: 5.0, 260: 5.0, 2571: 4.5 },
      userId: null,
      contentWeight: 0.7,
      topN: 5,
    });
    const inputOrder = [recs[0]!.movieId, 791, recs[1]!.movieId, 9999999, recs[0]!.movieId];

    const enriched = await enrichMoviesBatch(inputOrder, {
      concurrency: 3,
      requestOptions: {
        maxRetries: 0,
        fetchImpl: async (url) => {
          const u = String(url);
          if (u.includes(`/movie/${recs[0]!.tmdbId}`)) {
            return new Response(
              JSON.stringify({
                id: recs[0]!.tmdbId,
                title: recs[0]!.cleanTitle,
                poster_path: "/poster0.jpg",
                backdrop_path: "/back0.jpg",
                vote_average: 7.8,
                vote_count: 1000,
              }),
              { status: 200 }
            );
          }
          return new Response("Not found", { status: 404 });
        },
      },
    });

    assert.deepEqual(
      enriched.map((e) => e.movieId),
      inputOrder
    );
    assert.equal(enriched[0]?.status, "ok");
    assert.equal(enriched[1]?.status, "missing_tmdb_id");
    assert.equal(enriched[2]?.status, "not_found");
    assert.equal(enriched[3]?.status, "not_found");
    assert.equal(enriched[4]?.status, "ok");
  });
});
