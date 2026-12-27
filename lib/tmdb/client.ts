import { getTmdbReadAccessToken } from "../env";
import type { TmdbErrorCode, TmdbRequestOptions } from "./types";

const TMDB_API_BASE_URL = "https://api.themoviedb.org/3";
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 250;
const MAX_RETRY_AFTER_MS = 10_000;

export class TmdbClientError extends Error {
  readonly status: number;
  readonly code: TmdbErrorCode;
  readonly retryable: boolean;

  constructor(
    status: number,
    code: TmdbErrorCode,
    message: string,
    retryable: boolean
  ) {
    super(message);
    this.name = "TmdbClientError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("lib/tmdb/client.ts must only be executed on the server.");
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.ceil(seconds * 1000), MAX_RETRY_AFTER_MS);
    }
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const diff = dateMs - Date.now();
    if (diff > 0) {
      return Math.min(diff, MAX_RETRY_AFTER_MS);
    }
  }
  return null;
}

function validateTmdbPath(endpointPath: string): string {
  const trimmed = endpointPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("://") ||
    trimmed.includes("..")
  ) {
    throw new TmdbClientError(
      400,
      "TMDB_INVALID_REQUEST",
      "Invalid TMDB endpoint path.",
      false
    );
  }
  return trimmed;
}

function mapHttpError(status: number): TmdbClientError {
  if (status === 401) {
    return new TmdbClientError(
      401,
      "TMDB_UNAUTHORIZED",
      "TMDB authentication failed (HTTP 401).",
      false
    );
  }
  if (status === 403) {
    return new TmdbClientError(
      403,
      "TMDB_FORBIDDEN",
      "TMDB access forbidden (HTTP 403).",
      false
    );
  }
  if (status === 404) {
    return new TmdbClientError(
      404,
      "TMDB_NOT_FOUND",
      "TMDB resource not found (HTTP 404).",
      false
    );
  }
  if (status === 429) {
    return new TmdbClientError(
      429,
      "TMDB_RATE_LIMITED",
      "TMDB rate limit exceeded (HTTP 429).",
      true
    );
  }
  if (status >= 500) {
    return new TmdbClientError(
      status,
      "TMDB_UPSTREAM_ERROR",
      `TMDB upstream server error (HTTP ${status}).`,
      true
    );
  }
  return new TmdbClientError(
    status,
    "TMDB_INVALID_REQUEST",
    `TMDB request rejected (HTTP ${status}).`,
    false
  );
}

export async function tmdbFetchJson<T>(
  endpointPath: string,
  options: TmdbRequestOptions = {}
): Promise<T> {
  assertServerOnly();
  const safePath = validateTmdbPath(endpointPath);

  const token = getTmdbReadAccessToken();
  if (!token) {
    throw new TmdbClientError(
      503,
      "TMDB_NOT_CONFIGURED",
      "TMDB server token is not configured.",
      false
    );
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const sleepFn = options.sleepImpl ?? defaultSleep;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const targetUrl = `${TMDB_API_BASE_URL}${safePath}`;

  let lastError: TmdbClientError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(targetUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: controller.signal,
        cache: "no-store",
      });

      clearTimeout(timer);

      if (response.ok) {
        return (await response.json()) as T;
      }

      const mapped = mapHttpError(response.status);
      lastError = mapped;

      if (!mapped.retryable || attempt === maxRetries) {
        throw mapped;
      }

      const retryAfterMs =
        response.status === 429
          ? parseRetryAfterMs(response.headers.get("retry-after"))
          : null;
      const backoffMs =
        retryAfterMs ?? Math.min(baseDelayMs * 2 ** attempt, MAX_RETRY_AFTER_MS);
      await sleepFn(backoffMs);
    } catch (error) {
      clearTimeout(timer);

      if (error instanceof TmdbClientError) {
        if (!error.retryable || attempt === maxRetries) {
          throw error;
        }
        lastError = error;
        continue;
      }

      const isAbort =
        error instanceof Error &&
        (error.name === "AbortError" || error.message.toLowerCase().includes("abort"));

      lastError = new TmdbClientError(
        504,
        isAbort ? "TMDB_TIMEOUT" : "TMDB_UPSTREAM_ERROR",
        isAbort
          ? `TMDB request timed out after ${timeoutMs}ms.`
          : "TMDB network request failed.",
        true
      );

      if (attempt === maxRetries) {
        throw lastError;
      }

      const backoffMs = Math.min(baseDelayMs * 2 ** attempt, MAX_RETRY_AFTER_MS);
      await sleepFn(backoffMs);
    }
  }

  throw (
    lastError ??
    new TmdbClientError(
      502,
      "TMDB_UPSTREAM_ERROR",
      "TMDB request failed after retries.",
      false
    )
  );
}
