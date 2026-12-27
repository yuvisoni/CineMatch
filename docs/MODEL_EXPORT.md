# CineMatch 2.0 — Offline Model Export & Regeneration Guide

## Overview
`scripts/export_inference_artifacts.py` exports compact, versioned inference artifacts from the authoritative Python ML pipeline (`src/`) into `ml-artifacts/` for consumption by the Next.js server-side TypeScript engine (`lib/ml/`).

All exported artifacts live outside `public/` so raw model weights and historical user ratings are never exposed to browser clients.

---

## Exported Artifacts (`ml-artifacts/`)

| File | Format | Contents |
| :--- | :--- | :--- |
| `manifest.json` | JSON | Schema version (`1.0.0`), dataset counts, model dimensions, byte sizes, and SHA-256 checksums |
| `catalog.json` | Minified JSON | All 9,742 movies aligned 1:1 with TF-IDF indices (`movieId`, `title`, `cleanTitle`, `searchTitle`, `year`, `genres`, `genresStr`, `tagsText`, `voteCount`, `voteAverage`, `weightedRating`, `imdbId`, `tmdbId`) plus sorted `genres` list |
| `tfidf.json` | Minified JSON | `(9742 x 10000)` sparse L2-normalized TF-IDF vectors stored as `[sortedIndices[], float64Values[]]` per movie |
| `svd.json` | Minified JSON | `globalMean`, `nUsers` (610), `nItems` (9724), `nFactors` (50), raw `userIds`/`itemIds` mappings, `bu`/`bi` biases, and binary layout metadata |
| `svd_factors.bin` | Binary (`<f8`) | Exact IEEE-754 little-endian `float64` buffer containing `pu` (`610 x 50`) followed by `qi` (`9724 x 50`) |
| `user_history.json` | Minified JSON | Single deduplicated map `{ userId: [[movieId, rating], ...] }` serving both historical ratings lookup and seen-movie exclusions |

`models/evaluation_results.json` is referenced directly (not duplicated into `ml-artifacts/`) and verified in `manifest.json`.

---

## Regenerating Artifacts After Dataset or Model Changes

Run the following commands from the repository root using the project Python virtual environment (`.venv`):

```powershell
# 1. Preprocess raw MovieLens CSVs (movies.csv, ratings.csv, tags.csv, links.csv)
.\.venv\Scripts\python.exe scripts\prepare_data.py

# 2. (Optional) Train and persist .joblib checkpoints in models/
.\.venv\Scripts\python.exe scripts\train_models.py

# 3. Recompute 80/20 evaluation benchmarks in models/evaluation_results.json
.\.venv\Scripts\python.exe scripts\evaluate_models.py

# 4. Export TypeScript inference artifacts and manifest checksums
.\.venv\Scripts\python.exe scripts\export_inference_artifacts.py
```

To force retraining fresh models even if `models/*.joblib` exist on disk:

```powershell
.\.venv\Scripts\python.exe scripts\export_inference_artifacts.py --retrain
```

---

## Verification Checklist After Regeneration

```powershell
# Validate artifact manifest, SHA-256 checksums, and existing Python ML tests
.\.venv\Scripts\python.exe -m pytest

# Validate TypeScript strict types, lint, and production build tracing
npm run typecheck
npm run lint
npm run build
```
