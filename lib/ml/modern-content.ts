import type { MovieRecord, RecommendationItem } from "@/types";
import { getOrDedupeCached, TMDB_CACHE_TTL } from "../tmdb/cache";
import { tmdbFetchJson } from "../tmdb/client";
import { tmdbListItemToMovieAndCard } from "../tmdb/hybrid-catalog";
import { decodeTmdbMovieId, isTmdbCanonicalId } from "../tmdb/identity";
import {
  getCachedMovieKeywords,
  getMovieTmdbFullPageDataByMovieId,
} from "../tmdb/movies";
import type { TmdbApiMovieListResponse, TmdbRequestOptions } from "../tmdb/types";
import { loadMlState } from "./artifact-loader";
import { isKnownUser, toMovieRecord } from "./catalog";
import { recommendFromProfile } from "./content-based";
import { recommendHybrid } from "./hybrid";
import { clip, normalizeSearchString, roundTo } from "./text-normalize";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "with",
  "from",
  "this",
  "into",
  "their",
  "about",
  "after",
  "when",
  "where",
  "who",
  "which",
  "his",
  "her",
  "they",
  "them",
  "him",
  "she",
  "was",
  "are",
  "were",
  "been",
  "have",
  "has",
  "had",
  "but",
  "not",
  "all",
  "one",
  "two",
  "out",
  "new",
  "man",
  "woman",
  "story",
  "film",
  "movie",
]);

interface ContentFeatureProfile {
  genres: Set<string>;
  tokens: Map<string, number>;
  people: Set<string>;
  year: number | null;
}

