import type { ImageLoaderProps } from "next/image";

const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p";
const SAFE_TMDB_PATH_REGEX = /^\/[A-Za-z0-9_.-]+$/;

export type PosterSize = "w342" | "w500" | "w780";
export type BackdropSize = "w1280";
export type ProfileSize = "w185";

export function sanitizeImagePath(path: string | null | undefined): string | null {
  if (!path || typeof path !== "string") return null;
  const trimmed = path.trim();
  return SAFE_TMDB_PATH_REGEX.test(trimmed) ? trimmed : null;
}

export function getPosterImageUrl(
  posterPath: string | null | undefined,
  size: PosterSize = "w500"
): string | null {
  const safe = sanitizeImagePath(posterPath);
  return safe ? `${TMDB_IMAGE_BASE_URL}/${size}${safe}` : null;
}

export function getBackdropImageUrl(
  backdropPath: string | null | undefined,
  size: BackdropSize = "w1280"
): string | null {
  const safe = sanitizeImagePath(backdropPath);
  return safe ? `${TMDB_IMAGE_BASE_URL}/${size}${safe}` : null;
}

export function getProfileImageUrl(
  profilePath: string | null | undefined,
  size: ProfileSize = "w185"
): string | null {
  const safe = sanitizeImagePath(profilePath);
  return safe ? `${TMDB_IMAGE_BASE_URL}/${size}${safe}` : null;
}

export function tmdbPosterLoader({ src, width }: ImageLoaderProps): string {
  const size: PosterSize =
    width <= 380 ? "w342" : width <= 580 ? "w500" : "w780";
  return `${TMDB_IMAGE_BASE_URL}/${size}${src}`;
}

export function tmdbBackdropLoader({ src, width }: ImageLoaderProps): string {
  const size = width <= 828 ? "w780" : "w1280";
  return `${TMDB_IMAGE_BASE_URL}/${size}${src}`;
}

export function tmdbProfileLoader({ src }: ImageLoaderProps): string {
  return `${TMDB_IMAGE_BASE_URL}/w185${src}`;
}
