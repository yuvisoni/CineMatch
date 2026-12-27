<div align="center">
  <img src="public/cinematch-mark.svg" alt="CineMatch Logo" width="72" height="72" />
  <h1>CineMatch 2.0</h1>
  <p>
    <strong>Production Movie Recommendation &amp; Discovery Platform</strong><br />
    Hybrid Machine Learning (TF-IDF + SVD) · Live TMDB Metadata · Supabase Cloud Sync · Next.js App Router
  </p>

  <p>
    <a href="https://cine-match-brown.vercel.app/"><strong>Live Website</strong></a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#machine-learning-deep-dive">ML Architecture</a> ·
    <a href="docs/API_REFERENCE.md">API Reference</a> ·
    <a href="docs/SUPABASE_SETUP.md">Supabase Setup</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16.5-000000?style=flat-square&logo=next.js" alt="Next.js 16.5" />
    <img src="https://img.shields.io/badge/React-19.3-20232A?style=flat-square&logo=react" alt="React 19.3" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.9" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-0F172A?style=flat-square&logo=tailwindcss" alt="Tailwind CSS 4.3" />
    <img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.11+" />
    <img src="https://img.shields.io/badge/Supabase-Auth_%26_PostgreSQL-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Vercel-Deployed-000000?style=flat-square&logo=vercel" alt="Vercel" />
  </p>
</div>

---

## Project Overview

### Problem Statement
Movie discovery interfaces commonly fall into two traps: static UI mockups backed by hardcoded arrays or genre filters, or academic machine-learning notebooks constrained to aging historical datasets without modern releases, user accounts, or responsive media workflows.

### Solution
**CineMatch 2.0** pairs an offline Python ML training and evaluation pipeline with a zero-Python Next.js App Router runtime:
- **Offline ML Pipeline (`src/`, `scripts/`)**: Trains and evaluates sparse **TF-IDF** content models and **Surprise SVD** latent factor models on MovieLens (`9,742` films, `100,836` ratings), exporting compact SHA-256-verified JSON/binary inference artifacts (`9.97 MB`).
- **Server-Side TypeScript Engine (`lib/ml/`)**: Reproduces Python inference in pure TypeScript with verified numerical parity, keeping cold-start latency around `~148 ms` and warm inference under `10 ms` inside Vercel Node.js Serverless Functions.
- **Hybrid Global Catalogue (`lib/tmdb/`)**: Bridges the historical MovieLens archive cleanly with live **TMDB API v3** discovery, global/regional search (including post-2018 Hollywood, Bollywood, Indian regional, and international cinema), high-resolution imagery, cast credits, and prioritized trailers.
- **Full-Stack Personalization (`lib/supabase/`, `lib/state/`)**: Supports zero-friction guest browsing immediately on arrival, Google OAuth & email authentication via Supabase SSR cookies, explicit one-time guest data migration, and RLS-protected cross-device sync for watchlists, favourites, and half-star ratings.

### Key Differentiators
- **No Fake Scores or Simplified Stubs**: Every recommendation comes from mathematical sparse dot products, regularized SVD matrix factorization, Bayesian weighted statistics, or content similarity over real metadata.
- **Exact Python / TypeScript Parity**: Validated across `60` item-similarity queries (`100.00%` score agreement, `maxErr = 0.000e+0`) and `25` historical user CF profiles (`100.00%` top-10 overlap).
- **Collision-Safe Hybrid Identity**: Maps live TMDB movies onto `canonicalId = 100,000,000 + tmdbId`, preventing collisions with MovieLens IDs while supporting watchlist saves, ratings, and detail pages for new releases.
- **Production Performance Engineering**: Streams below-fold sections via Next.js `<Suspense>`, caches public discovery payloads safely via `unstable_cache`, serves AVIF/WebP imagery through `/_next/image`, and defers heavy modal bundles until interaction.

---

## Screenshots

