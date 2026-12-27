/**
 * Collision-safe canonical movie identity helpers bridging MovieLens and TMDB IDs.
 *
 * - MovieLens dataset movieIds range from 1 to 193,609 (< 100,000,000).
 * - External TMDB-only films are mapped deterministically to
 *   TMDB_ID_OFFSET + tmdbId (e.g. 100,872,585 for Oppenheimer), fitting
 *   cleanly inside 32-bit PostgreSQL INTEGER (max 2,147,483,647) without
 *   colliding with any MovieLens ID or requiring database schema changes.
 */

export const TMDB_ID_OFFSET = 100_000_000;
export const MAX_CANONICAL_MOVIE_ID = 2_147_483_647;

export function isTmdbCanonicalId(movieId: number): boolean {
  return (
    Number.isInteger(movieId) &&
    movieId > TMDB_ID_OFFSET &&
    movieId <= MAX_CANONICAL_MOVIE_ID
  );
}

export function encodeTmdbMovieId(tmdbId: number): number {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    throw new Error(`Invalid TMDB id: ${tmdbId}`);
  }
  const encoded = TMDB_ID_OFFSET + tmdbId;
  if (encoded > MAX_CANONICAL_MOVIE_ID) {
    throw new Error(`TMDB id overflow: ${tmdbId}`);
  }
  return encoded;
}

export function decodeTmdbMovieId(movieId: number): number | null {
  if (!isTmdbCanonicalId(movieId)) {
    return null;
  }
  return movieId - TMDB_ID_OFFSET;
}

export function isValidCanonicalMovieIdShape(id: number): boolean {
  return (
    Number.isInteger(id) && id >= 1 && id <= MAX_CANONICAL_MOVIE_ID
  );
}
