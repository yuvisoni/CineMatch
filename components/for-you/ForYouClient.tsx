"use client";

import {
  BarChart3,
  CheckCircle2,
  History,
  Info,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { MoviePoster } from "@/components/media/MoviePoster";
import { MovieCard } from "@/components/movies/MovieCard";
import { StarRatingInput } from "@/components/ui/StarRatingInput";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  seedEnrichedMovies,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type {
  MovieRecord,
  RecommendationItem,
  TmdbCardEnrichment,
  TmdbTrailer,
} from "@/types";

const QuickViewModal = dynamic(
  () => import("@/components/movies/QuickViewModal").then((m) => m.QuickViewModal),
  { ssr: false }
);
const TrailerModal = dynamic(
  () => import("@/components/tmdb/TrailerModal").then((m) => m.TrailerModal),
  { ssr: false }
);
const SearchOverlay = dynamic(
  () => import("@/components/search/SearchOverlay").then((m) => m.SearchOverlay),
  { ssr: false }
);
const WatchlistDrawer = dynamic(
  () => import("@/components/movies/WatchlistDrawer").then((m) => m.WatchlistDrawer),
  { ssr: false }
);

interface ForYouClientProps {
  starterMovies: DisplayMovie[];
  genres: string[];
}

interface HistoricalUserSummary {
  userId: number;
  exists: boolean;
  ratedCount: number;
  averageRating: number;
  sampleTopRated: Array<MovieRecord & { userRating: number }>;
}

const CURATED_USERS = [1, 42, 100, 414, 599];

export function ForYouClient({ starterMovies, genres }: ForYouClientProps) {
  const router = useRouter();
  const {
    hydrated,
    cloudSyncing,
    watchlist,
    ratings,
    ratingTimestamps,
    isInWatchlist,
    toggleWatchlist,
    clearWatchlist,
    setRating,
    removeRating,
    resetPreferences,
  } = useUserPreferences();

  const [activeTab, setActiveTab] = useState<"personal" | "historical">(
    "personal"
  );

  // Personal recommendation controls
  const [personalMode, setPersonalMode] = useState<"hybrid" | "content">(
    "hybrid"
  );
  const [recCount, setRecCount] = useState<number>(18);
  const [genreFilter, setGenreFilter] = useState<string>("All");
  const [excludeWatchlisted, setExcludeWatchlisted] = useState(false);
  const [showOnboardingPicker, setShowOnboardingPicker] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);

  // Rate-by-search inside onboarding / editor
  const [rateSearchQuery, setRateSearchQuery] = useState("");
  const [rateSearchRaw, setRateSearchRaw] = useState<DisplayMovie[]>([]);
  const [rateSearchLoading, setRateSearchLoading] = useState(false);

  // Personal recommendations & profile lookup
  const [rawPersonalRecs, setRawPersonalRecs] = useState<DisplayMovie[]>([]);
  const [loadingPersonalRecs, setLoadingPersonalRecs] = useState(false);
  const [ratedMoviesMeta, setRatedMoviesMeta] = useState<MovieRecord[]>([]);

  // Historical User Explorer (Evaluation Sandbox)
  const [historicalUserId, setHistoricalUserId] = useState<number>(1);
  const [historicalMode, setHistoricalMode] = useState<
    "hybrid" | "collaborative" | "content"
  >("hybrid");
  const [historicalContentWeight, setHistoricalContentWeight] = useState(0.5);
  const [historicalTopN, setHistoricalTopN] = useState(18);
  const [historicalSummary, setHistoricalSummary] =
    useState<HistoricalUserSummary | null>(null);
  const [historicalSampleRaw, setHistoricalSampleRaw] = useState<
    DisplayMovie[]
  >([]);
  const [rawHistoricalRecs, setRawHistoricalRecs] = useState<DisplayMovie[]>(
    []
  );
  const [loadingHistorical, setLoadingHistorical] = useState(false);
  const [historicalError, setHistoricalError] = useState<string | null>(null);

  // Modals
  const [quickViewMovie, setQuickViewMovie] = useState<DisplayMovie | null>(
    null
  );
  const [activeTrailer, setActiveTrailer] = useState<{
    title: string;
    trailer: TmdbTrailer;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"watchlist" | "favorites">(
    "watchlist"
  );

  const { resolvedMovies: resolvedStarters, statusById: starterStatus } =
    useEnrichedMovies(starterMovies);
  const { resolvedMovies: resolvedSearchRate, statusById: searchRateStatus } =
    useEnrichedMovies(rateSearchRaw);
  const { resolvedMovies: resolvedPersonalRecs, statusById: personalStatus } =
    useEnrichedMovies(rawPersonalRecs);
  const { resolvedMovies: resolvedHistoricalRecs, statusById: historicalStatus } =
    useEnrichedMovies(rawHistoricalRecs);
  const { resolvedMovies: resolvedHistSamples } =
    useEnrichedMovies(historicalSampleRaw);

  useEffect(() => {
    seedEnrichedMovies(starterMovies);
  }, [starterMovies]);

  // Global Ctrl+K shortcut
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

  const ratedEntries = useMemo(
    () =>
      Object.entries(ratings)
        .map(([k, v]) => ({ movieId: Number(k), rating: v }))
        .filter((e) => Number.isInteger(e.movieId) && e.movieId > 0),
    [ratings]
  );
  const ratedCount = ratedEntries.length;
  const hasEnoughRatings = ratedCount >= 3;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        "cinematch.lastContext",
        JSON.stringify({ label: "Back to For You", href: "/for-you" })
      );
    } catch {
      // sessionStorage optional
    }
  }, []);

  // Lookup full MovieRecords for user's rated movies so Taste Profile uses real genres/years
  useEffect(() => {
    if (!hydrated || ratedEntries.length === 0) {
      queueMicrotask(() => setRatedMoviesMeta([]));
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    (async () => {
      try {
        const ids = ratedEntries.slice(0, 200).map((e) => e.movieId);
        const res = await fetch("/api/movies/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movieIds: ids }),
          signal,
        });
        if (!res.ok || signal.aborted) return;
        const data = (await res.json()) as { items: MovieRecord[] };
        setRatedMoviesMeta(data.items);
        if (data.items.length > 0) {
          void requestEnrichment(data.items.slice(0, 24).map((m) => m.movieId));
        }
      } catch {
        // ignore abort
      }
    })();

    return () => controller.abort();
  }, [hydrated, ratedEntries]);

  // Debounced search for rating movies inside onboarding/editor
  useEffect(() => {
    const trimmed = rateSearchQuery.trim();
    if (!trimmed) {
      queueMicrotask(() => {
        setRateSearchRaw([]);
        setRateSearchLoading(false);
      });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    const timer = window.setTimeout(async () => {
      setRateSearchLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=12&sort=relevance&source=hybrid`,
          { signal }
        );
        if (!res.ok || signal.aborted) return;
        const data = (await res.json()) as {
          items: MovieRecord[];
          cards?: TmdbCardEnrichment[];
        };
        const cardById = new Map<number, TmdbCardEnrichment>();
        for (const c of data.cards ?? []) {
          cardById.set(c.movieId, c);
        }
        const base = data.items.map((m) =>
          mergeMovieWithCard(m, cardById.get(m.movieId) ?? null)
        );
        const preSeeded = base.filter((m) => cardById.has(m.movieId));
        if (preSeeded.length > 0) {
          seedEnrichedMovies(preSeeded);
        }
        setRateSearchRaw(base);
        setRateSearchLoading(false);
        const missingIds = base
          .filter((m) => !cardById.has(m.movieId))
          .map((m) => m.movieId);
        if (missingIds.length > 0) {
          void requestEnrichment(missingIds);
        }
      } catch {
        if (!signal.aborted) setRateSearchLoading(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [rateSearchQuery]);

  // Fetch genuine ML personal recommendations (Cold-Start Hybrid or TF-IDF Content)
  useEffect(() => {
    if (!hydrated || !hasEnoughRatings) {
      queueMicrotask(() => {
        setRawPersonalRecs([]);
        setLoadingPersonalRecs(false);
      });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    queueMicrotask(() => {
      if (!signal.aborted) setLoadingPersonalRecs(true);
    });

    (async () => {
      try {
        // Request larger pool when genre filter active so ML ranking stays intact before filtering
        const requestedTopN = genreFilter === "All" ? recCount : 50;
        const excludeIds = excludeWatchlisted
          ? watchlist.map((w) => w.movieId)
          : undefined;

        const res = await fetch("/api/recommendations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: personalMode,
            ratings,
            topN: requestedTopN,
            excludeIds,
          }),
          signal,
        });
        if (!res.ok || signal.aborted) return;

        const data = (await res.json()) as { items: RecommendationItem[] };
        const filtered =
          genreFilter === "All"
            ? data.items
            : data.items.filter((m) => m.genres.includes(genreFilter));

        const base = filtered.slice(0, recCount).map((item) => ({
          ...mergeMovieWithCard(item, null),
          similarityScore: item.similarityScore,
          predictedRating: item.predictedRating,
          hybridScore: item.hybridScore,
          reason: item.reason,
        }));

        setRawPersonalRecs(base);
        setLoadingPersonalRecs(false);

        if (base.length > 0) {
          void requestEnrichment(base.map((m) => m.movieId));
        }
      } catch {
        if (!signal.aborted) setLoadingPersonalRecs(false);
      }
    })();

    return () => controller.abort();
  }, [
    excludeWatchlisted,
    genreFilter,
    hasEnoughRatings,
    hydrated,
    personalMode,
    ratings,
    recCount,
    refreshNonce,
    watchlist,
  ]);

  // Fetch Historical MovieLens User summary + SVD/Hybrid/Content recommendations
  useEffect(() => {
    if (activeTab !== "historical") return;

    const controller = new AbortController();
    const { signal } = controller;

    queueMicrotask(() => {
      if (!signal.aborted) {
        setLoadingHistorical(true);
        setHistoricalError(null);
      }
    });

    (async () => {
      try {
        const [histRes, recRes] = await Promise.all([
          fetch(`/api/recommendations/historical?userId=${historicalUserId}`, {
            signal,
          }),
          fetch("/api/recommendations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: historicalMode,
              userId: historicalUserId,
              contentWeight: historicalContentWeight,
              topN: historicalTopN,
            }),
            signal,
          }),
        ]);
        if (signal.aborted) return;

        if (!histRes.ok) {
          setHistoricalError(`Historical MovieLens user ${historicalUserId} was not found.`);
          setLoadingHistorical(false);
          return;
        }

        const histJson = (await histRes.json()) as {
          summary: HistoricalUserSummary;
        };
        setHistoricalSummary(histJson.summary);
        const sampleDisplay = histJson.summary.sampleTopRated.map((m) =>
          mergeMovieWithCard(m, null)
        );
        setHistoricalSampleRaw(sampleDisplay);

        if (recRes.ok) {
          const recJson = (await recRes.json()) as {
            items: RecommendationItem[];
          };
          const recDisplay = recJson.items.map((item) => ({
            ...mergeMovieWithCard(item, null),
            similarityScore: item.similarityScore,
            predictedRating: item.predictedRating,
            hybridScore: item.hybridScore,
            reason: item.reason,
          }));
          setRawHistoricalRecs(recDisplay);
          void requestEnrichment(
            [...sampleDisplay, ...recDisplay].map((m) => m.movieId)
          );
        }
      } catch {
        if (!signal.aborted) {
          setHistoricalError("Unable to load historical user data.");
        }
      } finally {
        if (!signal.aborted) setLoadingHistorical(false);
      }
    })();

    return () => controller.abort();
  }, [
    activeTab,
    historicalContentWeight,
    historicalMode,
    historicalTopN,
    historicalUserId,
  ]);

  // Compute genuine Personal Taste Profile statistics from rated movies
  const tasteProfile = useMemo(() => {
    if (ratedEntries.length === 0) return null;
    const sum = ratedEntries.reduce((acc, item) => acc + item.rating, 0);
    const avg = sum / ratedEntries.length;

    const metaMap = new Map(ratedMoviesMeta.map((m) => [m.movieId, m]));
    const genreCounts = new Map<string, { count: number; scoreSum: number }>();
    const decadeCounts = new Map<number, number>();

    for (const entry of ratedEntries) {
      const m = metaMap.get(entry.movieId);
      if (!m) continue;
      for (const g of m.genres) {
        const prev = genreCounts.get(g) ?? { count: 0, scoreSum: 0 };
        genreCounts.set(g, {
          count: prev.count + 1,
          scoreSum: prev.scoreSum + entry.rating,
        });
      }
      if (m.year !== null) {
        const decade = Math.floor(m.year / 10) * 10;
        decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1);
      }
    }

    const topGenres = Array.from(genreCounts.entries())
      .map(([genre, stats]) => ({
        genre,
        count: stats.count,
        avgRating: stats.scoreSum / stats.count,
      }))
      .sort((a, b) => b.count - a.count || b.avgRating - a.avgRating)
      .slice(0, 6);

    const topDecades = Array.from(decadeCounts.entries())
      .map(([decade, count]) => ({ decade, label: `${decade}s`, count }))
      .sort((a, b) => b.count - a.count || b.decade - a.decade)
      .slice(0, 5);

    const highestRated = ratedEntries
      .map((entry) => ({
        movie: metaMap.get(entry.movieId),
        rating: entry.rating,
        movieId: entry.movieId,
      }))
      .filter(
        (x): x is { movie: MovieRecord; rating: number; movieId: number } =>
          Boolean(x.movie)
      )
      .sort((a, b) => b.rating - a.rating || b.movie.voteCount - a.movie.voteCount)
      .slice(0, 6);

    const recentlyRated = ratedEntries
      .filter((e) => typeof ratingTimestamps[e.movieId] === "number")
      .sort(
        (a, b) =>
          (ratingTimestamps[b.movieId] ?? 0) -
          (ratingTimestamps[a.movieId] ?? 0)
      )
      .map((e) => ({
        movie: metaMap.get(e.movieId),
        rating: e.rating,
        timestamp: ratingTimestamps[e.movieId]!,
        movieId: e.movieId,
      }))
      .filter(
        (x): x is {
          movie: MovieRecord;
          rating: number;
          timestamp: number;
          movieId: number;
        } => Boolean(x.movie)
      )
      .slice(0, 5);

    return {
      ratedCount: ratedEntries.length,
      averageRating: avg,
      topGenres,
      topDecades,
      highestRated,
      recentlyRated,
    };
  }, [ratedEntries, ratedMoviesMeta, ratingTimestamps]);

  const handlePlayCardTrailer = useCallback(async (movie: DisplayMovie) => {
    try {
      const res = await fetch(`/api/movies/${movie.movieId}/trailers`);
      if (res.ok) {
        const data = (await res.json()) as {
          primaryTrailer: TmdbTrailer | null;
        };
        if (data.primaryTrailer) {
          setActiveTrailer({
            title: movie.cleanTitle,
            trailer: data.primaryTrailer,
          });
          return;
        }
      }
    } catch {
      // fall back to quick view
    }
    setQuickViewMovie(movie);
  }, []);

  const pickerMovies =
    rateSearchQuery.trim().length > 0 ? resolvedSearchRate : resolvedStarters;
  const pickerStatus =
    rateSearchQuery.trim().length > 0 ? searchRateStatus : starterStatus;

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection={watchlistOpen ? "watchlist" : "for-you"}
        watchlistCount={watchlist.length}
        hasPreferences={hasEnoughRatings}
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

      <main className="mx-auto max-w-[1440px] space-y-10 px-4 pb-12 pt-24 sm:px-8 lg:px-12">
        {/* Page Header & Mode Tabs */}
        <section className="flex flex-col gap-5 border-b border-white/8 pb-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              Tailored Cinema Discovery
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              For You
            </h1>
            <p className="max-w-2xl text-sm text-[#A1A1AA]">
              Rate movies you love and discover your next favourite film.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Recommendation mode view"
            className="inline-flex rounded-xl bg-[#101117] p-1 ring-1 ring-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "personal"}
              onClick={() => setActiveTab("personal")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === "personal"
                  ? "bg-[#7C3AED] text-white"
                  : "text-[#A1A1AA] hover:text-white"
              }`}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>For You</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "historical"}
              onClick={() => setActiveTab("historical")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === "historical"
                  ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                  : "text-[#A1A1AA] hover:text-white"
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Advanced ML Explorer</span>
            </button>
          </div>
        </section>

        {activeTab === "personal" ? (
          !hydrated || (cloudSyncing && ratedCount === 0) ? (
            <div
              aria-label="Loading personalized library"
              className="space-y-6 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
            >
              <div className="h-6 w-48 animate-pulse rounded bg-white/10" />
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
                  />
                ))}
              </div>
            </div>
          ) : (
          <div className="space-y-10">
            {/* Onboarding / Add & Search Movies to Rate */}
            {!hasEnoughRatings || showOnboardingPicker ? (
              <section
                aria-label="Rate movies to personalize your feed"
                className="space-y-6 rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10 sm:p-7"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {hasEnoughRatings
                          ? "Edit Personal Ratings"
                          : "Step 1: Rate at least 3 films"}
                      </span>
                    </div>
                    <h2 className="text-xl font-bold text-[#F8FAFC]">
                      {hasEnoughRatings
                        ? "Add or adjust your favourite films"
                        : "Rate 3 films to unlock recommendations tailored to you"}
                    </h2>
                    <div className="mt-2 w-full max-w-xs space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#171820] ring-1 ring-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.round((ratedCount / 3) * 100))}%`,
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-[#A1A1AA]">
                        {ratedCount >= 3
                          ? "Taste profile unlocked"
                          : `${3 - ratedCount} more ${3 - ratedCount === 1 ? "rating" : "ratings"} needed`}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="rounded-full bg-[#171820] px-3.5 py-1.5 text-xs font-semibold ring-1 ring-white/10">
                      <span className="text-[#C4B5FD]">
                        {Math.min(ratedCount, 3)}
                      </span>{" "}
                      / 3 minimum ({ratedCount} total rated)
                    </div>

                    {hasEnoughRatings ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowOnboardingPicker(false);
                          setRefreshNonce((n) => n + 1);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#6D28D9]"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>Generate Recommendations</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Search to rate any catalog movie */}
                <div className="flex items-center gap-3 rounded-xl bg-[#171820] px-4 py-2.5 ring-1 ring-white/10 focus-within:ring-2 focus-within:ring-[#8B5CF6]">
                  <Search className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
                  <input
                    type="text"
                    value={rateSearchQuery}
                    onChange={(e) => setRateSearchQuery(e.target.value)}
                    placeholder="Search any classic or modern movie to rate..."
                    aria-label="Search movies to rate"
                    className="w-full bg-transparent text-sm text-[#F8FAFC] placeholder-[#A1A1AA]/70 focus:outline-none"
                  />
                  {rateSearchQuery ? (
                    <button
                      type="button"
                      onClick={() => setRateSearchQuery("")}
                      className="text-xs text-[#A1A1AA] hover:text-white"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>

                {/* Onboarding / Search Poster Grid */}
                {rateSearchLoading && pickerMovies.length === 0 ? (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div
                        key={i}
                        className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
                      />
                    ))}
                  </div>
                ) : pickerMovies.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[#A1A1AA]">
                    No catalog titles matched &ldquo;{rateSearchQuery}&rdquo;.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {pickerMovies.map((movie) => {
                      const currentRating = ratings[movie.movieId];
                      return (
                        <div key={movie.movieId} className="flex flex-col space-y-2">
                          <Link
                            href={`/movie/${movie.movieId}`}
                            className="block overflow-hidden rounded-xl bg-[#171820] ring-1 ring-white/8 transition hover:ring-[#8B5CF6]/50"
                          >
                            <MoviePoster
                              title={movie.cleanTitle}
                              posterPath={movie.posterPath}
                              year={movie.year}
                              size="w342"
                              enrichmentStatus={pickerStatus[movie.movieId]}
                            />
                          </Link>
                          <p
                            className="truncate text-xs font-medium text-[#F8FAFC]"
                            title={movie.cleanTitle}
                          >
                            {movie.cleanTitle}
                          </p>
                          <StarRatingInput
                            movieTitle={movie.cleanTitle}
                            value={currentRating}
                            onRate={(star) => setRating(movie.movieId, star)}
                            onRemove={() => removeRating(movie.movieId)}
                            compact
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {/* Recommendation Controls & Generated Feed (when >= 3 rated) */}
            {hasEnoughRatings ? (
              <>
                <section
                  aria-label="Recommendation algorithm controls"
                  className="space-y-5 rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2">
                      <h2 className="text-lg font-semibold text-[#F8FAFC]">
                        Match Style &amp; Filters
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            {
                              id: "hybrid",
                              label: "Smart Personal Mix",
                            },
                            {
                              id: "content",
                              label: "Similar Themes & Genres",
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPersonalMode(opt.id)}
                            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                              personalMode === opt.id
                                ? "bg-[#7C3AED] text-white"
                                : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowOnboardingPicker((v) => !v)}
                        className="rounded-lg bg-[#171820] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10"
                      >
                        {showOnboardingPicker
                          ? "Hide Rating Picker"
                          : "Add / Search Movies to Rate"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRefreshNonce((n) => n + 1)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-3.5 py-2 text-xs font-medium text-[#22D3EE] ring-1 ring-[#22D3EE]/30 transition hover:bg-[#22D3EE]/10"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Refresh Recommendations</span>
                      </button>

                      <button
                        type="button"
                        onClick={resetPreferences}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-3 py-2 text-xs font-medium text-[#A1A1AA] ring-1 ring-white/10 transition hover:text-rose-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>

                  {/* Honest Cold-Start Explanation */}
                  <div className="flex items-start gap-2.5 rounded-xl bg-[#171820] p-3.5 text-xs text-[#A1A1AA] ring-1 ring-white/8">
                    <Info
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]"
                      aria-hidden="true"
                    />
                    <p>
                      <span className="font-semibold text-[#F8FAFC]">
                        How your picks are chosen:
                      </span>{" "}
                      Your recommendations blend genres, themes, and directors from the films
                      you rated with trusted community favourites. Want to inspect the raw
                      collaborative-filtering model and MovieLens user embeddings? Open{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("historical")}
                        className="font-semibold text-[#22D3EE] underline underline-offset-2"
                      >
                        Advanced ML Explorer
                      </button>
                      .
                    </p>
                  </div>

                  {/* Count, Genre & Exclude Watchlist Controls */}
                  <div className="flex flex-wrap items-center gap-5 border-t border-white/8 pt-4 text-xs">
                    <label className="flex items-center gap-2 text-[#A1A1AA]">
                      <span>Count</span>
                      <select
                        value={recCount}
                        onChange={(e) => setRecCount(Number(e.target.value))}
                        aria-label="Recommendation count"
                        className="rounded-lg bg-[#171820] px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10"
                      >
                        {[12, 18, 24, 36].map((n) => (
                          <option key={n} value={n}>
                            {n} movies
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center gap-2 text-[#A1A1AA]">
                      <span>Genre Focus</span>
                      <select
                        value={genreFilter}
                        onChange={(e) => setGenreFilter(e.target.value)}
                        aria-label="Filter recommendations by genre"
                        className="rounded-lg bg-[#171820] px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10"
                      >
                        <option value="All">All Genres</option>
                        {genres.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-[#E4E4E7]">
                      <input
                        type="checkbox"
                        checked={excludeWatchlisted}
                        onChange={(e) =>
                          setExcludeWatchlisted(e.target.checked)
                        }
                        className="h-4 w-4 rounded accent-[#8B5CF6]"
                      />
                      <span>Exclude already-watchlisted films</span>
                    </label>
                  </div>
                </section>

                {/* Recommended Movies Grid */}
                <section aria-label="Personalized recommendations" className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-semibold text-[#F8FAFC] sm:text-2xl">
                      Recommended For You ({resolvedPersonalRecs.length})
                    </h2>
                  </div>

                  {loadingPersonalRecs && resolvedPersonalRecs.length === 0 ? (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                      {Array.from({ length: 12 }).map((_, i) => (
                        <div
                          key={i}
                          className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
                        />
                      ))}
                    </div>
                  ) : resolvedPersonalRecs.length === 0 ? (
                    <div className="rounded-2xl bg-[#101117] px-6 py-12 text-center text-sm text-[#A1A1AA] ring-1 ring-white/8">
                      No recommendations matched that genre filter. Try selecting All
                      Genres or rating more diverse films.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                      {resolvedPersonalRecs.map((movie, idx) => (
                        <div key={movie.movieId} className="space-y-1.5">
                          <MovieCard
                            movie={movie}
                            enrichmentStatus={personalStatus[movie.movieId]}
                            inWatchlist={isInWatchlist(movie.movieId)}
                            onQuickView={(m) => setQuickViewMovie(m)}
                            onToggleWatchlist={toggleWatchlist}
                            onPlayTrailer={handlePlayCardTrailer}
                            priority={idx < 6}
                          />
                          {movie.reason ? (
                            <p
                              title={movie.reason}
                              className="line-clamp-2 px-0.5 text-[11px] leading-snug text-[#A1A1AA]"
                            >
                              {movie.reason}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : null}

            {/* Personal Taste Profile Analytics (only when >= 3 ratings) */}
            {hasEnoughRatings && tasteProfile ? (
              <section
                aria-labelledby="taste-profile-heading"
                className="space-y-6 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
              >
                <div className="flex items-center gap-2">
                  <BarChart3
                    className="h-5 w-5 text-[#8B5CF6]"
                    aria-hidden="true"
                  />
                  <h2
                    id="taste-profile-heading"
                    className="text-xl font-semibold text-[#F8FAFC]"
                  >
                    Personal Taste Profile
                  </h2>
                </div>

                {/* Top Summary KPI Cards */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-xl bg-[#171820] p-4">
                    <p className="text-xs text-[#A1A1AA]">Films Rated</p>
                    <p className="mt-1 text-2xl font-bold text-[#F8FAFC]">
                      {tasteProfile.ratedCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#171820] p-4">
                    <p className="text-xs text-[#A1A1AA]">Average Rating</p>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-2xl font-bold text-[#FBBF24]">
                      <Star className="h-5 w-5 fill-current" aria-hidden="true" />
                      {tasteProfile.averageRating.toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#171820] p-4">
                    <p className="text-xs text-[#A1A1AA]">Top Genre</p>
                    <p className="mt-1 truncate text-xl font-bold text-[#22D3EE]">
                      {tasteProfile.topGenres[0]?.genre ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#171820] p-4">
                    <p className="text-xs text-[#A1A1AA]">Preferred Decade</p>
                    <p className="mt-1 text-xl font-bold text-[#C4B5FD]">
                      {tasteProfile.topDecades[0]?.label ?? "—"}
                    </p>
                  </div>
                </div>

                {/* Lightweight Charts: Favourite Genres + Preferred Decades */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {tasteProfile.topGenres.length > 0 ? (
                    <div className="space-y-3 rounded-xl bg-[#171820] p-5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Favourite Genres (by Rated Films)
                      </h3>
                      <div className="space-y-2.5">
                        {tasteProfile.topGenres.map((item) => {
                          const maxCount = tasteProfile.topGenres[0]?.count || 1;
                          const pct = Math.round((item.count / maxCount) * 100);
                          return (
                            <div key={item.genre} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-medium text-[#F8FAFC]">
                                  {item.genre}
                                </span>
                                <span className="text-[#A1A1AA]">
                                  {item.count} film{item.count > 1 ? "s" : ""} ·{" "}
                                  {item.avgRating.toFixed(1)}★ avg
                                </span>
                              </div>
                              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full rounded-full bg-[#8B5CF6]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {tasteProfile.topDecades.length > 0 ? (
                    <div className="space-y-3 rounded-xl bg-[#171820] p-5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Preferred Release Decades
                      </h3>
                      <div className="space-y-2.5">
                        {tasteProfile.topDecades.map((item) => {
                          const maxCount = tasteProfile.topDecades[0]?.count || 1;
                          const pct = Math.round((item.count / maxCount) * 100);
                          return (
                            <div key={item.decade} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-medium text-[#F8FAFC]">
                                  {item.label}
                                </span>
                                <span className="text-[#A1A1AA]">
                                  {item.count} film{item.count > 1 ? "s" : ""}
                                </span>
                              </div>
                              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full rounded-full bg-[#22D3EE]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Rated Movies Management (Highest Rated & Recently Rated) */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="space-y-3 rounded-xl bg-[#171820] p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Your Highest-Rated Films
                    </h3>
                    <div className="space-y-2">
                      {tasteProfile.highestRated.map((item) => (
                        <div
                          key={item.movieId}
                          className="flex items-center justify-between gap-3 rounded-lg bg-[#101117] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/movie/${item.movieId}`}
                              className="block truncate text-xs font-medium text-[#F8FAFC] hover:text-[#22D3EE]"
                            >
                              {item.movie.cleanTitle}
                            </Link>
                            <p className="text-[11px] text-[#A1A1AA]">
                              {item.movie.year ?? "—"} ·{" "}
                              {item.movie.genres.slice(0, 2).join(", ")}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <StarRatingInput
                              movieTitle={item.movie.cleanTitle}
                              value={item.rating}
                              onRate={(s) => setRating(item.movieId, s)}
                              compact
                            />
                            <button
                              type="button"
                              onClick={() => removeRating(item.movieId)}
                              aria-label={`Remove rating for ${item.movie.cleanTitle}`}
                              className="p-1 text-[#A1A1AA] hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {tasteProfile.recentlyRated.length > 0 ? (
                    <div className="space-y-3 rounded-xl bg-[#171820] p-5">
                      <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Recently Rated</span>
                      </h3>
                      <div className="space-y-2">
                        {tasteProfile.recentlyRated.map((item) => (
                          <div
                            key={item.movieId}
                            className="flex items-center justify-between gap-3 rounded-lg bg-[#101117] px-3 py-2"
                          >
                            <Link
                              href={`/movie/${item.movieId}`}
                              className="min-w-0 flex-1 truncate text-xs font-medium text-[#F8FAFC] hover:text-[#22D3EE]"
                            >
                              {item.movie.cleanTitle}
                            </Link>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FBBF24]">
                              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                              {item.rating.toFixed(1)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>
          )
        ) : (
          /* Historical MovieLens User Explorer (SVD + Adjustable Hybrid Weight) */
          <div className="space-y-8">
            <section className="space-y-5 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                    MovieLens Evaluation Sandbox
                  </p>
                  <h2 className="text-xl font-semibold text-[#F8FAFC]">
                    Trained SVD Historical Users (1 – 610)
                  </h2>
                  <p className="text-xs text-[#A1A1AA]">
                    Inspect real trained user embeddings with Collaborative
                    Filtering (SVD) and adjustable Hybrid blending weights.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {CURATED_USERS.map((uid) => (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => setHistoricalUserId(uid)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        historicalUserId === uid
                          ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                          : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      User #{uid}
                    </button>
                  ))}
                  <label className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                    <span>ID:</span>
                    <input
                      type="number"
                      min={1}
                      max={610}
                      value={historicalUserId}
                      aria-label="Custom historical user ID"
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isInteger(v) && v >= 1 && v <= 610) {
                          setHistoricalUserId(v);
                        }
                      }}
                      className="w-16 rounded-lg bg-[#171820] px-2 py-1.5 text-xs text-[#F8FAFC] ring-1 ring-white/10"
                    />
                  </label>
                </div>
              </div>

              {/* Algorithm Selector & Active Hybrid Slider */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/8 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "hybrid", label: "Hybrid (Content + SVD)" },
                      { id: "collaborative", label: "SVD Collaborative Only" },
                      { id: "content", label: "TF-IDF Content Only" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setHistoricalMode(opt.id)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                        historicalMode === opt.id
                          ? "bg-[#8B5CF6] text-white"
                          : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {historicalMode === "hybrid" ? (
                    <label className="flex items-center gap-3 text-[#E4E4E7]">
                      <span>
                        Weight: {Math.round(historicalContentWeight * 100)}%
                        Content /{" "}
                        {Math.round((1 - historicalContentWeight) * 100)}% SVD CF
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={historicalContentWeight}
                        onChange={(e) =>
                          setHistoricalContentWeight(Number(e.target.value))
                        }
                        aria-label="Historical user hybrid content weight"
                        className="h-1.5 w-32 cursor-pointer accent-[#8B5CF6]"
                      />
                    </label>
                  ) : (
                    <span className="text-[#A1A1AA]">
                      Hybrid weight slider applies in Hybrid mode.
                    </span>
                  )}

                  <select
                    value={historicalTopN}
                    onChange={(e) => setHistoricalTopN(Number(e.target.value))}
                    aria-label="Historical recommendation count"
                    className="rounded-lg bg-[#171820] px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10"
                  >
                    {[12, 18, 24].map((n) => (
                      <option key={n} value={n}>
                        {n} results
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {historicalSummary ? (
                <div className="space-y-3 border-t border-white/8 pt-4">
                  <p className="text-xs text-[#A1A1AA]">
                    User #{historicalSummary.userId} rated{" "}
                    <span className="font-semibold text-[#F8FAFC]">
                      {historicalSummary.ratedCount}
                    </span>{" "}
                    films (average{" "}
                    <span className="font-semibold text-[#FBBF24]">
                      {historicalSummary.averageRating.toFixed(2)}★
                    </span>
                    ). Top historical favorites (excluded from recommendations):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {resolvedHistSamples.map((sample) => {
                      const original = historicalSummary.sampleTopRated.find(
                        (s) => s.movieId === sample.movieId
                      );
                      return (
                        <Link
                          key={sample.movieId}
                          href={`/movie/${sample.movieId}`}
                          className="rounded-lg bg-[#171820] px-3 py-1.5 text-xs text-[#E4E4E7] ring-1 ring-white/8 hover:text-[#22D3EE]"
                        >
                          {sample.cleanTitle} (
                          {original?.userRating.toFixed(1) ?? "5.0"}★)
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </section>

            {historicalError ? (
              <div className="rounded-xl bg-[#101117] p-6 text-center text-sm text-rose-300">
                {historicalError}
              </div>
            ) : loadingHistorical && resolvedHistoricalRecs.length === 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
                  />
                ))}
              </div>
            ) : (
              <section aria-label="Historical user recommendations" className="space-y-4">
                <h3 className="text-lg font-semibold text-[#F8FAFC]">
                  Recommendations for Historical User #{historicalUserId}
                </h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                  {resolvedHistoricalRecs.map((movie, idx) => (
                    <div key={movie.movieId} className="space-y-1.5">
                      <MovieCard
                        movie={movie}
                        enrichmentStatus={historicalStatus[movie.movieId]}
                        inWatchlist={isInWatchlist(movie.movieId)}
                        onQuickView={(m) => setQuickViewMovie(m)}
                        onToggleWatchlist={toggleWatchlist}
                        onPlayTrailer={handlePlayCardTrailer}
                        priority={idx < 6}
                      />
                      {movie.reason ? (
                        <p
                          title={movie.reason}
                          className="line-clamp-2 px-0.5 text-[11px] leading-snug text-[#A1A1AA]"
                        >
                          {movie.reason}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <Footer />

      {quickViewMovie ? (
        <QuickViewModal
          movie={quickViewMovie}
          onClose={() => setQuickViewMovie(null)}
          isInWatchlist={isInWatchlist}
          onToggleWatchlist={toggleWatchlist}
          onSelectMovie={(m) => setQuickViewMovie(m)}
          onPlayTrailer={(tTitle, trailer) =>
            setActiveTrailer({ title: tTitle, trailer })
          }
          userRating={ratings[quickViewMovie.movieId]}
          onRateMovie={setRating}
          onRemoveRating={removeRating}
        />
      ) : null}

      {activeTrailer ? (
        <TrailerModal
          isOpen
          onClose={() => setActiveTrailer(null)}
          movieTitle={activeTrailer.title}
          trailer={activeTrailer.trailer}
        />
      ) : null}

      {searchOpen ? (
        <SearchOverlay
          isOpen
          onClose={() => setSearchOpen(false)}
          onSelectMovie={(m) => router.push(`/movie/${m.movieId}`)}
        />
      ) : null}

      {watchlistOpen ? (
        <WatchlistDrawer
          isOpen
          initialTab={drawerTab}
          onClose={() => setWatchlistOpen(false)}
          movies={watchlist}
          onRemove={toggleWatchlist}
          onClearAll={clearWatchlist}
        />
      ) : null}
    </div>
  );
}
