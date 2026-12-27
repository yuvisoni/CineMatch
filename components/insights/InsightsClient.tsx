"use client";

import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  GitBranch,
  Layers,
  Sparkles,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { WatchlistDrawer } from "@/components/movies/WatchlistDrawer";
import { SearchOverlay } from "@/components/search/SearchOverlay";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import type { InsightsResponse } from "@/types";

interface InsightsClientProps {
  initialData: InsightsResponse;
  modelDimensions?: {
    tfidfFeatures?: number;
    svdFactors?: number;
  };
}

const RANKING_MODEL_LABELS: Record<string, string> = {
  popularity_baseline: "Popularity Baseline",
  content_based: "TF-IDF Content-Based",
  collaborative_filtering: "SVD Collaborative Filtering",
  hybrid: "Hybrid (Content Pool + SVD)",
};

export function InsightsClient({
  initialData,
  modelDimensions,
}: InsightsClientProps) {
  const router = useRouter();
  const { watchlist, ratings, toggleWatchlist, clearWatchlist } =
    useUserPreferences();

  const [data, setData] = useState<InsightsResponse>(initialData);
  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"watchlist" | "favorites">(
    "watchlist"
  );

  // Synchronize fresh payload via /api/insights on mount
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/insights", { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<InsightsResponse>) : null))
      .then((fresh) => {
        if (fresh) setData(fresh);
      })
      .catch(() => {
        // retain SSR payload cleanly
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const { evaluation, analytics } = data;

  // Aggregate release years into clean decades for responsive chart rendering
  const decadeBuckets = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of analytics.releaseYearDistribution) {
      const decade = Math.floor(item.year / 10) * 10;
      map.set(decade, (map.get(decade) ?? 0) + item.count);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([decade, count]) => ({ label: `${decade}s`, count }));
  }, [analytics.releaseYearDistribution]);

  const maxRatingBucket = Math.max(
    1,
    ...analytics.ratingDistribution.map((r) => r.count)
  );
  const maxGenreCount = Math.max(
    1,
    ...analytics.genreDistribution.map((g) => g.count)
  );
  const maxDecadeCount = Math.max(1, ...decadeBuckets.map((d) => d.count));

  const rankingEntries = Object.entries(evaluation.ranking_performance_at_10);
  const maxRmseMae = Math.max(
    evaluation.rating_prediction.global_mean_baseline.rmse,
    evaluation.rating_prediction.global_mean_baseline.mae,
    1
  );

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection={watchlistOpen ? "watchlist" : "insights"}
        watchlistCount={watchlist.length}
        hasPreferences={Object.keys(ratings).length >= 3}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenWatchlist={() => {
          setDrawerTab("watchlist");
          setWatchlistOpen(true);
        }}
        onOpenFavorites={() => {
          setDrawerTab("favorites");
          setWatchlistOpen(true);
        }}
      />

      <main className="mx-auto max-w-[1440px] space-y-12 px-4 pb-12 pt-24 sm:px-8 lg:px-12">
        {/* Header */}
        <section className="space-y-3 border-b border-white/8 pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            Architecture &amp; Benchmarks
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
            Model Insights &amp; Evaluation
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
            End-to-end machine learning transparency powered by offline Python
            training, exported sparse TF-IDF and SVD artifacts, and sub-millisecond
            server-side TypeScript inference on {evaluation.dataset.name}.
          </p>
        </section>

        {/* Dataset KPI Strip */}
        <section
          aria-label="Dataset summary"
          className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        >
          <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
              <Database className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              <span>Catalogue Size</span>
            </div>
            <p className="mt-2 text-3xl font-bold text-[#F8FAFC]">
              {analytics.totalMovies.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {evaluation.dataset.movies.toLocaleString("en-US")} rated in training set
            </p>
          </div>

          <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
              <Activity className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
              <span>Total Ratings</span>
            </div>
            <p className="mt-2 text-3xl font-bold text-[#F8FAFC]">
              {analytics.totalRatings.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {evaluation.dataset.train_ratings.toLocaleString("en-US")} train /{" "}
              {evaluation.dataset.test_ratings.toLocaleString("en-US")} test
            </p>
          </div>

          <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
              <Users className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
              <span>Historical Users</span>
            </div>
            <p className="mt-2 text-3xl font-bold text-[#F8FAFC]">
              {analytics.totalUsers.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {evaluation.methodology.evaluation_users} sampled for @10 eval
            </p>
          </div>

          <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
              <Layers className="h-4 w-4 text-[#C4B5FD]" aria-hidden="true" />
              <span>Catalogue Genres</span>
            </div>
            <p className="mt-2 text-3xl font-bold text-[#F8FAFC]">
              {analytics.genreDistribution.length}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {modelDimensions?.svdFactors ?? 100} SVD latent factors ·{" "}
              {(modelDimensions?.tfidfFeatures ?? 5000).toLocaleString("en-US")} TF-IDF
              features
            </p>
          </div>
        </section>

        {/* Recommendation Architecture */}
        <section aria-labelledby="arch-heading" className="space-y-5">
          <h2
            id="arch-heading"
            className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
          >
            Recommendation Architecture
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <article className="space-y-2 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Cpu className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                <h3>TF-IDF Content-Based Filtering</h3>
              </div>
              <p className="text-sm leading-relaxed text-[#A1A1AA]">
                Each film is represented as an L2-normalized sparse TF-IDF vector
                built from its cleaned title, genres, and MovieLens community tags.
                For a personal taste profile, CineMatch computes a rating-centered
                weighted profile vector and ranks unseen titles via sparse dot-product
                cosine similarity.
              </p>
            </article>

            <article className="space-y-2 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Users className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                <h3>SVD Collaborative Filtering</h3>
              </div>
              <p className="text-sm leading-relaxed text-[#A1A1AA]">
                Low-rank matrix factorization learns global mean bias, user bias,
                item bias, and {modelDimensions?.svdFactors ?? 100}-dimensional
                latent factors across 610 MovieLens users. Predictions are clamped to
                the [0.5, 5.0] scale and exclude already-seen movies.
              </p>
            </article>

            <article className="space-y-2 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <GitBranch className="h-4 w-4 text-[#C4B5FD]" aria-hidden="true" />
                <h3>Hybrid Blending Strategy</h3>
              </div>
              <p className="text-sm leading-relaxed text-[#A1A1AA]">
                For trained historical users, the engine selects the top 60 content
                candidates and blends normalized TF-IDF similarity with normalized
                SVD predicted ratings using{" "}
                <code className="rounded bg-white/8 px-1.5 py-0.5 text-xs text-[#E4E4E7]">
                  w * content + (1 - w) * svd_norm
                </code>
                .
              </p>
            </article>

            <article className="space-y-2 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Sparkles className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
                <h3>Anonymous Cold-Start Fallback</h3>
              </div>
              <p className="text-sm leading-relaxed text-[#A1A1AA]">
                First-time visitors do not possess pre-trained SVD latent factors.
                Rather than fabricating collaborative scores, CineMatch combines
                real-time TF-IDF profile similarity (0.85 weight) with normalized
                community ratings (0.15 weight) once at least 3 titles are rated.
              </p>
            </article>
          </div>
        </section>

        {/* Rating Prediction Accuracy (RMSE & MAE) */}
        <section
          aria-labelledby="eval-heading"
          className="space-y-6 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2
                id="eval-heading"
                className="text-xl font-semibold text-[#F8FAFC] sm:text-2xl"
              >
                Offline Evaluation Results
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA] sm:text-sm">
                Protocol: {evaluation.methodology.split} · Relevance threshold ≥{" "}
                {evaluation.methodology.relevance_threshold.toFixed(1)}★ · Top-K ={" "}
                {evaluation.methodology.top_k}
              </p>
            </div>

            <span className="rounded-full bg-[#22D3EE]/15 px-3.5 py-1.5 text-xs font-semibold text-[#22D3EE] ring-1 ring-[#22D3EE]/35">
              {evaluation.rating_prediction.rmse_improvement_pct}% RMSE
              Reduction vs Baseline
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* RMSE & MAE Bars */}
            <div className="space-y-4 rounded-xl bg-[#171820] p-5">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Rating Prediction Error (Lower is Better)
              </h3>

              <div className="space-y-4">
                {(
                  [
                    {
                      label: "Global Mean Baseline",
                      rmse: evaluation.rating_prediction.global_mean_baseline.rmse,
                      mae: evaluation.rating_prediction.global_mean_baseline.mae,
                      barClass: "bg-white/35",
                    },
                    {
                      label: "SVD Collaborative Filtering",
                      rmse: evaluation.rating_prediction.svd_collaborative.rmse,
                      mae: evaluation.rating_prediction.svd_collaborative.mae,
                      barClass: "bg-[#8B5CF6]",
                    },
                  ] as const
                ).map((row) => (
                  <div key={row.label} className="space-y-2">
                    <p className="text-xs font-semibold text-[#E4E4E7]">
                      {row.label}
                    </p>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-3 text-xs">
                        <span className="w-12 text-[#A1A1AA]">RMSE</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className={`h-full rounded-full ${row.barClass}`}
                            style={{
                              width: `${Math.round((row.rmse / maxRmseMae) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="w-14 text-right font-mono font-semibold text-[#F8FAFC]">
                          {row.rmse.toFixed(4)}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-xs">
                        <span className="w-12 text-[#A1A1AA]">MAE</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className={`h-full rounded-full ${row.barClass}`}
                            style={{
                              width: `${Math.round((row.mae / maxRmseMae) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="w-14 text-right font-mono font-semibold text-[#F8FAFC]">
                          {row.mae.toFixed(4)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Plain-English Metric Guide */}
            <div className="space-y-3 rounded-xl bg-[#171820] p-5 text-xs leading-relaxed text-[#A1A1AA]">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                What Each Metric Measures
              </h3>
              <p>
                <strong className="text-[#F8FAFC]">RMSE (Root Mean Squared Error):</strong>{" "}
                Typical rating prediction error in stars, penalizing larger misses
                more heavily.
              </p>
              <p>
                <strong className="text-[#F8FAFC]">MAE (Mean Absolute Error):</strong>{" "}
                Average absolute difference in stars between predicted and held-out
                test ratings.
              </p>
              <p>
                <strong className="text-[#F8FAFC]">Precision@10:</strong> Share of
                the top 10 recommended movies that a user actually rated 4.0★ or
                higher in the held-out test split.
              </p>
              <p>
                <strong className="text-[#F8FAFC]">Recall@10:</strong> Share of all
                relevant test-set favourites captured within the top 10 picks.
              </p>
              <p>
                <strong className="text-[#F8FAFC]">NDCG@10:</strong> Ranking quality
                score that gives higher weight when relevant films appear near the
                top of the 10-item list.
              </p>
            </div>
          </div>

          {/* Ranking Performance @ 10 */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Top-10 Ranking Performance (Higher is Better)
            </h3>

            <div className="overflow-x-auto rounded-xl bg-[#171820] ring-1 ring-white/8">
              <table className="w-full min-w-[540px] text-left text-xs sm:text-sm">
                <thead className="border-b border-white/10 text-xs uppercase text-[#A1A1AA]">
                  <tr>
                    <th className="px-4 py-3">Model</th>
                    <th className="px-4 py-3">Precision@10</th>
                    <th className="px-4 py-3">Recall@10</th>
                    <th className="px-4 py-3">NDCG@10</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {rankingEntries.map(([key, metrics]) => (
                    <tr key={key}>
                      <td className="px-4 py-3 font-medium text-[#F8FAFC]">
                        {RANKING_MODEL_LABELS[key] ?? key}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#E4E4E7]">
                        {metrics["precision@10"].toFixed(4)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#E4E4E7]">
                        {metrics["recall@10"].toFixed(4)}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#22D3EE]">
                        {metrics["ndcg@10"].toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Dataset Analytics Charts */}
        <section aria-labelledby="analytics-heading" className="space-y-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#8B5CF6]" aria-hidden="true" />
            <h2
              id="analytics-heading"
              className="text-xl font-semibold text-[#F8FAFC] sm:text-2xl"
            >
              MovieLens Catalogue Analytics
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Rating Distribution */}
            <div className="space-y-3 rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Rating Distribution (0.5★ – 5.0★)
              </h3>
              <div className="space-y-2">
                {analytics.ratingDistribution.map((bucket) => (
                  <div
                    key={bucket.rating}
                    className="flex items-center gap-2.5 text-xs"
                  >
                    <span className="w-9 font-mono text-[#FBBF24]">
                      {bucket.rating.toFixed(1)}★
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#FBBF24]"
                        style={{
                          width: `${Math.max(
                            3,
                            Math.round((bucket.count / maxRatingBucket) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="w-14 text-right text-[#A1A1AA]">
                      {bucket.count.toLocaleString("en-US")}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Genres */}
            <div className="space-y-3 rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Top Catalogue Genres
              </h3>
              <div className="space-y-2">
                {analytics.genreDistribution.slice(0, 10).map((item) => (
                  <div
                    key={item.genre}
                    className="flex items-center gap-2.5 text-xs"
                  >
                    <span className="w-24 truncate text-[#E4E4E7]">
                      {item.genre}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#8B5CF6]"
                        style={{
                          width: `${Math.max(
                            4,
                            Math.round((item.count / maxGenreCount) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="w-12 text-right text-[#A1A1AA]">
                      {item.count.toLocaleString("en-US")}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Release Decades */}
            <div className="space-y-3 rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Films by Release Decade
              </h3>
              <div className="space-y-2">
                {decadeBuckets.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center gap-2.5 text-xs"
                  >
                    <span className="w-14 font-mono text-[#E4E4E7]">
                      {item.label}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#22D3EE]"
                        style={{
                          width: `${Math.max(
                            3,
                            Math.round((item.count / maxDecadeCount) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="w-12 text-right text-[#A1A1AA]">
                      {item.count.toLocaleString("en-US")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />

      <SearchOverlay
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectMovie={(m) => router.push(`/movie/${m.movieId}`)}
      />

      <WatchlistDrawer
        isOpen={watchlistOpen}
        initialTab={drawerTab}
        onClose={() => setWatchlistOpen(false)}
        movies={watchlist}
        onRemove={toggleWatchlist}
        onClearAll={clearWatchlist}
      />
    </div>
  );
}