function tokenizeText(text: string): string[] {
  const norm = normalizeSearchString(text);
  if (!norm) return [];
  return norm
    .split(" ")
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

function addTokensToMap(
  target: Map<string, number>,
  tokens: string[],
  weight: number
): void {
  for (const token of tokens) {
    target.set(token, (target.get(token) ?? 0) + weight);
  }
}

function scoreGenreOverlap(a: Set<string>, b: string[]): number {
  if (a.size === 0 || b.length === 0) return 0;
  let hits = 0;
  const setB = new Set(b);
  for (const g of a) {
    if (setB.has(g)) hits += 1;
  }
  const union = a.size + setB.size - hits;
  return union > 0 ? hits / union : 0;
}

function scoreTokenCosine(
  profileTokens: Map<string, number>,
  candidateTokens: string[]
): number {
  if (profileTokens.size === 0 || candidateTokens.length === 0) return 0;
  const uniqueCand = new Set(candidateTokens);
  let dot = 0;
  let normProfileSq = 0;
  for (const [tok, w] of profileTokens.entries()) {
    normProfileSq += w * w;
    if (uniqueCand.has(tok)) {
      dot += w;
    }
  }
  const denom = Math.sqrt(normProfileSq) * Math.sqrt(uniqueCand.size);
  return denom > 0 ? Math.min(1, dot / denom) : 0;
}

function scoreYearProximity(a: number | null, b: number | null): number {
  if (a === null || b === null) return 0.5;
  const diff = Math.abs(a - b);
  return Math.exp(-diff / 18);
}

async function fetchTmdbRelatedList(
  tmdbId: number,
  kind: "recommendations" | "similar",
  options?: TmdbRequestOptions
): Promise<MovieRecord[]> {
  const cacheKey = `tmdb:related:${kind}:${tmdbId}`;
  try {
    const raw = await getOrDedupeCached<TmdbApiMovieListResponse>(
      cacheKey,
      15 * 60 * 1000,
      () =>
        tmdbFetchJson<TmdbApiMovieListResponse>(
          `/movie/${tmdbId}/${kind}?language=en-US&page=1`,
          options
        )
    );
    return (raw.results ?? [])
      .filter((item) => item && typeof item.id === "number" && item.title)
      .map((item) => tmdbListItemToMovieAndCard(item).movie);
  } catch {
    return [];
  }
}

async function buildModernFeatureProfile(
  movieId: number,
  options?: TmdbRequestOptions
): Promise<{
  movie: MovieRecord | null;
  profile: ContentFeatureProfile;
}> {
  const full = await getMovieTmdbFullPageDataByMovieId(movieId, {
    timeoutMs: 3500,
    maxRetries: 1,
    ...options,
  });
  if (!full.exists) {
    return {
      movie: null,
      profile: { genres: new Set(), tokens: new Map(), people: new Set(), year: null },
    };
  }

  const genres = new Set<string>(
    full.details?.genres && full.details.genres.length > 0
      ? full.details.genres
      : full.movie.genres
  );
  const tokens = new Map<string, number>();

  const tmdbId = full.movie.tmdbId;
  if (tmdbId !== null) {
    const keywords = getCachedMovieKeywords(tmdbId);
    addTokensToMap(
      tokens,
      keywords.flatMap((k) => tokenizeText(k)),
      2.0
    );
  }
  if (full.details?.overview) {
    addTokensToMap(tokens, tokenizeText(full.details.overview), 1.0);
  }
  if (full.movie.tagsText) {
    addTokensToMap(tokens, tokenizeText(full.movie.tagsText), 1.5);
  }
  addTokensToMap(tokens, tokenizeText(full.movie.cleanTitle), 1.2);

  const people = new Set<string>();
  const director = full.credits?.director ?? full.details?.director;
  if (director) {
    people.add(director.toLowerCase());
    addTokensToMap(tokens, tokenizeText(director), 1.6);
  }
  for (const member of (full.credits?.cast ?? []).slice(0, 6)) {
    people.add(member.name.toLowerCase());
    addTokensToMap(tokens, tokenizeText(member.name), 1.1);
  }

  return {
    movie: full.movie,
    profile: {
      genres,
      tokens,
      people,
      year: full.movie.year,
    },
  };
}

/**
 * Pure content-based "More Like This" recommendations for modern TMDB movies
 * missing from the trained MovieLens TF-IDF/SVD matrices.
 * Blends TMDB similar/recommendations candidates with local catalog matches
 * scored on genres, keywords, overview tokens, cast/director metadata, and release year.
 */
export async function recommendSimilarModernMovies(
  movieId: number,
  topN = 18,
  excludeIds?: Set<number>,
  options?: TmdbRequestOptions
): Promise<RecommendationItem[]> {
  const tmdbId = decodeTmdbMovieId(movieId);
  if (tmdbId === null) {
    return [];
  }

  const { movie, profile } = await buildModernFeatureProfile(movieId, options);
  if (!movie) {
    return [];
  }

  const excluded = new Set<number>([movieId]);
  if (excludeIds) {
    for (const id of excludeIds) excluded.add(id);
  }

  const [tmdbRecs, tmdbSimilar] = await Promise.all([
    fetchTmdbRelatedList(tmdbId, "recommendations", {
      timeoutMs: 3000,
      maxRetries: 1,
      ...options,
    }),
    fetchTmdbRelatedList(tmdbId, "similar", {
      timeoutMs: 3000,
      maxRetries: 1,
      ...options,
    }),
  ]);

  const candidateMap = new Map<number, { movie: MovieRecord; fromTmdbRelated: boolean }>();
  for (const m of [...tmdbRecs, ...tmdbSimilar]) {
    if (excluded.has(m.movieId) || m.tmdbId === tmdbId) continue;
    if (!candidateMap.has(m.movieId)) {
      candidateMap.set(m.movieId, { movie: m, fromTmdbRelated: true });
    }
  }

  // Also scan local MovieLens catalog so classic & modern films complement each other
  const mlState = loadMlState();
  const localScored: Array<{ movie: MovieRecord; score: number }> = [];
  for (const row of mlState.catalog.movies) {
    if (excluded.has(row.movieId) || row.tmdbId === tmdbId) continue;
    const genreSim = scoreGenreOverlap(profile.genres, row.genres);
    if (genreSim <= 0) continue;
    const tokSim = scoreTokenCosine(
      profile.tokens,
      tokenizeText(`${row.cleanTitle} ${row.tagsText}`)
    );
    const yearSim = scoreYearProximity(profile.year, row.year);
    const quickScore = 0.5 * genreSim + 0.35 * tokSim + 0.15 * yearSim;
    localScored.push({ movie: toMovieRecord(row), score: quickScore });
  }
  localScored.sort((a, b) => b.score - a.score);
  for (const item of localScored.slice(0, 40)) {
    if (!candidateMap.has(item.movie.movieId)) {
      candidateMap.set(item.movie.movieId, {
        movie: item.movie,
        fromTmdbRelated: false,
      });
    }
  }

  const scored: Array<{
    movie: MovieRecord;
    score: number;
    sharedGenres: string[];
  }> = [];

  for (const { movie: cand, fromTmdbRelated } of candidateMap.values()) {
    const genreSim = scoreGenreOverlap(profile.genres, cand.genres);
    const tokSim = scoreTokenCosine(
      profile.tokens,
      tokenizeText(`${cand.cleanTitle} ${cand.tagsText}`)
    );
    const yearSim = scoreYearProximity(profile.year, cand.year);
    const tmdbAffinity = fromTmdbRelated ? 0.25 : 0;
    const qualityBoost = clip((cand.weightedRating || cand.voteAverage) / 5, 0, 1) * 0.08;

    const rawScore = clip(
      0.35 * genreSim + 0.35 * tokSim + 0.12 * yearSim + tmdbAffinity + qualityBoost,
      0,
      1
    );

    const sharedGenres = cand.genres.filter((g) => profile.genres.has(g));
    scored.push({ movie: cand, score: rawScore, sharedGenres });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.movie.voteCount - a.movie.voteCount;
  });

  return scored.slice(0, Math.min(50, Math.max(1, topN))).map((entry) => ({
    ...entry.movie,
    similarityScore: roundTo(entry.score, 4),
    reason:
      entry.sharedGenres.length > 0
        ? `Modern content match: Shares ${entry.sharedGenres.join(", ")} & thematic keywords`
        : "Modern content match based on overview themes & release era",
  }));
}

