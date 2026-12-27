"""Tests validating the exported ML inference artifacts and manifest integrity."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = PROJECT_ROOT / "ml-artifacts"


def test_manifest_and_checksums():
    manifest_path = ARTIFACTS_DIR / "manifest.json"
    assert manifest_path.is_file(), "ml-artifacts/manifest.json must exist"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest["schemaVersion"] == "1.0.0"
    assert manifest["counts"]["movies"] == 9742
    assert manifest["counts"]["users"] == 610
    assert manifest["counts"]["tfidfFeatures"] == 10000
    assert manifest["modelDimensions"]["svdFactors"] == 50

    for name, entry in manifest["artifacts"].items():
        target = PROJECT_ROOT / entry["path"]
        assert target.is_file(), f"Missing artifact referenced in manifest: {entry['path']}"
        assert target.stat().st_size == entry["bytes"], f"Size mismatch for {name}"
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        assert digest == entry["sha256"], f"SHA-256 mismatch for {name}"


def test_catalog_and_missing_tmdb_representation():
    catalog = json.loads((ARTIFACTS_DIR / "catalog.json").read_text(encoding="utf-8"))
    movies = catalog["movies"]
    assert len(movies) == 9742

    by_id = {m["movieId"]: m for m in movies}
    assert by_id[1]["tmdbId"] == 862
    assert by_id[1]["year"] == 1995
    # Movie 791 in ml-latest-small has missing tmdbId in links.csv
    assert by_id[791]["tmdbId"] is None
    assert by_id[791]["imdbId"] == "tt0113610"


def test_svd_binary_and_tfidf_alignment():
    catalog = json.loads((ARTIFACTS_DIR / "catalog.json").read_text(encoding="utf-8"))
    tfidf = json.loads((ARTIFACTS_DIR / "tfidf.json").read_text(encoding="utf-8"))
    svd = json.loads((ARTIFACTS_DIR / "svd.json").read_text(encoding="utf-8"))
    svd_bin = (ARTIFACTS_DIR / "svd_factors.bin").read_bytes()

    assert tfidf["numMovies"] == len(catalog["movies"]) == len(tfidf["vectors"])
    expected_bytes = (svd["nUsers"] * svd["nFactors"] + svd["nItems"] * svd["nFactors"]) * 8
    assert len(svd_bin) == expected_bytes
