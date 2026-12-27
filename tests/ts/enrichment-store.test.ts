import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { mergeDisplayWithCard, type DisplayMovie } from "../../components/home/types";
import {
  getEnrichmentRecord,
  ingestDetailsEnrichment,
  requestEnrichment,
  resetClientEnrichmentStoreForTests,
  retryEnrichMovie,
  seedEnrichedMovies,
} from "../../lib/tmdb/client-enrichment-store";
import type { TmdbCardEnrichment } from "../../types";

function makeCard(
  movieId: number,
  status: TmdbCardEnrichment["status"],
  posterPath: string | null = status === "ok" ? `/p${movieId}.jpg` : null
): TmdbCardEnrichment {
  return {
    movieId,
    tmdbId: status === "missing_tmdb_id" ? null : movieId + 1000,
    status,
    title: `Movie ${movieId}`,
    posterPath,
    posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : null,
    backdropPath: status === "ok" ? `/b${movieId}.jpg` : null,
    backdropUrl: status === "ok" ? `https://image.tmdb.org/t/p/w1280/b${movieId}.jpg` : null,
    releaseDate: "2001-01-01",
    runtime: 120,
    genres: ["Drama"],
    tmdbRating: status === "ok" ? 8.1 : null,
    tmdbVoteCount: status === "ok" ? 1000 : 0,
    overview: status === "ok" ? "Overview" : null,
  };
}

beforeEach(() => {
  resetClientEnrichmentStoreForTests();
});

