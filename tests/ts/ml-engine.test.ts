import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getAllGenres,
  getHealthStatus,
  getHighestRatedMovies,
  getInsightsData,
  getMovieById,
  getPopularMovies,
  isKnownUser,
  loadMlState,
  predictRating,
  recommendCollaborative,
  recommendFromProfile,
  recommendHybrid,
  recommendSimilarMovies,
  resetMlCacheForTests,
  searchMovies,
} from "../../lib/ml";

describe("TypeScript ML Inference Engine Unit Tests", () => {
  it("loads artifacts lazily and caches state per server instance", () => {
    resetMlCacheForTests();
    const s1 = loadMlState();
    const s2 = loadMlState();
    assert.strictEqual(s1, s2);
    assert.equal(s1.catalog.movies.length, 9742);
    assert.equal(s1.svd.nUsers, 610);
    assert.equal(s1.svd.nFactors, 50);

    const health = getHealthStatus();
    assert.equal(health.status, "ok");
    assert.equal(health.counts.movies, 9742);
  });

  it("looks up individual movies and represents missing TMDB IDs as null", () => {
    const toyStory = getMovieById(1);
    assert.ok(toyStory);
    assert.equal(toyStory.cleanTitle, "Toy Story");
    assert.equal(toyStory.tmdbId, 862);
    assert.equal(toyStory.year, 1995);

    const missingTmdb = getMovieById(791);
    assert.ok(missingTmdb);
    assert.equal(missingTmdb.tmdbId, null);
    assert.equal(missingTmdb.imdbId, "tt0113610");

    assert.equal(getMovieById(99999999), null);
    assert.equal(getMovieById(-5), null);
  });

  it("returns sorted genres and supports popular / Bayesian rankings with pagination", () => {
    const genres = getAllGenres();
    assert.ok(genres.length >= 18);
    assert.ok(genres.includes("Sci-Fi"));
    assert.ok(!genres.includes("(no genres listed)"));

    const p1 = getPopularMovies({ page: 1, limit: 5 });
    const p2 = getPopularMovies({ page: 2, limit: 5 });
    assert.equal(p1.items.length, 5);
    assert.equal(p2.items.length, 5);
    assert.notEqual(p1.items[0]?.movieId, p2.items[0]?.movieId);
    assert.ok((p1.items[0]?.voteCount ?? 0) >= (p2.items[0]?.voteCount ?? 0));

    const topRated = getHighestRatedMovies({ limit: 10 });
    assert.equal(topRated.items.length, 10);
    for (const m of topRated.items) {
      assert.ok(m.voteCount >= 20, `Expected Bayesian safeguard voteCount >= 20 for ${m.cleanTitle}`);
    }
  });

  it("supports fuzzy unicode search, year filtering, and sorting", () => {
    const amelie = searchMovies({ query: "Amelie", limit: 5 });
    assert.ok(amelie.items.length > 0);
    assert.ok(amelie.items.some((m) => m.movieId === 4973));

    const filtered = searchMovies({
      genre: "Sci-Fi",
      minYear: 1995,
      maxYear: 2005,
      minRating: 3.5,
      sort: "weighted",
      limit: 10,
    });
    assert.ok(filtered.items.length > 0);
    for (const m of filtered.items) {
      assert.ok(m.genres.includes("Sci-Fi"));
      assert.ok(m.voteAverage >= 3.5);
      if (m.year !== null) {
        assert.ok(m.year >= 1995 && m.year <= 2005);
      }
    }
  });

  it("computes TF-IDF content similarity excluding the input movie", () => {
    const recs = recommendSimilarMovies(1, 10);
    assert.equal(recs.length, 10);
    assert.ok(!recs.some((r) => r.movieId === 1));
    assert.ok((recs[0]?.similarityScore ?? 0) > 0);

    assert.throws(() => recommendSimilarMovies("Nonexistent Alien Movie 99999"), /not found/i);
  });

  it("handles empty and populated personalized content profiles", () => {
    assert.deepEqual(recommendFromProfile({}, 10), []);

    const recs = recommendFromProfile({ 2571: 5.0, 260: 5.0 }, 10);
    assert.equal(recs.length, 10);
    assert.ok(!recs.some((r) => r.movieId === 2571 || r.movieId === 260));
  });

  it("computes clamped SVD predictions and excludes already-rated movies in CF", () => {
    assert.equal(isKnownUser(1), true);
    assert.equal(isKnownUser(999999), false);

    const pred = predictRating(1, 318);
    assert.ok(pred >= 0.5 && pred <= 5.0);

    const state = loadMlState();
    const seen = state.userRatingsById.get(1);
    assert.ok(seen && seen.size > 0);

    const cfRecs = recommendCollaborative({ userId: 1, topN: 15 });
    assert.equal(cfRecs.length, 15);
    for (const r of cfRecs) {
      assert.ok(!seen.has(r.movieId), `Leaked seen movie ${r.movieId}`);
    }
  });

  it("computes hybrid recommendations for both known users and cold-start visitors", () => {
    assert.deepEqual(recommendHybrid({ userRatings: {}, userId: null }), []);

    const cold = recommendHybrid({
      userRatings: { 1: 5.0, 260: 5.0, 2571: 4.5 },
      userId: null,
      contentWeight: 0.7,
      topN: 10,
    });
    assert.equal(cold.length, 10);
    for (const r of cold) {
      assert.ok(r.reason.includes("Cold-Start"));
      assert.ok((r.hybridScore ?? 0) >= 0 && (r.hybridScore ?? 0) <= 1);
    }

    const state = loadMlState();
    const u1Map = state.userRatingsById.get(1)!;
    const u1Ratings: Record<number, number> = {};
    for (const [mid, rating] of u1Map.entries()) {
      u1Ratings[mid] = rating;
    }

    const knownRecs = recommendHybrid({
      userRatings: u1Ratings,
      userId: 1,
      contentWeight: 0.4,
      topN: 10,
    });
    assert.equal(knownRecs.length, 10);
    for (const r of knownRecs) {
      assert.ok(!u1Map.has(r.movieId));
      assert.ok(r.reason.includes("Hybrid match"));
    }
  });

  it("builds dataset analytics and loads evaluation benchmarks", () => {
    const insights = getInsightsData();
    assert.equal(insights.analytics.totalMovies, 9742);
    assert.equal(insights.analytics.totalUsers, 610);
    assert.equal(insights.analytics.totalRatings, 100836);
    assert.ok(insights.analytics.ratingDistribution.length > 0);
    assert.ok(insights.analytics.genreDistribution.length > 0);
    assert.ok(insights.evaluation.rating_prediction.svd_collaborative.rmse < 0.9);
  });
});