| Homepage Hero & Tailored Picks | Classic + Modern Hybrid Discover |
| :---: | :---: |
| ![Homepage](docs/screenshots/homepage.png) | ![Discover](docs/screenshots/discover.png) |
| **Movie Details & Cast** | **For You Recommendation Studio** |
| ![Movie Details](docs/screenshots/movie-details.png) | ![For You](docs/screenshots/for-you.png) |
| **My Library Collection Manager** | **Mobile Responsive Homepage (`390px`)** |
| ![My Library](docs/screenshots/my-library.png) | ![Mobile Homepage](docs/screenshots/mobile-home.png) |

---

## Key Features

- **Hybrid ML Recommendation Engine**: Dynamically selects candidate pools via content similarity and blends content and collaborative signals with configurable weighting.
- **Collaborative Filtering using SVD**: 50-factor regularized SVD inference over `610` historical users and `9,724` rated titles (`float64` binary buffers), automatically excluding previously watched titles.
- **Content-Based Filtering using TF-IDF**: `10,000`-feature unigram/bigram sparse cosine matching constructed from weighted genres, community tags, and normalized titles.
- **Live TMDB Integration**: Server-authenticated enrichment for posters, backdrops, cast portraits, crew roles, financials, and prioritized YouTube trailers with retry backoff, request deduplication, and offline fallback.
- **Google OAuth & Email Authentication**: Supabase SSR cookie sessions with protected route verification (`/profile`), PKCE auth callbacks (`/auth/callback`, `/auth/recovery`), password recovery, and open-redirect sanitization.
- **Supabase Cloud Synchronization**: PostgreSQL tables (`profiles`, `watchlist`, `favorites`, `ratings`) secured with per-user Row Level Security (RLS), optimistic UI updates, rollback on failure, and window-focus/cross-tab refresh.
- **Guest Preference Migration**: Preserves complete guest workflows in `localStorage` and offers a one-time merge dialog (`Merge with my account` / `Keep account data only` / `Decide later`) after sign-in.
- **Personalized Taste Analytics**: Computes real user KPIs on `/profile` and `/for-you` — favourite genres, `0.5★–5.0★` rating histogram, release-era tendencies, and recently rated titles — without fabricated stats.
- **Responsive Cinematic Interface**: Dark theme (`#08090D`, `#101117`, `#8B5CF6`, `#22D3EE`), keyboard-accessible star ratings, Quick View drawer, trailer modal, smart multi-filter Discover, and verified `0px` horizontal overflow from `375px` mobile to `1920px` desktop.

---

## Technology Stack

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend** | Next.js `16.5.3` (App Router), React `19.3`, TypeScript `5.9` (strict mode), Tailwind CSS `4.3`, Lucide React, Geist Sans |
| **Backend & API** | Next.js Node.js Route Handlers (`22` API routes + `2` Auth callback routes), Next.js `proxy.ts` session middleware, `unstable_cache` |
| **Machine Learning** | Server-side TypeScript inference engine (`lib/ml/`), Offline Python (`scikit-learn`, `scikit-surprise`, `numpy`, `pandas`, `scipy`, `joblib`) |
| **External Media Data** | TMDB API v3 (`Bearer` token server-side), `image.tmdb.org` via Next.js AVIF/WebP image optimizer |
| **Authentication & Database** | Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js` with Google OAuth & Email), Supabase PostgreSQL with Row Level Security |
| **Testing & Tooling** | Node test runner (`14` suites), Python `pytest` (`31` tests), Playwright Core, Lighthouse, ESLint `9` |
| **Hosting & Deployment** | Vercel (Node.js Serverless Functions with `.nft.json` output tracing targeting `ml-artifacts/`), GitHub |

---

## Architecture

```mermaid
flowchart LR
    subgraph Offline["Offline Python ML Pipeline (src/ & scripts/)"]
        CSV["MovieLens CSVs (9,742 Movies)"] --> PREP["prepare_data.py"]
        PREP --> TRAIN["train_models.py (TF-IDF + SVD)"]
        TRAIN --> EVAL["evaluate_models.py (80/20 Split)"]
        EVAL --> EXPORT["export_inference_artifacts.py"]
        EXPORT --> ART["ml-artifacts/ & evaluation_results.json"]
    end

    subgraph Runtime["Vercel Production Runtime (Next.js 16 Node.js)"]
        UI["App Router UI & Client Store (React 19)"] --> API["Next.js Route Handlers (/api/*)"]
        API --> MLE["TypeScript ML Engine (lib/ml/)"]
        MLE --> ART
        API --> TMDB_C["Server TMDB Client (lib/tmdb/)"]
        UI --> AUTH_C["Supabase SSR Auth (@supabase/ssr)"]
    end

    TMDB_C <-->|"Bearer Token + Cache"| TMDB["TMDB API v3 & CDN"]
    AUTH_C <-->|"PKCE OAuth & RLS Cookies"| SUPA_AUTH["Supabase Auth"]
    UI & API <-->|"User Watchlist, Favourites & Ratings"| PG["Supabase PostgreSQL (RLS)"]
