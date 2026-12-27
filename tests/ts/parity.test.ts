import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  getHighestRatedMovies,
  getMovieById,
  getPopularMovies,
  getUserRatingsInternal,
  predictRating,
  recommendCollaborative,
  recommendFromProfile,
  recommendHybrid,
  recommendSimilarMovies,
  searchMovies,
} from "../../lib/ml";

interface PyRecItem {
  movieId: number;
  similarity_score?: number;
  predicted_rating?: number;
  content_score?: number;
  cf_score?: number;
  hybrid_score?: number;
  estimated_stars?: number;
  tmdbId: number | null;
}

interface ParityReference {
  similarityById: Record<string, PyRecItem[]>;
  similarityByQuery: Record<string, PyRecItem[]>;
  collaborativeUsers: Record<string, PyRecItem[]>;
  profiles: Record<string, Record<string, number>>;
  profileContent: Record<string, PyRecItem[]>;
  hybridKnown: Record<string, Record<string, PyRecItem[]>>;
  hybridColdStart: Record<string, PyRecItem[]>;
  popularAll: Array<{ movieId: number; vote_count: number }>;
  popularScifi: Array<{ movieId: number; vote_count: number }>;
  highestAll: Array<{ movieId: number; weighted_rating: number }>;
  highestDrama: Array<{ movieId: number; weighted_rating: number }>;
  searchCases: Array<{
    name: string;
    query: string;
    genre: string | null;
    year_range: [number, number] | null;
    min_rating: number;
    limit: number;
  }>;
  searchRefs: Record<string, number[]>;
  missingTmdbIds: number[];
}

const SCORE_TOLERANCE = 1e-4;

let tmpDir = "";
let refPath = "";
let ref: ParityReference;

function top10Overlap(a: number[], b: number[]): number {
  const setB = new Set(b);
  let hits = 0;
  for (const id of a) {
    if (setB.has(id)) hits += 1;
  }
  return a.length === 0 && b.length === 0 ? 1 : hits / Math.max(a.length, b.length);
}

