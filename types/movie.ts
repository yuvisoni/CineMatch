export type RecommendationMode = "hybrid" | "content" | "collaborative";

export interface MovieRecord {
  movieId: number;
  title: string;
  cleanTitle: string;
  year: number | null;
  genres: string[];
  genresStr: string;
  tagsText: string;
  voteCount: number;
  voteAverage: number;
  weightedRating: number;
  imdbId: string | null;
  tmdbId: number | null;
}

export interface RecommendationItem extends MovieRecord {
  similarityScore?: number;
  predictedRating?: number;
  contentScore?: number;
  cfScore?: number;
  hybridScore?: number;
  estimatedStars?: number;
  reason: string;
}

export interface PaginatedMoviesResult {
  items: MovieRecord[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EvaluationMetrics {
  dataset: {
    name: string;
    total_ratings: number;
    train_ratings: number;
    test_ratings: number;
    users: number;
    movies: number;
  };
  rating_prediction: {
    global_mean_baseline: { rmse: number; mae: number };
    svd_collaborative: { rmse: number; mae: number };
    rmse_improvement_pct: number;
  };
  ranking_performance_at_10: Record<
    string,
    {
      "precision@10": number;
      "recall@10": number;
      "ndcg@10": number;
    }
  >;
  methodology: {
    split: string;
    relevance_threshold: number;
    top_k: number;
    evaluation_users: number;
  };
}

export interface InsightsResponse {
  evaluation: EvaluationMetrics;
  analytics: {
    totalMovies: number;
    totalRatings: number;
    totalUsers: number;
    ratingDistribution: Array<{ rating: number; count: number }>;
    genreDistribution: Array<{ genre: string; count: number }>;
    releaseYearDistribution: Array<{ year: number; count: number }>;
  };
}

export type TmdbAvailabilityStatus =
  | "ok"
  | "missing_tmdb_id"
  | "not_found"
  | "unavailable";

export interface TmdbCastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
  profileUrl: string | null;
  order: number;
}

export interface TmdbTrailer {
  id: string;
  key: string;
  name: string;
  site: "YouTube";
  type: "Trailer" | "Teaser";
  official: boolean;
  publishedAt: string | null;
  embedUrl: string;
  watchUrl: string;
}

export interface TmdbProductionCompany {
  id: number;
  name: string;
  originCountry: string | null;
}

export interface TmdbProductionCountry {
  iso31661: string;
  name: string;
}

export interface TmdbSpokenLanguage {
  iso6391: string;
  englishName: string;
  name: string;
}

export interface TmdbMovieCrew {
  directors: string[];
  writers: string[];
  producers: string[];
  cinematographers: string[];
  composers: string[];
}

export interface TmdbBackdropImage {
  filePath: string;
  url: string;
  width: number;
  height: number;
  aspectRatio: number;
}

export interface TmdbMovieEnrichment {
  tmdbId: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  posterUrl: string | null;
  backdropPath: string | null;
  backdropUrl: string | null;
  overview: string | null;
  tagline: string | null;
  releaseDate: string | null;
  runtime: number | null;
  genres: string[];
  tmdbRating: number | null;
  tmdbVoteCount: number;
  originalLanguage: string | null;
  productionCompanies: TmdbProductionCompany[];
  director: string | null;
  budget?: number | null;
  revenue?: number | null;
  status?: string | null;
  productionCountries?: TmdbProductionCountry[];
  spokenLanguages?: TmdbSpokenLanguage[];
}

export interface TmdbCardEnrichment {
  movieId: number;
  tmdbId: number | null;
  status: TmdbAvailabilityStatus;
  title: string;
  posterPath: string | null;
  posterUrl: string | null;
  backdropPath: string | null;
  backdropUrl: string | null;
  releaseDate: string | null;
  runtime: number | null;
  genres: string[];
  tmdbRating: number | null;
  tmdbVoteCount: number;
  overview: string | null;
}