```

---

## Machine Learning Deep Dive

### 1. Dataset & Preprocessing
Trained offline on the **MovieLens Latest Small** dataset (`9,742` movies, `9,724` rated titles, `610` users, `100,836` ratings, `3,683` tag rows, `19` genres). Preprocessing (`src/preprocessing.py`) extracts clean titles, ASCII-folded search tokens, release years, pipe-delimited genres, and aggregated lowercase community tags, combining them into a weighted text soup (genres repeated `2x` + community tags + normalized title).

### 2. TF-IDF Content-Based Filtering (`lib/ml/content-based.ts`)
- Fits a sublinear TF-IDF vectorizer (`max_features = 10,000`, `ngram_range = (1, 2)`, English stop-words removed).
- Stores L2-normalized sparse vectors cleanly as sorted `[indices[], float64Values[]]` pairs in `ml-artifacts/tfidf.json`, avoiding an $O(N^2)$ dense matrix (~`750 MB` RAM saved) and computing exact cosine similarity in milliseconds via sparse dot products.
- For user profiles, item vectors are weighted by $\max(0.5, r_i)$, accumulated into a `Float64Array`, and L2-normalized prior to catalog scoring.

### 3. SVD Collaborative Filtering (`lib/ml/collaborative.ts`)
- Trains a `scikit-surprise` SVD model (`n_factors = 50`, `n_epochs = 25`) minimizing regularized squared error across user-item ratings (`98.3%` matrix sparsity).
- Exports `globalMean` ($\mu$), user biases ($b_u$), item biases ($b_i$), and exact little-endian `float64` latent matrices $P \in \mathbb{R}^{610 \times 50}$ and $Q \in \mathbb{R}^{9724 \times 50}$ to `svd.json` and `svd_factors.bin`.
- Predicts $\hat{r}_{u, i} = \text{clip}(\mu + b_u + b_i + p_u^T q_i,\; 0.5,\; 5.0)$ and filters out seen titles using `user_history.json`.

### 4. Hybrid Methodology, Rankings & Cold-Start Strategies (`lib/ml/hybrid.ts`)
- Selects top-`60` content candidates to form the personalized candidate pool and normalizes predicted collaborative scores via $S_{\text{cf}} = (\hat{r}_{u, i} - 0.5) / 4.5$.
- **Historical MovieLens Users**: Computes $S_{\text{hybrid}} = \alpha \cdot S_{\text{content}} + (1 - \alpha) \cdot S_{\text{cf}}$ with user-adjustable weight $\alpha \in [0, 1]$.
- **New / Authenticated CineMatch Visitors**: Never treats a visitor or Supabase UUID as a MovieLens user ID; falls back accurately to $0.85 \cdot S_{\text{content}} + 0.15 \cdot S_{\text{prior}}$ using normalized MovieLens community prior ratings.
- **Bayesian Rankings**: Computes $W = \frac{v}{v + m} R + \frac{m}{v + m} C$ (with minimum vote threshold $m = \max(5.0,\; Q_{0.85})$ and catalog mean $C$) so niche single-vote titles cannot skew top-rated charts.

### 5. Modern Movie Content Fallback (`lib/ml/modern-content.ts`)
Titles released after the 2018 MovieLens cutoff (`canonicalId >= 100,000,000`) do not exist in the trained SVD matrix. CineMatch handles them strictly through a separated pure content-based engine combining:
- Genre Jaccard/overlap similarity, TMDB keyword tokens (`2.0x`), MovieLens tags (`1.5x`), title tokens (`1.2x`), director tokens (`1.6x`), top-6 cast tokens (`1.1x`), overview tokens (`1.0x`), and release-year proximity without ever fabricating SVD collaborative scores.

### 6. Evaluation Benchmarks & Python/TypeScript Parity
Evaluated offline on an **80/20 train/test split** (`80,668` train / `20,168` test ratings, relevance threshold $\ge 4.0$, recorded in [models/evaluation_results.json](models/evaluation_results.json)):

| Metric / Model | Score | Comparison / Baseline |
| :--- | :---: | :--- |
| **SVD Collaborative RMSE** | **`0.8797`** | Global Mean Baseline: `1.0488` (**`+16.12%` error reduction**) |
| **SVD Collaborative MAE** | **`0.6728`** | Global Mean Baseline: `0.8316` (**`+19.10%` error reduction**) |
| **SVD Precision@10 / Recall@10 / NDCG@10** | **`0.4370` / `0.3632` / `0.5426`** | Popularity Baseline: `0.1460` / `0.1012` / `0.1782` |
| **Content-Based Precision@10 / Recall@10 / NDCG@10** | `0.0090` / `0.0082` / `0.0111` | — |
| **Hybrid Precision@10 / Recall@10 / NDCG@10** | `0.0090` / `0.0083` / `0.0160` | — |
| **Python vs. TypeScript Similarity Parity** | **`100.00%` agreement (`60` queries)** | `maxErr = 0.000e+0`, `259/259` non-tied order matches |
| **Python vs. TypeScript SVD Parity** | **`100.00%` top-10 overlap (`25` users)** | `maxRatingErr = 0.000e+0`, `25/25` exact rank order |

---

## Performance & Testing

### Automated Verification Suites
All automated tests passed (`0` failures, `0` skipped) prior to final deployment preparation:
- **TypeScript & Static Checks**: `npm run typecheck`, `npm run lint`, and `npm run build` pass cleanly.
- **Python Test Suite (`pytest`)**: **`31 / 31` passed** (`test_app_navigation.py`, `test_preprocessing.py`, `test_content_based.py`, `test_recommendations.py`, `test_export_artifacts.py`, `test_qa_integrity.py`).
- **TypeScript & Integration Suites**: **`14` suites / `75` tests passed** across unit tests (`ml-engine`, `tmdb-unit`, `enrichment-store`), offline/live hybrid parity (`parity`, `modern-catalog`), Next.js SSR & API integration (`api-integration`, `tmdb-api`, `homepage-ssr`, `movie-details`, `discover-for-you`), Auth/Cloud Sync (`auth`, `cloud-sync`, `library-settings` using mocked Supabase clients and unauthenticated server checks), and live TMDB API validation (`tmdb-live`).

### Measured Local Production Lighthouse Medians
The figures below are **3-run medians** measured locally against `next start` on `http://127.0.0.1` using Lighthouse headless Chrome (`Mobile: 390×844`, `Desktop: 1440×900` under identical simulated network throttling). Live production performance on HTTPS Vercel Edge (`https://cine-match-brown.vercel.app/`) benefits additionally from HTTPS (`Best Practices`), Edge Brotli compression, and CDN-cached `/_next/image` edge delivery.