/**
 * Personalized recommendations supporting mixed MovieLens + modern TMDB user ratings.
 * - Pure MovieLens ratings delegate identically to existing `recommendHybrid` / `recommendFromProfile`.
 * - Any modern TMDB ratings contribute via content-based metadata (genres, keywords,
 *   cast, directors, overview, release year) without fabricating SVD scores.
 */
export async function recommendPersonalizedWithModernRatings(options: {
  mode: "hybrid" | "content";
  userRatings: Record<number, number>;
  userId?: number | null;
  contentWeight?: number;
  topN?: number;
  excludeIds?: Set<number>;
}): Promise<RecommendationItem[]> {
  const topN = Math.min(Math.max(1, options.topN ?? 10), 50);
  const mlState = loadMlState();

  const trainedRatings: Record<number, number> = {};
  const modernRatings: Array<{ movieId: number; rating: number }> = [];

  for (const [midKey, val] of Object.entries(options.userRatings)) {
    const mid = Number(midKey);
    if (!Number.isInteger(mid) || !Number.isFinite(val)) continue;
    if (mlState.movieIdxById.has(mid)) {
      trainedRatings[mid] = val;
    } else if (isTmdbCanonicalId(mid)) {
      modernRatings.push({ movieId: mid, rating: val });
    }
  }

  // Exact untouched legacy ML path when user rated only trained MovieLens films
  if (modernRatings.length === 0) {
    if (options.mode === "content") {
      return recommendFromProfile(trainedRatings, topN, options.excludeIds);
    }
    return recommendHybrid({
      userRatings: trainedRatings,
      userId: options.userId,
      contentWeight: options.contentWeight,
      topN,
      excludeIds: options.excludeIds,
    });
  }

  // Build unified excluded set covering rated items and underlying TMDB IDs
  const excludedIds = new Set<number>(options.excludeIds ?? []);
  const excludedTmdbIds = new Set<number>();
  for (const midKey of Object.keys(options.userRatings)) {
    const mid = Number(midKey);
    excludedIds.add(mid);
    const decoded = decodeTmdbMovieId(mid);
    if (decoded !== null) excludedTmdbIds.add(decoded);
  }

  // Build weighted modern content profile from rated modern films (+ any trained genre cues)
  const genreWeights = new Map<string, number>();
  const profileTokens = new Map<string, number>();
  let weightedYearSum = 0;
  let totalRatingWeight = 0;

  // Sort highest-rated modern titles first to bound upstream enrichment
  const topModern = [...modernRatings]
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 6);

  const modernProfiles = await Promise.all(
    topModern.map(async ({ movieId, rating }) => {
      const built = await buildModernFeatureProfile(movieId);
      return { rating, ...built };
    })
  );

  for (const entry of modernProfiles) {
    const w = Math.max(0.5, entry.rating);
    totalRatingWeight += w;
    for (const g of entry.profile.genres) {
      genreWeights.set(g, (genreWeights.get(g) ?? 0) + w);
    }
    for (const [tok, tw] of entry.profile.tokens.entries()) {
      profileTokens.set(tok, (profileTokens.get(tok) ?? 0) + tw * (w / 3));
    }
    if (entry.profile.year !== null) {
      weightedYearSum += entry.profile.year * w;
    }
  }

  for (const [midKey, rating] of Object.entries(trainedRatings)) {
    const idx = mlState.movieIdxById.get(Number(midKey));
    const row = idx !== undefined ? mlState.catalog.movies[idx] : undefined;
    if (!row) continue;
    if (row.tmdbId) excludedTmdbIds.add(row.tmdbId);
    const w = Math.max(0.5, rating);
    totalRatingWeight += w;
    for (const g of row.genres) {
      genreWeights.set(g, (genreWeights.get(g) ?? 0) + w);
    }
    addTokensToMap(
      profileTokens,
      tokenizeText(`${row.cleanTitle} ${row.tagsText}`),
      w / 3
    );
    if (row.year !== null) {
      weightedYearSum += row.year * w;
    }
  }

  const preferredYear =
    totalRatingWeight > 0 && weightedYearSum > 0
      ? Math.round(weightedYearSum / totalRatingWeight)
      : null;

  const topProfileGenres = new Set(
    Array.from(genreWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([g]) => g)
  );

  // Pull trained ML candidates if user also rated local MovieLens titles
  const trainedRecs: RecommendationItem[] =
    Object.keys(trainedRatings).length > 0
      ? options.mode === "content"
        ? recommendFromProfile(trainedRatings, 30, excludedIds)
        : recommendHybrid({
            userRatings: trainedRatings,
            userId: options.userId,
            contentWeight: options.contentWeight,
            topN: 30,
            excludeIds: excludedIds,
          })
      : [];

  // Pull modern TMDB candidate recommendations seeded from top 3 modern rated titles
  const seedTmdbIds = topModern
    .slice(0, 3)
    .map((m) => decodeTmdbMovieId(m.movieId))
    .filter((tid): tid is number => tid !== null);

  const modernCandidateLists = await Promise.all(
    seedTmdbIds.map((tid) => fetchTmdbRelatedList(tid, "recommendations"))
  );

  const combinedById = new Map<number, RecommendationItem>();

  for (const rec of trainedRecs) {
    if (excludedIds.has(rec.movieId)) continue;
    combinedById.set(rec.movieId, rec);
  }

  const scoreCandidateContent = (
    cand: MovieRecord,
    boostFromTmdbSeed = 0
  ): { score: number; sharedGenres: string[] } => {
    const sharedGenres = cand.genres.filter((g) => topProfileGenres.has(g));
    const genreRatio =
      topProfileGenres.size > 0
        ? sharedGenres.length / Math.max(1, Math.min(topProfileGenres.size, 3))
        : 0;
    const tokSim = scoreTokenCosine(
      profileTokens,
      tokenizeText(`${cand.cleanTitle} ${cand.tagsText}`)
    );
    const yearSim = scoreYearProximity(preferredYear, cand.year);
    const qualityScore = clip((cand.weightedRating || cand.voteAverage) / 5, 0, 1);

    const score = clip(
      0.42 * Math.min(1, genreRatio) +
        0.3 * tokSim +
        0.1 * yearSim +
        0.1 * qualityScore +
        boostFromTmdbSeed,
      0,
      1
    );
    return { score, sharedGenres };
  };

  for (const list of modernCandidateLists) {
    for (const cand of list) {
      if (
        excludedIds.has(cand.movieId) ||
        (cand.tmdbId !== null && excludedTmdbIds.has(cand.tmdbId))
      ) {
        continue;
      }
      if (combinedById.has(cand.movieId)) continue;

      const { score, sharedGenres } = scoreCandidateContent(cand, 0.16);
      const rounded = roundTo(score, 4);
      const estStars = roundTo(0.5 + 4.5 * score, 1);

      combinedById.set(cand.movieId, {
        ...cand,
        contentScore: rounded,
        similarityScore: rounded,
        hybridScore: rounded,
        estimatedStars: estStars,
        reason:
          sharedGenres.length > 0
            ? `Content-based match (Genres: ${sharedGenres.join(", ")}, keywords & cast profile)`
            : "Content-based match from your modern film preferences",
      });
    }
  }

  // Also ensure local MovieLens catalog movies influenced by modern preferences appear when helpful
  if (combinedById.size < topN + 12) {
    const localAdded: RecommendationItem[] = [];
    for (const row of mlState.catalog.movies) {
      if (
        excludedIds.has(row.movieId) ||
        combinedById.has(row.movieId) ||
        (row.tmdbId !== null && excludedTmdbIds.has(row.tmdbId))
      ) {
        continue;
      }
      const cand = toMovieRecord(row);
      const { score, sharedGenres } = scoreCandidateContent(cand, 0);
      if (score < 0.25) continue;
      const rounded = roundTo(score, 4);
      localAdded.push({
        ...cand,
        contentScore: rounded,
        similarityScore: rounded,
        hybridScore: rounded,
        estimatedStars: roundTo(0.5 + 4.5 * score, 1),
        reason:
          sharedGenres.length > 0
            ? `Content-based catalog match (${sharedGenres.join(", ")})`
            : "Content-based catalog match",
      });
    }
    localAdded.sort(
      (a, b) => (b.hybridScore ?? 0) - (a.hybridScore ?? 0)
    );
    for (const item of localAdded.slice(0, topN)) {
      combinedById.set(item.movieId, item);
    }
  }

  const finalList = Array.from(combinedById.values());
  const known =
    options.userId !== undefined &&
    options.userId !== null &&
    isKnownUser(options.userId);
  void known;

  finalList.sort((a, b) => {
    const sa = a.hybridScore ?? a.similarityScore ?? 0;
    const sb = b.hybridScore ?? b.similarityScore ?? 0;
    if (sb !== sa) return sb - sa;
    return a.movieId - b.movieId;
  });

  return finalList.slice(0, topN);
}

// Keep TMDB_CACHE_TTL imported usage tidy for reference exports
export { TMDB_CACHE_TTL };
