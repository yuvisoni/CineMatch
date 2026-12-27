import type {
  TmdbBackdropSize,
  TmdbPosterSize,
  TmdbProfileSize,
} from "./types";

const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p";
const SAFE_TMDB_PATH_REGEX = /^\/[A-Za-z0-9_.-]+$/;

export function sanitizeTmdbImagePath(
  imagePath: string | null | undefined
): string | null {
  if (!imagePath || typeof imagePath !== "string") {
    return null;
  }
  const trimmed = imagePath.trim();
  if (!SAFE_TMDB_PATH_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function buildPosterUrl(
  posterPath: string | null | undefined,
  size: TmdbPosterSize = "w500"
): string | null {
  const safePath = sanitizeTmdbImagePath(posterPath);
  return safePath ? `${TMDB_IMAGE_BASE_URL}/${size}${safePath}` : null;
}

export function buildBackdropUrl(
  backdropPath: string | null | undefined,
  size: TmdbBackdropSize = "w1280"
): string | null {
  const safePath = sanitizeTmdbImagePath(backdropPath);
  return safePath ? `${TMDB_IMAGE_BASE_URL}/${size}${safePath}` : null;
}

export function buildProfileUrl(
  profilePath: string | null | undefined,
  size: TmdbProfileSize = "w185"
): string | null {
  const safePath = sanitizeTmdbImagePath(profilePath);
  return safePath ? `${TMDB_IMAGE_BASE_URL}/${size}${safePath}` : null;
}
