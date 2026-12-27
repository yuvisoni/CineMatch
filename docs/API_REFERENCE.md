# CineMatch 2.0 — Backend API Reference

All endpoints run on the Next.js Node.js runtime (`export const runtime = "nodejs"`) and return `application/json`. Missing TMDB identifiers are represented as `null`. Raw SVD matrices, TF-IDF vectors, historical user rating datasets, and environment secrets are never exposed.

---

## Error Response Format

All error responses (`400`, `404`, `413`, `500`) share a consistent JSON envelope:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description"
  }
}
```

---

## Endpoints

### `GET /api/health`
Returns lazy-loaded ML engine status, schema version, dataset counts, model dimensions, and cold-initialization duration.
- **Cache-Control**: `no-store`
- **200 Response**: `{ "status": "ok", "schemaVersion": "1.0.0", "dataset": "...", "counts": { ... }, "modelDimensions": { ... }, "coldInitMs": 147.76, "loadedAt": "..." }`

---

### `GET /api/genres`
Returns the sorted list of genres present in the MovieLens catalog.
- **Cache-Control**: `public, s-maxage=3600, stale-while-revalidate=86400`
- **200 Response**: `{ "genres": ["Action", ...], "count": 19 }`

---

### `GET /api/movies`
Returns paginated movie lists by category or sort order.
- **Query Parameters**:
  - `category`: `"popular"` (default) | `"highest_rated"` | `"all"`
  - `genre`: Optional genre name (or `"All"`)
  - `sort`: Optional override (`"popular" | "weighted" | "rating" | "year_desc" | "year_asc" | "title"`)
  - `page`: Integer `1..10000` (default `1`)
  - `limit`: Integer `1..100` (default `12`)
- **Cache-Control**: `public, s-maxage=300, stale-while-revalidate=3600`
- **200 Response**: `{ "items": MovieRecord[], "page": number, "limit": number, "total": number, "totalPages": number }`
- **400 Errors**: Invalid `category`, `sort`, `page`, or `limit`.

---

### `GET /api/movies/[id]`
Fetches metadata for a single movie by MovieLens `movieId`.
- **Path Parameter**: `id` (positive integer `1..10000000`)
- **Cache-Control**: `public, s-maxage=3600, stale-while-revalidate=86400`
- **200 Response**: `{ "movie": MovieRecord }`
- **400 / 404**: Non-integer `id` (`400`), unknown `movieId` (`404`).

---

### `GET /api/movies/[id]/similar`
Computes on-demand TF-IDF cosine similarity recommendations for the specified movie, excluding the query movie itself.
- **Path Parameter**: `id` (positive integer)
- **Query Parameter**: `limit` (`1..50`, default `10`)
- **Cache-Control**: `public, s-maxage=3600, stale-while-revalidate=86400`
- **200 Response**: `{ "movieId": number, "count": number, "items": RecommendationItem[] }`
- **400 / 404**: Invalid parameters (`400`), unknown `movieId` (`404`).

---

### `GET /api/search`
Searches and filters the movie catalog with accent/punctuation-normalized fuzzy title matching.
- **Query Parameters**:
  - `q` (or `query`): Search string (max 200 chars)
  - `genre`: Optional genre filter
  - `minYear` / `maxYear`: Optional release year bounds (`1880..2030`, `minYear <= maxYear`)
  - `minRating`: Optional minimum `voteAverage` (`0..5`)
  - `sort`: `"popular"` (default) | `"weighted"` | `"rating"` | `"year_desc"` | `"year_asc"` | `"title"`
  - `page`: Integer `1..10000` (default `1`)
  - `limit`: Integer `1..100` (default `24`)
- **Cache-Control**: `public, s-maxage=300, stale-while-revalidate=3600`
- **200 Response**: `{ "query": string, "items": MovieRecord[], "page": number, "limit": number, "total": number, "totalPages": number }`

---

### `POST /api/recommendations`
Generates personalized recommendations using Hybrid, Content-Based, or Collaborative Filtering (SVD).
- **Max Request Body Size**: `32,768` bytes (returns `413 PAYLOAD_TOO_LARGE` if exceeded).
- **Cache-Control**: `no-store`
- **Request JSON**:
  ```json
  {
    "mode": "hybrid",
    "userId": 1,
    "ratings": { "1": 5.0, "260": 5.0 },
    "contentWeight": 0.5,
    "topN": 10,
    "excludeIds": [318]
  }
  ```
  - `mode`: `"hybrid"` (default) | `"content"` | `"collaborative"`
  - `userId`: Optional positive integer (required for `"collaborative"`)
  - `ratings`: Optional object `{ [movieId]: rating }` or array `[{ movieId, rating }]` (max 200 entries, ratings `0.5..5.0`)
  - `contentWeight`: Number `0..1` (default `0.5`)
  - `topN`: Integer `1..50` (default `10`)
  - `excludeIds`: Optional array of positive integer movie IDs (max 500 entries)
- **200 Response**:
  ```json
  {
    "mode": "hybrid",
    "count": 10,
    "meta": {
      "knownUser": true,
      "coldStart": false,
      "contentWeight": 0.5,
      "collaborativeWeight": 0.5
    },
    "items": []
  }
  ```
- **400 / 404 / 413**: Malformed JSON or invalid fields (`400`), unknown `userId` in `collaborative` mode (`404`), payload > 32 KB (`413`). Empty `ratings` in `hybrid`/`content` without `userId` returns `200` with `items: []`.

---

### `GET /api/insights`
Returns genuine 80/20 offline evaluation benchmarks (`models/evaluation_results.json`) alongside live catalog analytics (rating histogram, genre distribution, release year distribution 1920–2020).
- **Cache-Control**: `public, s-maxage=3600, stale-while-revalidate=86400`
- **200 Response**: `{ "evaluation": EvaluationMetrics, "analytics": { ... } }`

---

## TMDB Enrichment Endpoints (Phase 04)

All TMDB endpoints resolve MovieLens `movieId` internally via `ml-artifacts/catalog.json`, authenticate server-side using `TMDB_READ_ACCESS_TOKEN`, and never expose credentials, authorization headers, or arbitrary external URLs.

### `GET /api/movies/[id]/details`
Retrieves MovieLens movie metadata alongside TMDB movie details (overview, tagline, runtime, director, production companies, poster/backdrop paths, TMDB rating).
- **Path Parameter**: `id` (MovieLens positive integer `1..10000000`)
- **200 Response**: `{ "movie": MovieRecord, "tmdbStatus": "ok" | "missing_tmdb_id" | "not_found" | "unavailable", "tmdb": TmdbMovieEnrichment | null }`
- **Cache-Control**: `public, s-maxage=86400, stale-while-revalidate=86400` (`no-store` when `unavailable`).

### `GET /api/movies/[id]/cast`
Retrieves director and top-20 cast members with `w185` profile URLs for a MovieLens movie.
- **200 Response**: `{ "movieId": number, "tmdbId": number | null, "tmdbStatus": TmdbAvailabilityStatus, "director": string | null, "castCount": number, "cast": TmdbCastMember[] }`
- **Cache-Control**: `public, s-maxage=604800, stale-while-revalidate=604800` (`no-store` when `unavailable`).

### `GET /api/movies/[id]/trailers`
Retrieves prioritized, validated YouTube trailers (`1. Official Trailer`, `2. Other Trailer`, `3. Official Teaser`).
- **200 Response**: `{ "movieId": number, "tmdbId": number | null, "tmdbStatus": TmdbAvailabilityStatus, "primaryTrailer": TmdbTrailer | null, "count": number, "trailers": TmdbTrailer[] }`
- **Cache-Control**: `public, s-maxage=86400, stale-while-revalidate=86400` (`no-store` when `unavailable`).

### `POST /api/movies/enrich`
Batch-enriches up to `50` MovieLens `movieIds` with card-level TMDB metadata using deduplicated upstream calls and bounded concurrency (`5` workers), preserving exact input order and returning partial results on per-item failures.
- **Max Request Body Size**: `16,384` bytes
- **Request JSON**: `{ "movieIds": [1, 260, 791] }`
- **200 Response**: `{ "count": number, "items": TmdbCardEnrichment[] }`
- **400 / 413**: Non-array, empty, >50 IDs, or non-integer ID (`400`); payload > 16 KB (`413`).
