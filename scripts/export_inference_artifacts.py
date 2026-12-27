"""Export compact, versioned inference artifacts for the Next.js TypeScript ML engine.

Reuses the existing preprocessing, TF-IDF Content-Based, and Surprise SVD
Collaborative Filtering implementations without modifying ML behavior.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.collaborative_filtering import CollaborativeFilteringRecommender
from src.content_based import ContentBasedRecommender
from src.data_loader import get_default_data_dir, load_raw_data
from src.preprocessing import normalize_search_string, prepare_movie_metadata

SCHEMA_VERSION = "1.0.0"


def _sha256_file(filepath: Path) -> str:
    hasher = hashlib.sha256()
    with open(filepath, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def _parse_optional_int(value: Any) -> Optional[int]:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    if isinstance(value, (int, np.integer)):
        return int(value)
    text = str(value).strip()
    if not text or text.lower() == "nan":
        return None
    try:
        return int(float(text))
    except (ValueError, TypeError):
        return None


def _parse_optional_str(value: Any) -> Optional[str]:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    text = str(value).strip()
    if not text or text.lower() == "nan":
        return None
    return text


def _load_movies_df(data_dir: Path) -> pd.DataFrame:
    processed_path = data_dir / "movies_processed.csv"
    if processed_path.exists():
        movies_df = pd.read_csv(processed_path)
        if "genres" in movies_df.columns and not movies_df.empty and isinstance(movies_df["genres"].iloc[0], str):
            movies_df["genres"] = movies_df["genres"].apply(
                lambda x: ast.literal_eval(x) if isinstance(x, str) and x.startswith("[") else []
            )
        return movies_df

    raw = load_raw_data(data_dir)
    movies_df = prepare_movie_metadata(
        raw["movies"], raw["tags"], raw["ratings"], raw["links"]
    )
    movies_df.to_csv(processed_path, index=False, encoding="utf-8")
    return movies_df


def _write_compact_json(filepath: Path, payload: Any) -> None:
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)


def export_artifacts(
    data_dir: Optional[Path] = None,
    models_dir: Optional[Path] = None,
    output_dir: Optional[Path] = None,
    use_existing_joblib: bool = True,
) -> Dict[str, Any]:
    """Train or load models and export compact TypeScript-ready inference artifacts."""
    t0 = time.perf_counter()

    resolved_data_dir = data_dir or get_default_data_dir()
    resolved_models_dir = models_dir or (PROJECT_ROOT / "models")
    resolved_output_dir = output_dir or (PROJECT_ROOT / "ml-artifacts")
    resolved_output_dir.mkdir(parents=True, exist_ok=True)

    movies_df = _load_movies_df(resolved_data_dir).reset_index(drop=True)
    ratings_df = pd.read_csv(resolved_data_dir / "ratings.csv")

    if "search_title" not in movies_df.columns:
        movies_df["search_title"] = movies_df["clean_title"].apply(normalize_search_string)

    # 1. Load or fit Content-Based Recommender
    cb_joblib = resolved_models_dir / "content_model.joblib"
    if use_existing_joblib and cb_joblib.exists():
        cb_model = ContentBasedRecommender.load(cb_joblib)
    else:
        cb_model = ContentBasedRecommender(max_features=10000, ngram_range=(1, 2))
        cb_model.fit(movies_df)

    if cb_model.tfidf_matrix is None or cb_model.movies_df is None:
        raise RuntimeError("ContentBasedRecommender failed to produce tfidf_matrix.")

    # Align catalog order directly to cb_model.movies_df so TF-IDF row idx == catalog index
    aligned_movies = cb_model.movies_df.reset_index(drop=True)

    # 2. Load or fit Collaborative Filtering Recommender
    cf_joblib = resolved_models_dir / "cf_model.joblib"
    if use_existing_joblib and cf_joblib.exists():
        cf_model = CollaborativeFilteringRecommender.load(cf_joblib)
    else:
        cf_model = CollaborativeFilteringRecommender(
            n_factors=50,
            n_epochs=25,
            lr_all=0.005,
            reg_all=0.02,
            random_state=42,
        )
        cf_model.fit(ratings_df)

    # 3. Export catalog.json (single source of truth for movie metadata)
    genre_set = set()
    catalog_movies: List[Dict[str, Any]] = []
    for _, row in aligned_movies.iterrows():
        raw_genres = row.get("genres", [])
        genres_list = [g for g in raw_genres if isinstance(g, str) and g and g != "(no genres listed)"] if isinstance(raw_genres, list) else []
        genre_set.update(genres_list)

        clean_title = str(row.get("clean_title", "")).strip()
        search_title = _parse_optional_str(row.get("search_title")) or normalize_search_string(clean_title)
        tags_text = _parse_optional_str(row.get("tags_text")) or ""

        catalog_movies.append({
            "movieId": int(row["movieId"]),
            "title": str(row["title"]),
            "cleanTitle": clean_title,
            "searchTitle": search_title,
            "year": _parse_optional_int(row.get("year")),
            "genres": genres_list,
            "genresStr": str(row.get("genres_str", "Unknown")),
            "tagsText": tags_text,
            "voteCount": int(row.get("vote_count", 0)),
            "voteAverage": float(row.get("vote_average", 0.0)),
            "weightedRating": float(row.get("weighted_rating", 0.0)),
            "imdbId": _parse_optional_str(row.get("imdbId")),
            "tmdbId": _parse_optional_int(row.get("tmdbId")),
        })

    sorted_genres = sorted(genre_set)
    catalog_path = resolved_output_dir / "catalog.json"
    _write_compact_json(
        catalog_path,
        {
            "schemaVersion": SCHEMA_VERSION,
            "genres": sorted_genres,
            "movies": catalog_movies,
        },
    )

    # 4. Export tfidf.json (sparse L2-normalized vectors aligned 1:1 with catalog.movies)
    csr = cb_model.tfidf_matrix.tocsr()
    csr.sort_indices()
    sparse_vectors: List[List[List[Any]]] = []
    for idx in range(csr.shape[0]):
        start = int(csr.indptr[idx])
        end = int(csr.indptr[idx + 1])
        col_indices = [int(c) for c in csr.indices[start:end]]
        col_values = [float(v) for v in csr.data[start:end]]
        sparse_vectors.append([col_indices, col_values])

    tfidf_path = resolved_output_dir / "tfidf.json"
    _write_compact_json(
        tfidf_path,
        {
            "schemaVersion": SCHEMA_VERSION,
            "numMovies": int(csr.shape[0]),
            "numFeatures": int(csr.shape[1]),
            "vectors": sparse_vectors,
        },
    )

    # 5. Export SVD parameters (svd.json + svd_factors.bin with exact IEEE-754 float64)
    algo = cf_model.algo
    trainset = algo.trainset
    n_users = int(trainset.n_users)
    n_items = int(trainset.n_items)
    n_factors = int(cf_model.n_factors)

    user_ids = [int(trainset.to_raw_uid(u)) for u in range(n_users)]
    item_ids = [int(trainset.to_raw_iid(i)) for i in range(n_items)]

    pu_f64 = np.asarray(algo.pu, dtype="<f8")
    qi_f64 = np.asarray(algo.qi, dtype="<f8")
    if pu_f64.shape != (n_users, n_factors) or qi_f64.shape != (n_items, n_factors):
        raise ValueError(
            f"Unexpected SVD matrix shapes: pu={pu_f64.shape}, qi={qi_f64.shape}"
        )

    svd_factors_path = resolved_output_dir / "svd_factors.bin"
    with open(svd_factors_path, "wb") as f:
        f.write(pu_f64.tobytes(order="C"))
        f.write(qi_f64.tobytes(order="C"))

    pu_length = n_users * n_factors
    qi_length = n_items * n_factors
    svd_meta_path = resolved_output_dir / "svd.json"
    _write_compact_json(
        svd_meta_path,
        {
            "schemaVersion": SCHEMA_VERSION,
            "globalMean": float(trainset.global_mean),
            "nUsers": n_users,
            "nItems": n_items,
            "nFactors": n_factors,
            "userIds": user_ids,
            "itemIds": item_ids,
            "bu": [float(v) for v in algo.bu],
            "bi": [float(v) for v in algo.bi],
            "factorsFile": "svd_factors.bin",
            "factorsLayout": {
                "dtype": "float64",
                "endianness": "little",
                "puOffsetBytes": 0,
                "puLength": pu_length,
                "qiOffsetBytes": pu_length * 8,
                "qiLength": qi_length,
            },
        },
    )

    # 6. Export user_history.json (single mapping serving both user ratings & seen exclusions)
    user_ratings_map: Dict[str, List[List[Any]]] = {}
    for uid, group in ratings_df.groupby("userId", sort=True):
        pairs = [
            [int(mid), float(rating)]
            for mid, rating in zip(group["movieId"], group["rating"])
        ]
        user_ratings_map[str(int(uid))] = pairs

    user_history_path = resolved_output_dir / "user_history.json"
    _write_compact_json(
        user_history_path,
        {
            "schemaVersion": SCHEMA_VERSION,
            "userRatings": user_ratings_map,
        },
    )

    # 7. Verify evaluation_results.json presence (authoritative evaluation metrics)
    eval_path = resolved_models_dir / "evaluation_results.json"
    if not eval_path.exists():
        raise FileNotFoundError(
            f"Missing evaluation metrics file: {eval_path}. Run scripts/evaluate_models.py first."
        )

    # 8. Build manifest.json with sizes & SHA-256 checksums
    artifact_entries: Dict[str, Dict[str, Any]] = {}
    for path, fmt in [
        (catalog_path, "json"),
        (tfidf_path, "json"),
        (svd_meta_path, "json"),
        (svd_factors_path, "binary-float64-le"),
        (user_history_path, "json"),
    ]:
        artifact_entries[path.name] = {
            "path": f"ml-artifacts/{path.name}",
            "bytes": int(path.stat().st_size),
            "sha256": _sha256_file(path),
            "format": fmt,
        }

    artifact_entries["evaluation_results.json"] = {
        "path": "models/evaluation_results.json",
        "bytes": int(eval_path.stat().st_size),
        "sha256": _sha256_file(eval_path),
        "format": "json",
    }

    total_bytes = sum(entry["bytes"] for entry in artifact_entries.values())

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "dataset": "MovieLens Latest Small",
        "counts": {
            "movies": len(catalog_movies),
            "ratedMovies": n_items,
            "users": n_users,
            "ratings": int(len(ratings_df)),
            "genres": len(sorted_genres),
            "tfidfFeatures": int(csr.shape[1]),
        },
        "modelDimensions": {
            "tfidfMaxFeatures": 10000,
            "tfidfNgramRange": [1, 2],
            "svdFactors": n_factors,
            "svdEpochs": int(cf_model.n_epochs),
        },
        "totalBytes": total_bytes,
        "artifacts": artifact_entries,
    }

    manifest_path = resolved_output_dir / "manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    elapsed = time.perf_counter() - t0
    manifest["exportDurationSeconds"] = round(elapsed, 3)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export compact inference artifacts for CineMatch 2.0."
    )
    parser.add_argument(
        "--retrain",
        action="store_true",
        help="Force retraining models from scratch instead of loading existing joblib files.",
    )
    args = parser.parse_args()

    print("=" * 64)
    print(" CineMatch 2.0: Inference Artifact Export Pipeline")
    print("=" * 64)

    manifest = export_artifacts(use_existing_joblib=not args.retrain)
    print(f"Schema version : {manifest['schemaVersion']}")
    print(f"Movies         : {manifest['counts']['movies']:,}")
    print(f"Users          : {manifest['counts']['users']:,}")
    print(f"TF-IDF shape   : ({manifest['counts']['movies']}, {manifest['counts']['tfidfFeatures']})")
    print(f"SVD factors    : {manifest['modelDimensions']['svdFactors']}")
    print(f"Total size     : {manifest['totalBytes'] / (1024 * 1024):.2f} MB")
    print("\nArtifacts:")
    for name, info in manifest["artifacts"].items():
        print(f"  - {info['path']:<36} {info['bytes']:>10,} B  sha256={info['sha256'][:12]}...")
    print(f"\n[SUCCESS] Exported in {manifest['exportDurationSeconds']:.2f}s")


if __name__ == "__main__":
    main()
