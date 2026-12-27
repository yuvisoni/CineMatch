import type { RecommendationItem } from "@/types";
import { loadMlState } from "./artifact-loader";
import { isKnownUser } from "./catalog";
import { predictRating } from "./collaborative";
import { recommendFromProfile } from "./content-based";
import { clip, roundTo } from "./text-normalize";

export interface HybridRecommendOptions {
  userRatings: Record<number, number>;
  userId?: number | null;
  contentWeight?: number;
  topN?: number;
  candidatePoolSize?: number;
  excludeIds?: Set<number>;
}

export function recommendHybrid(
  options: HybridRecommendOptions
): RecommendationItem[] {
  const state = loadMlState();
  const topN = Math.min(Math.max(1, options.topN ?? 10), 100);
  const candidatePoolSize = options.candidatePoolSize ?? 60;
  const contentWeight = clip(options.contentWeight ?? 0.5, 0.0, 1.0);
  const cfWeight = 1.0 - contentWeight;

  const userRatings = options.userRatings;
  if (!userRatings || Object.keys(userRatings).length === 0) {
    return [];
  }

  const excluded = new Set<number>();
  for (const midKey of Object.keys(userRatings)) {
    excluded.add(Number(midKey));
  }
  if (options.excludeIds) {
    for (const id of options.excludeIds) {
      excluded.add(id);
    }
  }

  const contentCandidates = recommendFromProfile(
    userRatings,
    candidatePoolSize,
    excluded
  );
  if (contentCandidates.length === 0) {
    return [];
  }

  const userId = options.userId ?? null;
  const known = userId !== null && isKnownUser(userId);

  const recommendations: RecommendationItem[] = contentCandidates.map(
    (cand) => {
      const contentScore = cand.similarityScore ?? 0;

      let predictedCfRating: number;
      let normCfScore: number;
      let hybridScore: number;
      let reason: string;

      if (known && userId !== null) {
        predictedCfRating = predictRating(userId, cand.movieId);
        normCfScore = clip((predictedCfRating - 0.5) / 4.5, 0.0, 1.0);
        hybridScore = contentWeight * contentScore + cfWeight * normCfScore;
        reason =
          `Hybrid match (${Math.trunc(contentWeight * 100)}% content / ` +
          `${Math.trunc(cfWeight * 100)}% collaborative): ` +
          `Content similarity ${contentScore.toFixed(2)}, predicted rating ${predictedCfRating.toFixed(1)}/5.0`;
      } else {
        predictedCfRating =
          cand.voteAverage || state.svd.globalMean;
        normCfScore = clip((predictedCfRating - 0.5) / 4.5, 0.0, 1.0);
        hybridScore = 0.85 * contentScore + 0.15 * normCfScore;
        reason =
          `Cold-Start Content match: Strong thematic & genre alignment ` +
          `(${Math.trunc(contentScore * 100)}%) with your selected favorites.`;
      }

      const roundedHybrid = roundTo(hybridScore, 4);
      const estStars = roundTo(0.5 + 4.5 * hybridScore, 1);

      return {
        ...cand,
        contentScore: roundTo(contentScore, 4),
        cfScore: roundTo(normCfScore, 4),
        predictedRating: roundTo(predictedCfRating, 2),
        hybridScore: roundedHybrid,
        estimatedStars: estStars,
        reason,
      };
    }
  );

  recommendations.sort((a, b) => {
    const ha = a.hybridScore ?? 0;
    const hb = b.hybridScore ?? 0;
    if (hb !== ha) return hb - ha;
    return a.movieId - b.movieId;
  });

  return recommendations.slice(0, topN);
}
