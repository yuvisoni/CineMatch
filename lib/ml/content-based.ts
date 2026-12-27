import type { RecommendationItem } from "@/types";
import { loadMlState } from "./artifact-loader";
import { toMovieRecord } from "./catalog";
import { normalizeSearchString, roundTo } from "./text-normalize";
import type { SparseVectorTuple } from "./types";

function sparseDot(a: SparseVectorTuple, b: SparseVectorTuple): number {
  const [aIdx, aVal] = a;
  const [bIdx, bVal] = b;

  let i = 0;
  let j = 0;
  let sum = 0;

  while (i < aIdx.length && j < bIdx.length) {
    const ia = aIdx[i]!;
    const ib = bIdx[j]!;
    if (ia === ib) {
      sum += aVal[i]! * bVal[j]!;
      i += 1;
      j += 1;
    } else if (ia < ib) {
      i += 1;
    } else {
      j += 1;
    }
  }

  return sum;
}

export function findMovieId(query: string | number): number | null {
  const state = loadMlState();

  if (typeof query === "number") {
    return Number.isInteger(query) && state.movieIdxById.has(query)
      ? query
      : null;
  }

  const trimmed = query.trim();
  if (!trimmed) return null;

  // Support numeric string lookup if exact movieId passed
  if (/^\d+$/.test(trimmed)) {
    const parsedId = Number(trimmed);
    if (state.movieIdxById.has(parsedId)) {
      return parsedId;
    }
  }

  const qLower = trimmed.toLowerCase();

  const exactClean = state.cleanTitleLowerToId.get(qLower);
  if (exactClean !== undefined) return exactClean;

  const exactTitle = state.titleLowerToId.get(qLower);
  if (exactTitle !== undefined) return exactTitle;

  for (const [title, movieId] of state.cleanTitleLowerToId.entries()) {
    if (title === qLower || title.includes(qLower)) {
      return movieId;
    }
  }

  for (const [title, movieId] of state.titleLowerToId.entries()) {
    if (title.includes(qLower)) {
      return movieId;
    }
  }

  const normQ = normalizeSearchString(qLower);
  if (normQ) {
    for (const [title, movieId] of state.cleanTitleLowerToId.entries()) {
      const normTitle = normalizeSearchString(title);
      if (normTitle === normQ || normTitle.includes(normQ)) {
        return movieId;
      }
    }
  }

  return null;
}

export function recommendSimilarMovies(
  movieIdentifier: string | number,
  topN = 10,
  excludeIds?: Set<number>
): RecommendationItem[] {
  const state = loadMlState();
  const resolvedId = findMovieId(movieIdentifier);
  if (resolvedId === null) {
    throw new Error(`Movie '${movieIdentifier}' not found in dataset.`);
  }

  const targetIdx = state.movieIdxById.get(resolvedId);
  if (targetIdx === undefined) {
    throw new Error(`Movie '${movieIdentifier}' not found in dataset.`);
  }

  const queryVec = state.tfidf.vectors[targetIdx];
  const targetMovie = state.catalog.movies[targetIdx];
  if (!queryVec || !targetMovie) {
    throw new Error(`Missing TF-IDF vector for movieId ${resolvedId}.`);
  }

  const excluded = new Set<number>([resolvedId]);
  if (excludeIds) {
    for (const id of excludeIds) excluded.add(id);
  }

  const scored: Array<{ idx: number; score: number }> = [];
  for (let idx = 0; idx < state.tfidf.vectors.length; idx += 1) {
    const candMovie = state.catalog.movies[idx];
    if (!candMovie || excluded.has(candMovie.movieId)) continue;
    const candVec = state.tfidf.vectors[idx];
    if (!candVec) continue;
    const score = sparseDot(queryVec, candVec);
    scored.push({ idx, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.idx - b.idx;
  });

  const targetGenres = new Set(targetMovie.genres);
  const results: RecommendationItem[] = [];

  for (const item of scored) {
    if (item.score <= 0.0001 && results.length >= topN) {
      break;
    }
    const cand = state.catalog.movies[item.idx];
    if (!cand) continue;

    const commonGenres = cand.genres.filter((g) => targetGenres.has(g));
    const reason =
      commonGenres.length > 0
        ? `Shares genres: ${commonGenres.join(", ")}`
        : "Content & theme similarity";

    results.push({
      ...toMovieRecord(cand),
      similarityScore: roundTo(item.score, 4),
      reason,
    });

    if (results.length >= topN) {
      break;
    }
  }

  return results;
}

export function recommendFromProfile(
  movieRatings: Record<number, number>,
  topN = 10,
  excludeIds?: Set<number>
): RecommendationItem[] {
  const state = loadMlState();

  const validPreferences: Array<{ idx: number; rating: number }> = [];
  for (const [midKey, rating] of Object.entries(movieRatings)) {
    const mid = Number(midKey);
    const idx = state.movieIdxById.get(mid);
    if (idx !== undefined && Number.isFinite(rating)) {
      validPreferences.push({ idx, rating });
    }
  }

  if (validPreferences.length === 0) {
    return [];
  }

  const profileVec = new Float64Array(state.tfidf.numFeatures);
  let totalWeight = 0;

  for (const { idx, rating } of validPreferences) {
    const weight = Math.max(0.5, rating);
    const vec = state.tfidf.vectors[idx];
    if (!vec) continue;
    const [indices, values] = vec;
    for (let k = 0; k < indices.length; k += 1) {
      const featureIdx = indices[k]!;
      profileVec[featureIdx] =
        (profileVec[featureIdx] ?? 0) + weight * values[k]!;
    }
    totalWeight += weight;
  }

  if (totalWeight > 0) {
    let normSq = 0;
    for (let f = 0; f < profileVec.length; f += 1) {
      const val = profileVec[f]! / totalWeight;
      profileVec[f] = val;
      normSq += val * val;
    }
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      for (let f = 0; f < profileVec.length; f += 1) {
        profileVec[f] = profileVec[f]! / norm;
      }
    }
  }

  const excluded = new Set<number>();
  for (const midKey of Object.keys(movieRatings)) {
    excluded.add(Number(midKey));
  }
  if (excludeIds) {
    for (const id of excludeIds) excluded.add(id);
  }

  const scored: Array<{ idx: number; score: number }> = [];
  for (let idx = 0; idx < state.tfidf.vectors.length; idx += 1) {
    const cand = state.catalog.movies[idx];
    if (!cand || excluded.has(cand.movieId)) continue;
    const vec = state.tfidf.vectors[idx];
    if (!vec) continue;
    const [indices, values] = vec;
    let dot = 0;
    for (let k = 0; k < indices.length; k += 1) {
      dot += (profileVec[indices[k]!] ?? 0) * values[k]!;
    }
    scored.push({ idx, score: dot });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.idx - b.idx;
  });

  const results: RecommendationItem[] = [];
  for (const item of scored) {
    const cand = state.catalog.movies[item.idx];
    if (!cand) continue;
    results.push({
      ...toMovieRecord(cand),
      similarityScore: roundTo(item.score, 4),
      reason: "Matches your taste profile across genres and themes",
    });
    if (results.length >= topN) {
      break;
    }
  }

  return results;
}
