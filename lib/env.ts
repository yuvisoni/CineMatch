/**
 * Server-only environment configuration helpers.
 * Never import this module in Client Components or log secret values.
 */

export function getTmdbReadAccessToken(): string | null {
  if (typeof window !== "undefined") {
    throw new Error("getTmdbReadAccessToken() must only be called on the server.");
  }

  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  return token && token.length > 0 ? token : null;
}

export function isTmdbConfigured(): boolean {
  return getTmdbReadAccessToken() !== null;
}
