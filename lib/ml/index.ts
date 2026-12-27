import { loadMlState } from "./artifact-loader";

export { loadMlState, resetMlCacheForTests } from "./artifact-loader";
export {
  getAllGenres,
  getCatalogBounds,
  getHistoricalUserSummary,
  getInsightsData,
  getMovieById,
  getMovieByTmdbId,
  getUserRatingsInternal,
  isKnownUser,
} from "./catalog";
export { predictRating, recommendCollaborative } from "./collaborative";
export {
  findMovieId,
  recommendFromProfile,
  recommendSimilarMovies,
} from "./content-based";
export { recommendHybrid } from "./hybrid";
export { getHighestRatedMovies, getPopularMovies } from "./ranking";
export {
  pickRandomMatchingMovie,
  searchMovies,
  type MovieSortOption,
  type SearchMoviesOptions,
} from "./search";
export { normalizeSearchString } from "./text-normalize";

export function getHealthStatus() {
  const state = loadMlState();
  return {
    status: "ok" as const,
    schemaVersion: state.manifest.schemaVersion,
    dataset: state.manifest.dataset,
    counts: state.manifest.counts,
    modelDimensions: state.manifest.modelDimensions,
    coldInitMs: state.coldInitMs,
    loadedAt: state.loadedAtIso,
  };
}