| Page & Form Factor | Performance | Accessibility | SEO | Best Practices* | LCP | TBT | CLS |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Homepage (`/`) — Mobile** | **95** | **100** | **100** | 81 | `2502 ms` | `19 ms` | `0.0341` |
| **Homepage (`/`) — Desktop** | **71** | **100** | **100** | 81 | `3098 ms` | `26 ms` | `0.0099` |
| **Discover (`/discover`) — Mobile** | **98** | **100** | **100** | 81 | `1963 ms` | `42 ms` | `0` |
| **Discover (`/discover`) — Desktop** | **80** | **100** | **100** | 81 | `1990 ms` | `55 ms` | `0` |

*\*Local Best Practices score reflects `is-on-https` failing on `http://127.0.0.1` during localhost audits.*

- **Measured Local Warm SSR Latency**: `/` (`16.3 ms`), `/discover` (`14.5 ms`), `/for-you` (`12.6 ms`), `/api/search?q=Oppenheimer` (`11.0 ms`).
- **Playwright Multi-Viewport Audit**: Verified `0px` horizontal overflow across `375px`, `430px`, `768px`, `1024px`, `1440px`, and `1920px` viewports and `0` console/page errors.

---

## Local Installation

### 1. Clone the Repository
```bash
git clone https://github.com/yuvisoni/CineMatch.git
cd CineMatch
```

