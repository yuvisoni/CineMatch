import type { EvaluationMetrics } from "@/types";

export interface CatalogMovieRow {
  movieId: number;
  title: string;
  cleanTitle: string;
  searchTitle: string;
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

export interface CatalogArtifact {
  schemaVersion: string;
  genres: string[];
  movies: CatalogMovieRow[];
}

export type SparseVectorTuple = [number[], number[]];

export interface TfidfArtifact {
  schemaVersion: string;
  numMovies: number;
  numFeatures: number;
  vectors: SparseVectorTuple[];
}

export interface SvdMetadataArtifact {
  schemaVersion: string;
  globalMean: number;
  nUsers: number;
  nItems: number;
  nFactors: number;
  userIds: number[];
  itemIds: number[];
  bu: number[];
  bi: number[];
  factorsFile: string;
  factorsLayout: {
    dtype: string;
    endianness: string;
    puOffsetBytes: number;
    puLength: number;
    qiOffsetBytes: number;
    qiLength: number;
  };
}

export interface UserHistoryArtifact {
  schemaVersion: string;
  userRatings: Record<string, Array<[number, number]>>;
}

export interface ArtifactManifest {
  schemaVersion: string;
  generatedAt: string;
  dataset: string;
  counts: {
    movies: number;
    ratedMovies: number;
    users: number;
    ratings: number;
    genres: number;
    tfidfFeatures: number;
  };
  modelDimensions: {
    tfidfMaxFeatures: number;
    tfidfNgramRange: [number, number];
    svdFactors: number;
    svdEpochs: number;
  };
  totalBytes: number;
  artifacts: Record<
    string,
    {
      path: string;
      bytes: number;
      sha256: string;
      format: string;
    }
  >;
}

export interface LoadedMlState {
  manifest: ArtifactManifest;
  catalog: CatalogArtifact;
  tfidf: TfidfArtifact;
  svd: {
    globalMean: number;
    nUsers: number;
    nItems: number;
    nFactors: number;
    userIds: number[];
    itemIds: number[];
    bu: Float64Array;
    bi: Float64Array;
    pu: Float64Array;
    qi: Float64Array;
    userIdxById: Map<number, number>;
    itemIdxById: Map<number, number>;
  };
  movieIdxById: Map<number, number>;
  movieIdxByTmdbId: Map<number, number>;
  cleanTitleLowerToId: Map<string, number>;
  titleLowerToId: Map<string, number>;
  userRatingsById: Map<number, Map<number, number>>;
  evaluationResults: EvaluationMetrics;
  coldInitMs: number;
  loadedAtIso: string;
}
