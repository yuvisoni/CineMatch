import type { RecommendationItem } from "@/types";
import { loadMlState } from "./artifact-loader";
import { toMovieRecord } from "./catalog";
import { clip, roundTo } from "./text-normalize";

export function predictRating(userId: number, movieId: number): number {
  const state = loadMlState();
  const { globalMean, bu, bi, pu, qi, nFactors, userIdxById, itemIdxById } =
    state.svd;

  const uIdx = userIdxById.get(userId);
  const iIdx = itemIdxById.get(movieId);

  let est = globalMean;

  if (uIdx !== undefined && iIdx !== undefined) {
    est += (bu[uIdx] ?? 0) + (bi[iIdx] ?? 0);
    const uOffset = uIdx * nFactors;
    const iOffset = iIdx * nFactors;
    let dot = 0;
    for (let f = 0; f < nFactors; f += 1) {
      dot += (pu[uOffset + f] ?? 0) * (qi[iOffset + f] ?? 0);
    }
    est += dot;
  } else if (uIdx !== undefined) {
    est += bu[uIdx] ?? 0;
  } else if (iIdx !== undefined) {
    est += bi[iIdx] ?? 0;
  }

  return clip(est, 0.5, 5.0);
}

export interface CollaborativeRecommendOptions {
  userId: number;
  topN?: number;
  candidateMovieIds?: number[];
  excludeIds?: Set<number>;
}

export function recommendCollaborative(
  options: CollaborativeRecommendOptions
): RecommendationItem[] {
  const state = loadMlState();
  const topN = Math.min(Math.max(1, options.topN ?? 10), 100);

  const alreadyRated = new Set<number>(
    state.userRatingsById.get(options.userId)?.keys() ?? []
  );
  if (options.excludeIds) {
    for (const id of options.excludeIds) {
      alreadyRated.add(id);
    }
  }

  const pool = options.candidateMovieIds
    ? options.candidateMovieIds.filter((mid) => !alreadyRated.has(mid))
    : state.svd.itemIds.filter((mid) => !alreadyRated.has(mid));

  if (pool.length === 0) {
    return [];
  }

  const scored: Array<{ movieId: number; score: number }> = [];
  for (const mid of pool) {
    scored.push({
      movieId: mid,
      score: predictRating(options.userId, mid),
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const results: RecommendationItem[] = [];
  for (const { movieId, score } of scored.slice(0, topN)) {
    const catIdx = state.movieIdxById.get(movieId);
    const catRow = catIdx !== undefined ? state.catalog.movies[catIdx] : undefined;
    if (!catRow) continue;

    results.push({
      ...toMovieRecord(catRow),
      predictedRating: roundTo(score, 2),
      similarityScore: roundTo((score - 0.5) / 4.5, 4),
      reason: `Collaborative filtering: Predicted user rating of ${score.toFixed(1)} / 5.0`,
    });
  }

  return results;
}
