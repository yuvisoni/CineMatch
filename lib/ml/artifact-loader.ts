import fs from "node:fs";
import path from "node:path";
import type { EvaluationMetrics } from "@/types";
import type {
  ArtifactManifest,
  CatalogArtifact,
  LoadedMlState,
  SvdMetadataArtifact,
  TfidfArtifact,
  UserHistoryArtifact,
} from "./types";

const EXPECTED_SCHEMA_VERSION = "1.0.0";

const globalForMl = globalThis as typeof globalThis & {
  __cinematchMlState?: LoadedMlState;
};

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("lib/ml/* modules must only be executed on the server.");
  }
}

function resolveArtifactFile(filename: string): string {
  return path.join(process.cwd(), "ml-artifacts", filename);
}

function resolveEvaluationFile(): string {
  return path.join(process.cwd(), "models", "evaluation_results.json");
}

function readJsonFile<T>(filepath: string): T {
  const raw = fs.readFileSync(filepath, "utf-8");
  return JSON.parse(raw) as T;
}

function loadBinaryFloat64Buffer(
  filepath: string,
  expectedLength: number,
  offsetBytes: number
): Float64Array {
  const buf = fs.readFileSync(filepath);
  const byteLength = expectedLength * 8;
  if (offsetBytes + byteLength > buf.byteLength) {
    throw new Error(
      `Invalid binary artifact size for ${filepath}: expected at least ${offsetBytes + byteLength} bytes, got ${buf.byteLength}.`
    );
  }
  const sliced = buf.subarray(offsetBytes, offsetBytes + byteLength);
  // Copy into a freshly aligned ArrayBuffer so Float64Array view never suffers byteOffset misalignment
  const aligned = new ArrayBuffer(byteLength);
  new Uint8Array(aligned).set(sliced);
  return new Float64Array(aligned);
}

export function loadMlState(): LoadedMlState {
  assertServerOnly();

  if (globalForMl.__cinematchMlState) {
    return globalForMl.__cinematchMlState;
  }

  const startMs = performance.now();

  const manifest = readJsonFile<ArtifactManifest>(
    resolveArtifactFile("manifest.json")
  );
  if (manifest.schemaVersion !== EXPECTED_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported manifest schemaVersion: ${manifest.schemaVersion}`
    );
  }

  const catalog = readJsonFile<CatalogArtifact>(
    resolveArtifactFile("catalog.json")
  );
  const tfidf = readJsonFile<TfidfArtifact>(
    resolveArtifactFile("tfidf.json")
  );
  const svdMeta = readJsonFile<SvdMetadataArtifact>(
    resolveArtifactFile("svd.json")
  );
  const userHistory = readJsonFile<UserHistoryArtifact>(
    resolveArtifactFile("user_history.json")
  );
  const evaluationResults = readJsonFile<EvaluationMetrics>(
    resolveEvaluationFile()
  );

  if (catalog.movies.length !== tfidf.numMovies) {
    throw new Error(
      `Artifact alignment mismatch: catalog has ${catalog.movies.length} movies, tfidf has ${tfidf.numMovies}.`
    );
  }

  const svdFactorsPath = resolveArtifactFile(svdMeta.factorsFile);
  const pu = loadBinaryFloat64Buffer(
    svdFactorsPath,
    svdMeta.factorsLayout.puLength,
    svdMeta.factorsLayout.puOffsetBytes
  );
  const qi = loadBinaryFloat64Buffer(
    svdFactorsPath,
    svdMeta.factorsLayout.qiLength,
    svdMeta.factorsLayout.qiOffsetBytes
  );

  const movieIdxById = new Map<number, number>();
  const movieIdxByTmdbId = new Map<number, number>();
  const cleanTitleLowerToId = new Map<string, number>();
  const titleLowerToId = new Map<string, number>();

  for (let i = 0; i < catalog.movies.length; i += 1) {
    const movie = catalog.movies[i];
    if (!movie) continue;
    movieIdxById.set(movie.movieId, i);
    if (movie.tmdbId !== null && Number.isInteger(movie.tmdbId) && movie.tmdbId > 0) {
      if (!movieIdxByTmdbId.has(movie.tmdbId)) {
        movieIdxByTmdbId.set(movie.tmdbId, i);
      }
    }

    // Preserve last-write or first-write? Python dict comprehension overwrites on duplicates;
    // matching Python `{row["title"].strip().lower(): int(row["movieId"]) for ...}`
    const cleanKey = movie.cleanTitle.trim().toLowerCase();
    cleanTitleLowerToId.set(cleanKey, movie.movieId);

    const titleKey = movie.title.trim().toLowerCase();
    titleLowerToId.set(titleKey, movie.movieId);
  }

  const userIdxById = new Map<number, number>();
  for (let u = 0; u < svdMeta.userIds.length; u += 1) {
    const uid = svdMeta.userIds[u];
    if (uid !== undefined) {
      userIdxById.set(uid, u);
    }
  }

  const itemIdxById = new Map<number, number>();
  for (let i = 0; i < svdMeta.itemIds.length; i += 1) {
    const iid = svdMeta.itemIds[i];
    if (iid !== undefined) {
      itemIdxById.set(iid, i);
    }
  }

  const userRatingsById = new Map<number, Map<number, number>>();
  for (const [uidKey, pairs] of Object.entries(userHistory.userRatings)) {
    const uid = Number(uidKey);
    const ratingsMap = new Map<number, number>();
    for (const [mid, rating] of pairs) {
      ratingsMap.set(mid, rating);
    }
    userRatingsById.set(uid, ratingsMap);
  }

  const coldInitMs = Number((performance.now() - startMs).toFixed(3));

  const state: LoadedMlState = {
    manifest,
    catalog,
    tfidf,
    svd: {
      globalMean: svdMeta.globalMean,
      nUsers: svdMeta.nUsers,
      nItems: svdMeta.nItems,
      nFactors: svdMeta.nFactors,
      userIds: svdMeta.userIds,
      itemIds: svdMeta.itemIds,
      bu: Float64Array.from(svdMeta.bu),
      bi: Float64Array.from(svdMeta.bi),
      pu,
      qi,
      userIdxById,
      itemIdxById,
    },
    movieIdxById,
    movieIdxByTmdbId,
    cleanTitleLowerToId,
    titleLowerToId,
    userRatingsById,
    evaluationResults,
    coldInitMs,
    loadedAtIso: new Date().toISOString(),
  };

  globalForMl.__cinematchMlState = state;
  return state;
}

export function resetMlCacheForTests(): void {
  delete globalForMl.__cinematchMlState;
}
