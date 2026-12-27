export type TmdbPosterSize = "w342" | "w500" | "w780";
export type TmdbBackdropSize = "w1280";
export type TmdbProfileSize = "w185";

export interface TmdbApiGenre {
  id: number;
  name: string;
}

export interface TmdbApiProductionCompany {
  id: number;
  name: string;
  origin_country?: string | null;
}

export interface TmdbApiProductionCountry {
  iso_3166_1: string;
  name: string;
}

export interface TmdbApiSpokenLanguage {
  iso_639_1: string;
  english_name?: string | null;
  name: string;
}

export interface TmdbApiBackdropImage {
  file_path: string;
  width?: number;
  height?: number;
  aspect_ratio?: number;
}

export interface TmdbApiImagesResponse {
  id: number;
  backdrops?: TmdbApiBackdropImage[];
}

export interface TmdbApiCastMember {
  id: number;
  name: string;
  character?: string | null;
  profile_path?: string | null;
  order?: number;
}

export interface TmdbApiCrewMember {
  id: number;
  name: string;
  job?: string | null;
  department?: string | null;
}

export interface TmdbApiVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official?: boolean;
  published_at?: string | null;
}

export interface TmdbApiMovieDetailsResponse {
  id: number;
  imdb_id?: string | null;
  title: string;
  original_title?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  tagline?: string | null;
  release_date?: string | null;
  runtime?: number | null;
  genres?: TmdbApiGenre[];
  vote_average?: number | null;
  vote_count?: number | null;
  popularity?: number | null;
  original_language?: string | null;
  production_companies?: TmdbApiProductionCompany[];
  production_countries?: TmdbApiProductionCountry[];
  spoken_languages?: TmdbApiSpokenLanguage[];
  budget?: number | null;
  revenue?: number | null;
  status?: string | null;
  credits?: {
    cast?: TmdbApiCastMember[];
    crew?: TmdbApiCrewMember[];
  };
  videos?: {
    results?: TmdbApiVideo[];
  };
  keywords?: {
    keywords?: Array<{ id: number; name: string }>;
  };
}

export interface TmdbApiMovieListItem {
  id: number;
  title: string;
  original_title?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  release_date?: string | null;
  genre_ids?: number[];
  vote_average?: number | null;
  vote_count?: number | null;
  popularity?: number | null;
  original_language?: string | null;
}

export interface TmdbApiMovieListResponse {
  page: number;
  total_pages: number;
  total_results: number;
  results: TmdbApiMovieListItem[];
}

export type TmdbDiscoveryFeed =
  | "trending"
  | "now_playing"
  | "popular"
  | "upcoming"
  | "top_rated";

export type TmdbErrorCode =
  | "TMDB_NOT_CONFIGURED"
  | "TMDB_UNAUTHORIZED"
  | "TMDB_FORBIDDEN"
  | "TMDB_NOT_FOUND"
  | "TMDB_RATE_LIMITED"
  | "TMDB_UPSTREAM_ERROR"
  | "TMDB_TIMEOUT"
  | "TMDB_INVALID_REQUEST";

export interface TmdbRequestOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}