### 2. Install Next.js Dependencies
Requires **Node.js `>= 20.9.0`**:
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and populate your keys:
```bash
cp .env.example .env.local
```
```ini
# Required for live TMDB posters, trailers, cast & modern movies (app falls back gracefully if empty)
TMDB_READ_ACCESS_TOKEN=your_tmdb_read_access_token

# Required for Supabase Auth & cloud sync (Guest Mode remains available if omitted)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key

# Optional canonical site origin
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### 4. Set Up Supabase (Optional for Guest Mode, Required for Auth & Sync)
Follow [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) to ensure `public.profiles`, `public.watchlist`, `public.favorites`, and `public.ratings` exist with RLS enabled and `/auth/callback` + `/auth/recovery` configured.

### 5. Run the Application
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). To test a production build locally:
```bash
npm run build
npm run start
```

### 6. Optional: Python ML Training & Artifact Regeneration
The pre-exported artifacts in `ml-artifacts/` are already included, so Python is not needed to run Next.js. To retrain models or regenerate artifacts:

**Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python scripts/export_inference_artifacts.py --retrain
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python scripts/export_inference_artifacts.py --retrain
```

### 7. Running Tests
```bash
# TypeScript & ESLint checks
npm run typecheck
npm run lint

# Compile & run TypeScript test suites (after npm run build)
npx tsc -p tsconfig.test.json
node --test .test-dist/tests/ts/*.test.js

# Python ML test suite
pytest
```

---

## Repository Structure

```text
CineMatch/
├── app/                      # Next.js App Router pages, SEO (robots/sitemap), and 24 Route Handlers
├── components/               # Reusable UI components (hero, cards, discover, for-you, library, auth, modals)
├── lib/
│   ├── ml/                   # Server-only TypeScript ML engine (TF-IDF, SVD, hybrid, modern fallback)
│   ├── tmdb/                 # Server-only TMDB client, caching, canonical ID mapping, and hybrid search
│   ├── supabase/             # SSR & browser Supabase clients + cloud preference/migration services
│   ├── auth/                 # Redirect sanitization, validation, and profile provisioning helpers
│   ├── discover/             # Shareable URL filter parser/serializer
│   ├── library/              # Combined library collection deduplication, filtering, and sorting
│   └── state/                # Unified watchlist, favourites, and ratings preference store
├── ml-artifacts/             # Exported inference artifacts (catalog, tfidf, svd, svd_factors.bin, manifest)
├── models/                   # Benchmark metrics (evaluation_results.json)
├── data/                     # MovieLens Latest Small CSV files and dataset attribution
├── src/                      # Authoritative Python ML reference implementation
├── scripts/                  # Offline Python preprocessing, training, evaluation, and artifact export scripts
├── tests/                    # Python pytest suites and TypeScript unit, parity, SSR, and API tests
├── docs/                     # Architecture guides, API reference, Supabase setup, and README screenshots
├── public/                   # Brand logo and approved TMDB attribution mark
├── proxy.ts                  # Session refresh, private no-store caching, and /preview production guard
├── next.config.ts            # Image formats/patterns and Vercel output file tracing
└── app.py                    # Legacy Streamlit application preserved for reference
```