describe("Shared Client Movie Enrichment Store Regression Tests", () => {
  it("handles partial batch failures and retries transient unavailable items without caching errors", async () => {
    let callCount = 0;

    const mockFetch: typeof fetch = async (_url, init) => {
      callCount += 1;
      const body = JSON.parse(String(init?.body)) as { movieIds: number[] };

      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            items: body.movieIds.map((id) =>
              id === 4973 ? makeCard(id, "unavailable") : makeCard(id, "ok")
            ),
          }),
          { status: 200 }
        );
      }

      // Second round succeeds for the failed movie 4973
      return new Response(
        JSON.stringify({
          items: body.movieIds.map((id) => makeCard(id, "ok")),
        }),
        { status: 200 }
      );
    };

    await requestEnrichment([1, 4973, 1270], {
      deps: { fetchImpl: mockFetch, sleepImpl: async () => {} },
    });

    assert.equal(callCount, 2);
    assert.equal(getEnrichmentRecord(1)?.status, "ok");
    assert.equal(getEnrichmentRecord(4973)?.status, "ok");
    assert.equal(getEnrichmentRecord(4973)?.data?.posterPath, "/p4973.jpg");
    assert.equal(getEnrichmentRecord(1270)?.status, "ok");
  });

  it("deduplicates concurrent enrichment requests for the same movie IDs", async () => {
    let upstreamBatches = 0;
    const mockFetch: typeof fetch = async (_url, init) => {
      upstreamBatches += 1;
      await new Promise((r) => setTimeout(r, 15));
      const body = JSON.parse(String(init?.body)) as { movieIds: number[] };
      return new Response(
        JSON.stringify({
          items: body.movieIds.map((id) => makeCard(id, "ok")),
        }),
        { status: 200 }
      );
    };

    await Promise.all([
      requestEnrichment([4973, 5618], {
        deps: { fetchImpl: mockFetch, sleepImpl: async () => {} },
      }),
      requestEnrichment([4973, 5618, 1270], {
        deps: { fetchImpl: mockFetch, sleepImpl: async () => {} },
      }),
    ]);

    // First call sends [4973, 5618]; second call deduplicates those and only requests [1270]
    assert.equal(upstreamBatches, 2);
    assert.equal(getEnrichmentRecord(4973)?.status, "ok");
    assert.equal(getEnrichmentRecord(5618)?.status, "ok");
    assert.equal(getEnrichmentRecord(1270)?.status, "ok");

    // Subsequent call for already-ok records performs 0 upstream requests
    await requestEnrichment([4973, 5618, 1270], {
      deps: { fetchImpl: mockFetch, sleepImpl: async () => {} },
    });
    assert.equal(upstreamBatches, 2);
  });

  it("splits oversized batches into <= 50-item chunks", async () => {
    const batchSizes: number[] = [];
    const mockFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { movieIds: number[] };
      batchSizes.push(body.movieIds.length);
      return new Response(
        JSON.stringify({
          items: body.movieIds.map((id) => makeCard(id, "ok")),
        }),
        { status: 200 }
      );
    };

    const ids = Array.from({ length: 115 }, (_, i) => i + 1);
    await requestEnrichment(ids, {
      deps: { fetchImpl: mockFetch, sleepImpl: async () => {} },
    });

    assert.deepEqual(batchSizes, [50, 50, 15]);
    assert.equal(getEnrichmentRecord(115)?.status, "ok");
  });

  it("recovers via manual retry after HTTP 429 / 5xx exhaustion and respects Retry-After", async () => {
    const sleeps: number[] = [];
    let round = 0;

    const fail429Fetch: typeof fetch = async () => {
      round += 1;
      return new Response("Rate limit", {
        status: 429,
        headers: { "Retry-After": "1" },
      });
    };

    await requestEnrichment([2028], {
      deps: {
        fetchImpl: fail429Fetch,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
      },
    });

    assert.equal(round, 2);
    assert.equal(sleeps[0], 1000);
    assert.equal(getEnrichmentRecord(2028)?.status, "unavailable");

    // Manual retry succeeds cleanly
    await retryEnrichMovie(2028, {
      fetchImpl: async () =>
        new Response(JSON.stringify({ items: [makeCard(2028, "ok")] }), {
          status: 200,
        }),
      sleepImpl: async () => {},
    });

    assert.equal(getEnrichmentRecord(2028)?.status, "ok");
    assert.equal(getEnrichmentRecord(2028)?.data?.posterPath, "/p2028.jpg");
  });

  it("never overwrites valid posterPath with null and shares Quick View details back to cards", async () => {
    const initialMovie: DisplayMovie = {
      movieId: 4973,
      title: "Amelie (2001)",
      cleanTitle: "Amélie",
      year: 2001,
      genres: ["Comedy", "Romance"],
      voteAverage: 4.18,
      voteCount: 120,
      weightedRating: 4.1,
      tmdbId: 194,
      posterPath: "/existingPoster.jpg",
      backdropPath: "/existingBackdrop.jpg",
      tmdbRating: 7.9,
      overview: "Initial overview",
      runtime: 122,
      hybridScore: 0.87,
      reason: "Hybrid match",
    };

    seedEnrichedMovies([initialMovie]);

    // Simulate failed or null-poster update attempting to overwrite
    ingestDetailsEnrichment(4973, "unavailable", null);
    assert.equal(
      getEnrichmentRecord(4973)?.data?.posterPath,
      "/existingPoster.jpg"
    );

    // Quick View details for an unenriched movie updates the shared store
    ingestDetailsEnrichment(541, "ok", {
      tmdbId: 78,
      title: "Blade Runner",
      originalTitle: "Blade Runner",
      posterPath: "/bladePoster.jpg",
      posterUrl: "https://image.tmdb.org/t/p/w500/bladePoster.jpg",
      backdropPath: "/bladeBack.jpg",
      backdropUrl: "https://image.tmdb.org/t/p/w1280/bladeBack.jpg",
      overview: "Replicants",
      tagline: "Man has made his match",
      releaseDate: "1982-06-25",
      runtime: 117,
      genres: ["Sci-Fi", "Drama"],
      tmdbRating: 7.9,
      tmdbVoteCount: 13000,
      originalLanguage: "en",
      productionCompanies: [],
      director: "Ridley Scott",
    });

    const card = getEnrichmentRecord(541)?.data;
    assert.equal(card?.posterPath, "/bladePoster.jpg");

    // Merging preserves ML scores (hybridScore, reason)
    const merged = mergeDisplayWithCard(initialMovie, makeCard(4973, "ok", null));
    assert.equal(merged.posterPath, "/existingPoster.jpg");
    assert.equal(merged.hybridScore, 0.87);
    assert.equal(merged.reason, "Hybrid match");
  });
});
