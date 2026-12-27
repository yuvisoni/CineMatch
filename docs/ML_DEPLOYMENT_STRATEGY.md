# CineMatch 2.0 — ML Deployment Strategy

## 1. Objective
Deploy the CineMatch recommendation engines (TF-IDF Content-Based Filtering, Surprise SVD Matrix Factorization, Weighted Hybrid Fusion, and Bayesian Weighted Rankings) on **Vercel** with:
- Zero runtime model training or Python execution in production
- Sub-10ms warm inference latency
- Exact mathematical parity with the `src/` Python reference implementations
- Compact serverless bundle traces well under Vercel's deployment limits

---

## 2. Architecture Options Evaluated

### Option A: Python Serverless Functions (`api/*.py`) on Vercel
- **Vercel Limits Correction**:
  - Vercel's standard uncompressed bundle size limit for **Python serverless functions is 500 MB** (historically 250 MB; Node.js serverless functions remain **250 MB** uncompressed). Python on Vercel Fluid compute can also opt into **Large Functions (up to 5 GB)** via `VERCEL_SUPPORT_LARGE_FUNCTIONS=1`.
- **Why Rejected for CineMatch 2.0**:
  - Even when fitting within 500 MB or opting into Large Functions, `numpy`, `scipy`, `pandas`, `scikit-learn`, and `scikit-surprise` exceed **340 MB uncompressed**, require Cython compilation for `scikit-surprise` on Vercel's Linux build image, and incur heavy cold-start deserialization overhead when loading `.joblib` pickles and `DataFrame` objects.
  - Running pure TypeScript inference inside the Next.js Node.js runtime keeps the deployment footprint minimal, eliminates cross-runtime IPC, and serves predictions in milliseconds.

### Option B: Offline Python Training + Compact Artifacts + TypeScript Inference (**Implemented**)
- **Offline Training & Evaluation**:
  - `src/` and `scripts/` (`prepare_data.py`, `train_models.py`, `evaluate_models.py`, `export_inference_artifacts.py`) remain the authoritative data preprocessing, model training, and benchmarking pipeline.
  - `scripts/export_inference_artifacts.py` exports compact, versioned artifacts into `ml-artifacts/` (outside `public/`).
- **Production Serving (Next.js App Router Node.js Route Handlers)**:
  - Server-only TypeScript modules in `lib/ml/` lazily load `ml-artifacts/*` and `models/evaluation_results.json` once per server instance (`globalThis` singleton cache) and perform exact inference in Node.js without runtime training, filesystem writes, or Python subprocesses.
  - `next.config.ts` explicitly pins `outputFileTracingIncludes` for `/api/**` to `./ml-artifacts/**/*` and `./models/evaluation_results.json`, while excluding `.venv`, `data`, `src`, `scripts`, `tests`, and `app.py`.

---

## 3. Mathematical Preservation Matrix

| Capability | Python Reference (`src/`) | TypeScript Inference (`lib/ml/`) |
| :--- | :--- | :--- |
| **TF-IDF Content Filtering** | `ContentBasedRecommender` (`TfidfVectorizer`, `linear_kernel`) | Sorted CSR sparse L2-normalized vectors in `tfidf.json`; exact sparse dot product in `lib/ml/content-based.ts` |
| **Profile-Based Content Match** | `recommend_from_profile` (`max(0.5, r) * vec_i`, L2-normalized) | Exact `Float64Array` weighted accumulation, L2 normalization, and sparse dot product across 9,742 movies |
| **SVD Collaborative Filtering** | `CollaborativeFilteringRecommender` (`surprise.SVD`, `n_factors=50`) | Exact IEEE-754 `float64` `pu`/`qi` in `svd_factors.bin` + `globalMean`, `bu`, `bi` in `svd.json`; $\text{clip}(\mu + b_u + b_i + p_u \cdot q_i, 0.5, 5.0)$ |
| **Hybrid Recommendation Scoring** | `HybridRecommender.recommend` (top-60 content pool, weighted blend) | Identical candidate selection, CF normalization `(r - 0.5) / 4.5`, known-user blend, and `0.85 * S_cb + 0.15 * S_cf` cold-start fallback |
| **Adjustable Weights** | `content_weight` $\in [0, 1]$ | Validated and clamped to `[0, 1]` in `POST /api/recommendations` and `recommendHybrid` |
| **Historical Users & Exclusions** | `user_seen_movies` + `get_user_ratings` (610 users) | Deduplicated `user_history.json` (`[movieId, rating][]` per user) drives both history lookup and strict seen-movie exclusion |
| **Bayesian Weighted Rankings** | `compute_movie_statistics` ($m = \max(5.0, Q_{0.85})$) | Precomputed `voteCount`, `voteAverage`, `weightedRating` in `catalog.json` |
| **Evaluation Metrics** | `scripts/evaluate_models.py` | Served directly from `models/evaluation_results.json` via `GET /api/insights` |

---

## 4. Measured Production Artifact Footprint & Benchmarks

### Artifact Sizes (Exported from MovieLens Latest Small)
- `ml-artifacts/catalog.json`: `3,004,870` bytes
- `ml-artifacts/tfidf.json`: `1,928,019` bytes
- `ml-artifacts/svd.json`: `266,517` bytes
- `ml-artifacts/svd_factors.bin`: `4,133,600` bytes
- `ml-artifacts/user_history.json`: `1,116,893` bytes
- `models/evaluation_results.json`: `1,089` bytes
- **Total**: `10,450,988` bytes (**9.97 MB** uncompressed)

### Measured Runtime Performance (Node.js v24.22.3)
- **Cold Initialization**: `147.76 ms`
- **Memory Footprint**: `104.91 MB` RSS (`+70.15 MB` delta), `41.81 MB` V8 heapUsed
- **Warm Similarity (`recommendSimilarMovies`)**: avg `5.574 ms` (p95 `8.571 ms`)
- **Warm Search (`searchMovies`)**: avg `3.478 ms` (p95 `5.766 ms`)
- **Warm Hybrid (Known User)**: avg `7.479 ms` (p95 `10.476 ms`)
- **Warm Hybrid (Cold Start)**: avg `5.771 ms` (p95 `7.925 ms`)
- **Warm Collaborative (`recommendCollaborative`)**: avg `7.752 ms` (p95 `10.291 ms`)