---

## API Documentation

All API handlers run in the Node.js runtime (`export const runtime = "nodejs"`). See [docs/API_REFERENCE.md](docs/API_REFERENCE.md) for complete schemas, error codes, limits, and caching headers.

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/health` | `GET` | Lazy ML engine initialization status, dimensions, and cold-init timing |
| `/api/genres` | `GET` | Sorted catalog genre list |
| `/api/movies` & `/api/movies/[id]` | `GET` | Paginated catalog browsing and individual movie lookup |
| `/api/movies/[id]/similar` | `GET` | On-demand cosine similarity & modern content recommendations |
| `/api/movies/[id]/details`, `/cast`, `/trailers`, `/media` | `GET` | On-demand TMDB details, cast/crew, prioritized trailers, and backdrops |
| `/api/movies/enrich` & `/api/movies/lookup` | `POST` | Deduplicated batch enrichment (`≤ 50` IDs) and catalog lookup |
| `/api/search` | `GET`/`POST` | Hybrid MovieLens + TMDB search, filtering, sorting, and Surprise Me |
| `/api/recommendations` & `/historical` | `POST`/`GET` | Hybrid, content, SVD collaborative, modern content fallback & historical profiles |
| `/api/preferences/*` | `GET`/`POST`/`DELETE` | Authenticated watchlist, favourites, half-star ratings, and guest migration |
| `/api/insights` | `GET` | Offline 80/20 evaluation benchmarks and catalog analytics |

---

## Deployment (Vercel)

- **Framework Preset**: Next.js (Root Directory: `./`)
- **Node.js Version**: `>= 20.9.0` (verified on `v24.22.3`; `ml-artifacts/` is traced cleanly into serverless functions at `~14.43 MB` unique server files)
- **Required Environment Variables in Vercel Project Settings**:
  - `TMDB_READ_ACCESS_TOKEN` (Server-only)
  - `NEXT_PUBLIC_SUPABASE_URL` (Public)
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Public)
  - `NEXT_PUBLIC_SITE_URL` *(Optional — set if using a custom production domain)*
- **Supabase Redirect URLs**: Add `https://<your-vercel-domain>/auth/callback` and `https://<your-vercel-domain>/auth/recovery` under **Supabase → Authentication → URL Configuration**. See [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) for table and RLS details.

---

## Acknowledgements & Attributions

- **MovieLens / GroupLens Research**: Powered by the **MovieLens Latest Small** dataset (`ml-latest-small`) provided by GroupLens Research at the University of Minnesota ([https://grouplens.org/datasets/movielens/](https://grouplens.org/datasets/movielens/)).
  > F. Maxwell Harper and Joseph A. Konstan. 2015. *The MovieLens Datasets: History and Context.* ACM Transactions on Interactive Intelligent Systems (TiiS) 5, 4: 19:1–19:19. [https://doi.org/10.1145/2827872](https://doi.org/10.1145/2827872)
- **TMDB (The Movie Database)**:
  > *"This product uses the TMDB API but is not endorsed or certified by TMDB."*
- **Supabase & Vercel**: Hosted PostgreSQL authentication/storage and production Next.js deployment infrastructure.

---

## Author

**Yuvraj Soni**
- GitHub: [https://github.com/yuvisoni](https://github.com/yuvisoni)
- Repository: [https://github.com/yuvisoni/CineMatch](https://github.com/yuvisoni/CineMatch)
- Live Application: [https://cine-match-brown.vercel.app/](https://cine-match-brown.vercel.app/)

---

## License

No standalone repository `LICENSE` file is currently included in the project root; all application source code rights remain with the author unless an explicit open-source license file is added. Usage of the bundled MovieLens Latest Small dataset remains subject to the University of Minnesota / GroupLens research license documented in [data/README.txt](data/README.txt).