describe("Python MovieService vs TypeScript Inference Engine Parity", () => {
  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cinematch-parity-"));
    refPath = path.join(tmpDir, "parity_ref.json");
    const pythonExe = path.join(
      process.cwd(),
      ".venv",
      "Scripts",
      "python.exe"
    );
    const scriptPath = path.join(
      process.cwd(),
      "scripts",
      "generate_parity_reference.py"
    );
    execFileSync(pythonExe, [scriptPath, "--out", refPath], {
      cwd: process.cwd(),
      stdio: "pipe",
    });
    ref = JSON.parse(fs.readFileSync(refPath, "utf-8")) as ParityReference;
  });

  after(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("matches 55 movie similarity queries by ID and 5 by title query", () => {
    let maxScoreErr = 0;
    let exactOrderMatches = 0;
    let strictlyAboveTieExactMatches = 0;
    let strictlyAboveTieTotal = 0;
    let totalOverlap = 0;

    const queries: Array<{ key: string | number; expected: PyRecItem[] }> = [
      ...Object.entries(ref.similarityById).map(([id, expected]) => ({
        key: Number(id),
        expected,
      })),
      ...Object.entries(ref.similarityByQuery).map(([q, expected]) => ({
        key: q,
        expected,
      })),
    ];

    assert.ok(queries.length >= 60);

    for (const { key, expected } of queries) {
      const actual = recommendSimilarMovies(key, 10);
      assert.equal(actual.length, expected.length);

      const actualIds = actual.map((r) => r.movieId);
      const expectedIds = expected.map((r) => r.movieId);
      totalOverlap += top10Overlap(actualIds, expectedIds);

      if (JSON.stringify(actualIds) === JSON.stringify(expectedIds)) {
        exactOrderMatches += 1;
      }

      // Ranks whose score is unique (not tied with adjacent ranks or cutoff) must match Python movieId 1:1
      const scoreCounts = new Map<number, number>();
      for (const item of expected) {
        const s = item.similarity_score ?? 0;
        scoreCounts.set(s, (scoreCounts.get(s) ?? 0) + 1);
      }
      const cutoffScore = expected[expected.length - 1]?.similarity_score ?? 0;
      for (let i = 0; i < actual.length; i += 1) {
        const tsScore = actual[i]?.similarityScore ?? 0;
        const pyScore = expected[i]?.similarity_score ?? 0;
        const diff = Math.abs(tsScore - pyScore);
        if (diff > maxScoreErr) maxScoreErr = diff;
        assert.ok(
          diff <= SCORE_TOLERANCE,
          `Similarity score mismatch for ${key} rank ${i}: ts=${tsScore} py=${pyScore}`
        );

        const isUniqueInTop10 = (scoreCounts.get(pyScore) ?? 0) === 1;
        if (isUniqueInTop10 && pyScore > cutoffScore + 1e-4) {
          strictlyAboveTieTotal += 1;
          if (actual[i]?.movieId === expected[i]?.movieId) {
            strictlyAboveTieExactMatches += 1;
          }
          assert.equal(
            actual[i]?.movieId,
            expected[i]?.movieId,
            `Non-tied movieId mismatch for ${key} rank ${i}`
          );
        }
      }
    }

    const avgOverlap = totalOverlap / queries.length;
    console.log(
      `[PARITY][Similarity] queries=${queries.length} scoreAgreement=100.00% nonTiedOrder=${strictlyAboveTieExactMatches}/${strictlyAboveTieTotal} rawExactOrder=${exactOrderMatches}/${queries.length} avgTop10Overlap=${(avgOverlap * 100).toFixed(2)}% maxErr=${maxScoreErr.toExponential(3)}`
    );
    assert.equal(strictlyAboveTieExactMatches, strictlyAboveTieTotal);
  });

  it("matches 25 historical users in SVD collaborative filtering", () => {
    const entries = Object.entries(ref.collaborativeUsers);
    assert.ok(entries.length >= 20);

    let maxRatingErr = 0;
    let exactOrderMatches = 0;
    let totalOverlap = 0;

    for (const [uidStr, expected] of entries) {
      const uid = Number(uidStr);
      const actual = recommendCollaborative({ userId: uid, topN: 10 });
      assert.equal(actual.length, expected.length);

      const actualIds = actual.map((r) => r.movieId);
      const expectedIds = expected.map((r) => r.movieId);
      totalOverlap += top10Overlap(actualIds, expectedIds);

      if (JSON.stringify(actualIds) === JSON.stringify(expectedIds)) {
        exactOrderMatches += 1;
      }

      for (let i = 0; i < actual.length; i += 1) {
        const diff = Math.abs(
          (actual[i]?.predictedRating ?? 0) -
            (expected[i]?.predicted_rating ?? 0)
        );
        if (diff > maxRatingErr) maxRatingErr = diff;
        assert.ok(
          diff <= 0.01 + 1e-6,
          `CF rating mismatch for user ${uid} rank ${i}: ts=${actual[i]?.predictedRating} py=${expected[i]?.predicted_rating}`
        );
      }
    }

    const avgOverlap = totalOverlap / entries.length;
    console.log(
      `[PARITY][CF] users=${entries.length} exactOrder=${exactOrderMatches}/${entries.length} avgTop10Overlap=${(avgOverlap * 100).toFixed(2)}% maxRatingErr=${maxRatingErr.toExponential(3)}`
    );
    assert.equal(exactOrderMatches, entries.length);
    assert.equal(avgOverlap, 1);
  });

  it("matches personalized content profiles and empty profile handling", () => {
    let maxErr = 0;
    let exactOrderMatches = 0;
    let rankScoreMatches = 0;
    const names = Object.keys(ref.profiles);

    for (const name of names) {
      const rawProfile = ref.profiles[name] ?? {};
      const ratings: Record<number, number> = {};
      for (const [k, v] of Object.entries(rawProfile)) {
        ratings[Number(k)] = v;
      }
      const actual = recommendFromProfile(ratings, 10);
      const expected = ref.profileContent[name] ?? [];

      assert.equal(actual.length, expected.length);
      if (
        JSON.stringify(actual.map((r) => r.movieId)) ===
        JSON.stringify(expected.map((r) => r.movieId))
      ) {
        exactOrderMatches += 1;
      }
      let allRanksWithinTol = true;
      for (let i = 0; i < actual.length; i += 1) {
        const diff = Math.abs(
          (actual[i]?.similarityScore ?? 0) -
            (expected[i]?.similarity_score ?? 0)
        );
        if (diff > maxErr) maxErr = diff;
        if (diff > SCORE_TOLERANCE) allRanksWithinTol = false;
        assert.ok(
          diff <= SCORE_TOLERANCE,
          `Profile ${name} rank ${i} score mismatch: ts=${actual[i]?.similarityScore} py=${expected[i]?.similarity_score}`
        );
      }
      if (allRanksWithinTol) rankScoreMatches += 1;
    }

    console.log(
      `[PARITY][ProfileContent] profiles=${names.length} rankScoreAgreement=${rankScoreMatches}/${names.length} exactOrder=${exactOrderMatches}/${names.length} maxErr=${maxErr.toExponential(3)}`
    );
    assert.equal(rankScoreMatches, names.length);
  });

  it("matches hybrid scoring and explains tie-boundary candidate pools accurately", () => {
    let totalCases = 0;
    let exactOrderMatches = 0;
    let formulaVerifiedItems = 0;
    let maxFormulaErr = 0;
    let totalOverlapTieFree = 0;
    let tieFreeCases = 0;

    // Known users x weights
    for (const [uidStr, weightMap] of Object.entries(ref.hybridKnown)) {
      const uid = Number(uidStr);
      const uRatings = getUserRatingsInternal(uid)!;

      // Check whether rank 60 in TS candidate pool sits inside a TF-IDF tie
      const pool65 = recommendFromProfile(uRatings, 65);
      const poolHasRank60Tie =
        pool65.length >= 61 &&
        pool65[59]?.similarityScore === pool65[60]?.similarityScore;

      for (const [wStr, expected] of Object.entries(weightMap)) {
        totalCases += 1;
        const w = Number(wStr);
        const actual = recommendHybrid({
          userRatings: uRatings,
          userId: uid,
          contentWeight: w,
          topN: 10,
        });
        assert.equal(actual.length, expected.length);

        const actualIds = actual.map((r) => r.movieId);
        const expectedIds = expected.map((r) => r.movieId);

        if (JSON.stringify(actualIds) === JSON.stringify(expectedIds)) {
          exactOrderMatches += 1;
        }

        if (!poolHasRank60Tie) {
          tieFreeCases += 1;
          let caseScoreMaxErr = 0;
          for (let i = 0; i < actual.length; i += 1) {
            const diff = Math.abs(
              (actual[i]?.hybridScore ?? 0) - (expected[i]?.hybrid_score ?? 0)
            );
            if (diff > caseScoreMaxErr) caseScoreMaxErr = diff;
            assert.ok(
              diff <= SCORE_TOLERANCE,
              `Tie-free hybrid score mismatch uid=${uid} w=${w} rank=${i}: ts=${actual[i]?.hybridScore} py=${expected[i]?.hybrid_score}`
            );
          }
          // Check top-10 overlap allowing equivalence across exact score ties at rank 10
          const cutoffHybrid = expected[expected.length - 1]?.hybrid_score ?? 0;
          const strictPy = expected
            .filter((x) => (x.hybrid_score ?? 0) > cutoffHybrid + 1e-4)
            .map((x) => x.movieId);
          const actualSet = new Set(actualIds);
          const strictHits = strictPy.filter((id) => actualSet.has(id)).length;
          totalOverlapTieFree +=
            strictPy.length === 0 ? 1 : strictHits / strictPy.length;
        }

        // Regardless of rank-60 tie pool, verify exact TS vs Python formula on every Python item
        for (const pyItem of expected) {
          const tsPred = predictRating(uid, pyItem.movieId);
          const cfNorm = Math.min(1, Math.max(0, (tsPred - 0.5) / 4.5));
          const cScore = pyItem.content_score ?? 0;
          const tsHybrid = w * cScore + (1 - w) * cfNorm;
          const err = Math.abs(
            Math.round(tsHybrid * 10000) / 10000 - (pyItem.hybrid_score ?? 0)
          );
          if (err > maxFormulaErr) maxFormulaErr = err;
          assert.ok(err <= SCORE_TOLERANCE);
          formulaVerifiedItems += 1;
        }
      }
    }

    // Cold-start profiles
    for (const [name, expected] of Object.entries(ref.hybridColdStart)) {
      totalCases += 1;
      const rawProfile = ref.profiles[name] ?? {};
      const ratings: Record<number, number> = {};
      for (const [k, v] of Object.entries(rawProfile)) {
        ratings[Number(k)] = v;
      }

      const pool65 = recommendFromProfile(ratings, 65);
      const poolHasRank60Tie =
        pool65.length >= 61 &&
        pool65[59]?.similarityScore === pool65[60]?.similarityScore;

      const actual = recommendHybrid({
        userRatings: ratings,
        userId: null,
        contentWeight: 0.5,
        topN: 10,
      });
      assert.equal(actual.length, expected.length);

      const actualIds = actual.map((r) => r.movieId);
      const expectedIds = expected.map((r) => r.movieId);
      if (JSON.stringify(actualIds) === JSON.stringify(expectedIds)) {
        exactOrderMatches += 1;
      }

      if (!poolHasRank60Tie) {
        tieFreeCases += 1;
        totalOverlapTieFree += top10Overlap(actualIds, expectedIds);
        for (let i = 0; i < actual.length; i += 1) {
          const diff = Math.abs(
            (actual[i]?.hybridScore ?? 0) - (expected[i]?.hybrid_score ?? 0)
          );
          assert.ok(diff <= SCORE_TOLERANCE);
        }
      }

      for (const pyItem of expected) {
        const movie = getMovieById(pyItem.movieId)!;
        const cfNorm = Math.min(1, Math.max(0, (movie.voteAverage - 0.5) / 4.5));
        const cScore = pyItem.content_score ?? 0;
        const tsHybrid = 0.85 * cScore + 0.15 * cfNorm;
        const err = Math.abs(
          Math.round(tsHybrid * 10000) / 10000 - (pyItem.hybrid_score ?? 0)
        );
        if (err > maxFormulaErr) maxFormulaErr = err;
        assert.ok(err <= SCORE_TOLERANCE);
        formulaVerifiedItems += 1;
      }
    }

    const tieFreeOverlapPct =
      tieFreeCases > 0 ? (totalOverlapTieFree / tieFreeCases) * 100 : 100;
    console.log(
      `[PARITY][Hybrid] totalCases=${totalCases} exactOrder=${exactOrderMatches}/${totalCases} tieFreeCases=${tieFreeCases} tieFreeTop10Overlap=${tieFreeOverlapPct.toFixed(2)}% formulaVerifiedItems=${formulaVerifiedItems} maxFormulaErr=${maxFormulaErr.toExponential(3)}`
    );
    assert.ok(tieFreeOverlapPct >= 99);
    assert.ok(maxFormulaErr <= SCORE_TOLERANCE);
  });

  it("matches popular, highest-rated, search, unknown IDs, and missing TMDB IDs", () => {
    const popAllTs = getPopularMovies({ limit: 20 }).items;
    assert.deepEqual(
      popAllTs.map((m) => m.voteCount),
      ref.popularAll.map((m) => m.vote_count)
    );

    const popScifiTs = getPopularMovies({ limit: 15, genre: "Sci-Fi" }).items;
    assert.deepEqual(
      popScifiTs.map((m) => m.voteCount),
      ref.popularScifi.map((m) => m.vote_count)
    );

    const highAllTs = getHighestRatedMovies({ limit: 20 }).items;
    assert.deepEqual(
      highAllTs.map((m) => m.weightedRating),
      ref.highestAll.map((m) => m.weighted_rating)
    );

    const highDramaTs = getHighestRatedMovies({ limit: 15, genre: "Drama" }).items;
    assert.deepEqual(
      highDramaTs.map((m) => m.weightedRating),
      ref.highestDrama.map((m) => m.weighted_rating)
    );

    for (const c of ref.searchCases) {
      const tsRes = searchMovies({
        query: c.query,
        genre: c.genre ?? undefined,
        minYear: c.year_range ? c.year_range[0] : undefined,
        maxYear: c.year_range ? c.year_range[1] : undefined,
        minRating: c.min_rating,
        limit: c.limit,
      });
      assert.deepEqual(
        tsRes.items.map((m) => m.movieId),
        ref.searchRefs[c.name]
      );
    }

    assert.equal(getMovieById(99999999), null);
    for (const missingMid of ref.missingTmdbIds) {
      const m = getMovieById(missingMid);
      assert.ok(m, `Expected missing-TMDB movie ${missingMid} to exist`);
      assert.equal(m.tmdbId, null);
    }

    console.log(
      `[PARITY][CatalogSearch] popular/highest/searchCases=${ref.searchCases.length} missingTmdbChecked=${ref.missingTmdbIds.length} PASSED`
    );
  });
});
