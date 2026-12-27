"use client";

import {
  Bookmark,
  Calendar,
  Film,
  Heart,
  Layers,
  Settings,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AuthAvatar } from "@/components/auth/AuthAvatar";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { MoviePoster } from "@/components/media/MoviePoster";
import { WatchlistDrawer } from "@/components/movies/WatchlistDrawer";
import { SearchOverlay } from "@/components/search/SearchOverlay";
import type { ProfileRecord } from "@/lib/auth/profile";
import { computeLibraryCounts } from "@/lib/library/library-utils";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type { MovieRecord } from "@/types";

interface ProfileClientProps {
  initialUser: {
    id: string;
    email: string | null;
    provider: string;
    createdAt: string | null;
  };
  initialProfile: ProfileRecord;
}

const RATING_BUCKETS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

function formatJoinedDate(iso: string | null | undefined): string {
  if (!iso) return "Unknown";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function ProfileClient({
  initialUser,
  initialProfile,
}: ProfileClientProps) {
  const router = useRouter();
  const {
    watchlist,
    favorites,
    ratings,
    ratingTimestamps,
    hydrated,
    toggleWatchlist,
    clearWatchlist,
  } = useUserPreferences();

  const [ratedMoviesById, setRatedMoviesById] = useState<
    Record<number, DisplayMovie>
  >({});

  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"watchlist" | "favorites">(
    "watchlist"
  );

  // Save return context for Movie Details back button
  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        "cinematch.lastContext",
        JSON.stringify({ label: "Back to Profile", href: "/profile" })
      );
    } catch {
      // sessionStorage optional
    }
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

  // Resolve metadata for rated films missing from watchlist/favorites
  const missingRatedIds = useMemo(() => {
    const known = new Set<number>([
      ...watchlist.map((m) => m.movieId),
      ...favorites.map((m) => m.movieId),
      ...Object.keys(ratedMoviesById).map(Number),
    ]);
    return Object.keys(ratings)
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0 && !known.has(id));
  }, [favorites, ratedMoviesById, ratings, watchlist]);

  useEffect(() => {
    if (!hydrated || missingRatedIds.length === 0) return;

    let cancelled = false;
    const loadMissing = async () => {
      try {
        const fetched: Record<number, DisplayMovie> = {};
        for (let i = 0; i < missingRatedIds.length; i += 200) {
          const chunk = missingRatedIds.slice(i, i + 200);
          const res = await fetch("/api/movies/lookup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ movieIds: chunk }),
          });
          if (!res.ok) continue;
          const payload = (await res.json()) as { items?: MovieRecord[] };
          for (const rec of payload.items ?? []) {
            fetched[rec.movieId] = mergeMovieWithCard(rec, null);
          }
        }
        if (!cancelled && Object.keys(fetched).length > 0) {
          setRatedMoviesById((prev) => ({ ...prev, ...fetched }));
        }
      } catch {
        // fail softly
      }
    };
    void loadMissing();
    return () => {
      cancelled = true;
    };
  }, [hydrated, missingRatedIds]);

  const counts = useMemo(
    () => computeLibraryCounts({ watchlist, favorites, ratings }),
    [favorites, ratings, watchlist]
  );

  // Lookup map combining all locally available movie metadata
  const movieLookup = useMemo(() => {
    const map = new Map<number, DisplayMovie>();
    for (const m of watchlist) map.set(m.movieId, m);
    for (const m of favorites) {
      if (!map.has(m.movieId)) map.set(m.movieId, m);
    }
    for (const m of Object.values(ratedMoviesById)) {
      if (!map.has(m.movieId)) map.set(m.movieId, m);
    }
    return map;
  }, [favorites, ratedMoviesById, watchlist]);

  // Real personal taste analytics (never fabricated)
  const analytics = useMemo(() => {
    const ratingValues = Object.values(ratings);
    const ratedCount = ratingValues.length;
    const averageRating =
      ratedCount > 0
        ? ratingValues.reduce((sum, r) => sum + r, 0) / ratedCount
        : null;

    // Histogram across half-star steps (0.5 to 5.0)
    const histogram = RATING_BUCKETS.map((star) => ({
      star,
      count: ratingValues.filter((v) => Math.abs(v - star) < 0.01).length,
    }));
    const maxHistCount = Math.max(1, ...histogram.map((h) => h.count));

    // Genre preference weighted by ratings and favourites
    const genreScores = new Map<string, { score: number; count: number }>();
    for (const [idStr, score] of Object.entries(ratings)) {
      const m = movieLookup.get(Number(idStr));
      if (!m) continue;
      for (const genre of m.genres) {
        const prev = genreScores.get(genre) ?? { score: 0, count: 0 };
        genreScores.set(genre, {
          score: prev.score + score,
          count: prev.count + 1,
        });
      }
    }
    for (const fav of favorites) {
      if (ratings[fav.movieId] !== undefined) continue;
      for (const genre of fav.genres) {
        const prev = genreScores.get(genre) ?? { score: 0, count: 0 };
        genreScores.set(genre, {
          score: prev.score + 4.5,
          count: prev.count + 1,
        });
      }
    }
    const favouriteGenres = Array.from(genreScores.entries())
      .map(([genre, stats]) => ({
        genre,
        count: stats.count,
        avgScore: stats.score / stats.count,
      }))
      .sort((a, b) => b.count - a.count || b.avgScore - a.avgScore)
      .slice(0, 6);

    // Release era insight from rated movies
    let modernCount = 0;
    let classicCount = 0;
    for (const idStr of Object.keys(ratings)) {
      const m = movieLookup.get(Number(idStr));
      if (!m?.year) continue;
      if (m.year >= 2010) modernCount += 1;
      else classicCount += 1;
    }

    // Recently rated films (sorted descending by timestamp, then rating)
    const recentRatedRaw = Object.entries(ratings)
      .map(([idStr, score]) => {
        const id = Number(idStr);
        return {
          movieId: id,
          score,
          ratedAt: ratingTimestamps[id] ?? 0,
          movie: movieLookup.get(id) ?? null,
        };
      })
      .sort((a, b) => b.ratedAt - a.ratedAt || b.score - a.score)
      .slice(0, 6);

    // Factual insights derived strictly from user activity
    const insights: string[] = [];
    const topGenre = favouriteGenres[0];
    if (topGenre) {
      insights.push(
        `Your most explored genre is ${topGenre.genre} (${topGenre.count} ${topGenre.count === 1 ? "film" : "films"}).`
      );
    }
    if (averageRating !== null) {
      const tone =
        averageRating >= 4.0
          ? "generous curator who tends to rate films you already enjoy"
          : averageRating <= 2.8
            ? "selective critic who holds high standards"
            : "balanced viewer with discriminating taste";
      insights.push(
        `With an average rating of ${averageRating.toFixed(2)}★ across ${ratedCount} ${ratedCount === 1 ? "film" : "films"}, you are a ${tone}.`
      );
    }
    if (modernCount + classicCount >= 3) {
      if (modernCount > classicCount) {
        insights.push(
          `Your rated library leans contemporary (${modernCount} post-2010 films vs ${classicCount} earlier classics).`
        );
      } else if (classicCount > modernCount) {
        insights.push(
          `Your rated library leans classic (${classicCount} pre-2010 films vs ${modernCount} recent releases).`
        );
      } else {
        insights.push(
          "Your taste bridges eras evenly between pre-2010 classics and contemporary cinema."
        );
      }
    }

    return {
      ratedCount,
      averageRating,
      histogram,
      maxHistCount,
      favouriteGenres,
      recentRatedRaw,
      insights,
    };
  }, [favorites, movieLookup, ratingTimestamps, ratings]);

  const recentMoviesForEnrich = useMemo(
    () =>
      analytics.recentRatedRaw
        .map((r) => r.movie)
        .filter((m): m is DisplayMovie => m !== null),
    [analytics.recentRatedRaw]
  );
  const { resolvedMovies: enrichedRecent, statusById: recentStatus } =
    useEnrichedMovies(recentMoviesForEnrich);

  const enrichedRecentMap = useMemo(
    () => new Map(enrichedRecent.map((m) => [m.movieId, m])),
    [enrichedRecent]
  );

  useEffect(() => {
    const missingPosterIds = recentMoviesForEnrich
      .filter((m) => !m.posterPath)
      .map((m) => m.movieId);
    if (missingPosterIds.length > 0) {
      void requestEnrichment(missingPosterIds);
    }
  }, [recentMoviesForEnrich]);

  const displayName =
    initialProfile.display_name ||
    initialUser.email?.split("@")[0] ||
    "CineMatch Member";

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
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

      <main className="mx-auto max-w-5xl space-y-8 px-4 pb-16 pt-28 sm:px-8">
        {/* Taste Profile Hero Header */}
        <section className="flex flex-col gap-6 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
            <AuthAvatar
              name={displayName}
              email={initialUser.email}
              avatarUrl={initialProfile.avatar_url}
              size="lg"
            />
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
                Personal Taste Profile
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
                {displayName}
              </h1>
              <p className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                <Calendar className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                <span>
                  Member since{" "}
                  {formatJoinedDate(
                    initialProfile.created_at ?? initialUser.createdAt
                  )}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2.5 sm:justify-end">
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Account Settings</span>
            </Link>
            <Link
              href="/library"
              className="inline-flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>My Library</span>
            </Link>
            <Link
              href="/for-you"
              className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#6D28D9]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>For You Picks</span>
            </Link>
          </div>
        </section>

        {/* Library Statistics Overview */}
        <section aria-label="Library statistics" className="space-y-4">
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            Library Statistics
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <Layers className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                <span>Saved Titles</span>
              </div>
              {hydrated ? (
                <p className="mt-2 text-2xl font-bold text-[#F8FAFC]">
                  {counts.all}
                </p>
              ) : (
                <div className="mt-2 h-7 w-12 animate-pulse rounded bg-white/10" />
              )}
            </div>

            <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <Bookmark className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                <span>Watchlist</span>
              </div>
              {hydrated ? (
                <p className="mt-2 text-2xl font-bold text-[#F8FAFC]">
                  {counts.watchlist}
                </p>
              ) : (
                <div className="mt-2 h-7 w-12 animate-pulse rounded bg-white/10" />
              )}
            </div>

            <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <Heart className="h-4 w-4 text-rose-400" aria-hidden="true" />
                <span>Favourites</span>
              </div>
              {hydrated ? (
                <p className="mt-2 text-2xl font-bold text-[#F8FAFC]">
                  {counts.favorites}
                </p>
              ) : (
                <div className="mt-2 h-7 w-12 animate-pulse rounded bg-white/10" />
              )}
            </div>

            <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10">
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <Star className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
                <span>Rated Films</span>
              </div>
              {hydrated ? (
                <p className="mt-2 text-2xl font-bold text-[#F8FAFC]">
                  {analytics.ratedCount}
                  {analytics.averageRating !== null ? (
                    <span className="ml-2 text-xs font-normal text-[#A1A1AA]">
                      (avg {analytics.averageRating.toFixed(1)}★)
                    </span>
                  ) : null}
                </p>
              ) : (
                <div className="mt-2 h-7 w-12 animate-pulse rounded bg-white/10" />
              )}
            </div>
          </div>
        </section>

        {/* Personalised Insights & Genre Breakdown */}
        {hydrated && (analytics.ratedCount > 0 || analytics.favouriteGenres.length > 0) ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Favourite Genres */}
            <section
              aria-label="Favourite genres"
              className="space-y-4 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
            >
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Favourite Genres
                </h2>
              </div>

              {analytics.favouriteGenres.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">
                  Rate or favourite a few films to reveal your genre affinities.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.favouriteGenres.map((item) => {
                    const maxCount = analytics.favouriteGenres[0]?.count || 1;
                    const pct = Math.max(12, Math.round((item.count / maxCount) * 100));
                    return (
                      <div key={item.genre} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#F8FAFC]">
                            {item.genre}
                          </span>
                          <span className="text-[#A1A1AA]">
                            {item.count} {item.count === 1 ? "film" : "films"} ·{" "}
                            {item.avgScore.toFixed(1)}★
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#171820]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Rating Distribution */}
            <section
              aria-label="Rating distribution"
              className="space-y-4 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
            >
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Rating Distribution
                </h2>
              </div>

              {analytics.ratedCount === 0 ? (
                <p className="text-sm text-[#A1A1AA]">
                  No personal ratings recorded yet. Rate movies to plot your scoring
                  habits.
                </p>
              ) : (
                <div className="grid h-44 grid-cols-10 items-end gap-2 pt-4">
                  {analytics.histogram.map((bucket) => {
                    const barHeightPct =
                      bucket.count === 0
                        ? 4
                        : Math.max(16, Math.round((bucket.count / analytics.maxHistCount) * 100));
                    return (
                      <div
                        key={bucket.star}
                        className="flex h-full flex-col items-center justify-end gap-1.5"
                        title={`${bucket.star}★: ${bucket.count} ${bucket.count === 1 ? "film" : "films"}`}
                      >
                        <span className="text-[10px] font-medium text-[#A1A1AA]">
                          {bucket.count > 0 ? bucket.count : ""}
                        </span>
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            bucket.count > 0 ? "bg-[#8B5CF6]" : "bg-[#171820]"
                          }`}
                          style={{ height: `${barHeightPct}%` }}
                        />
                        <span className="text-[10px] text-[#A1A1AA]">
                          {bucket.star}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : hydrated ? (
          <section className="rounded-2xl bg-[#101117] px-6 py-12 text-center ring-1 ring-white/10">
            <Sparkles
              className="mx-auto h-8 w-8 text-[#8B5CF6]"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-lg font-semibold text-[#F8FAFC]">
              Build Your Taste Profile
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#A1A1AA]">
              Rate movies across Discover or For You to unlock your favourite genres,
              rating histogram, and personalised insights.
            </p>
            <Link
              href="/for-you"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9]"
            >
              <span>Start Rating Films</span>
            </Link>
          </section>
        ) : null}

        {/* Personalised Insights */}
        {hydrated && analytics.insights.length > 0 ? (
          <section
            aria-label="Personalised insights"
            className="space-y-3 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Personalised Insights
              </h2>
            </div>
            <ul className="space-y-2 text-sm text-[#E4E4E7]">
              {analytics.insights.map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22D3EE]"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Recently Rated Movies */}
        {hydrated && analytics.recentRatedRaw.length > 0 ? (
          <section
            aria-label="Recently rated movies"
            className="space-y-4 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Recently Rated Movies
              </h2>
              <Link
                href="/library"
                className="text-xs font-semibold text-[#22D3EE] hover:text-white"
              >
                View all in Library
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
              {analytics.recentRatedRaw.map((entry) => {
                const resolved = entry.movie
                  ? enrichedRecentMap.get(entry.movieId) ?? entry.movie
                  : null;
                const title = resolved?.cleanTitle ?? `Movie #${entry.movieId}`;
                return (
                  <Link
                    key={entry.movieId}
                    href={`/movie/${entry.movieId}`}
                    className="group space-y-2 rounded-xl bg-[#171820] p-2.5 ring-1 ring-white/8 transition hover:ring-[#8B5CF6]/60"
                  >
                    <MoviePoster
                      title={title}
                      posterPath={resolved?.posterPath ?? null}
                      year={resolved?.year ?? null}
                      size="w342"
                      enrichmentStatus={recentStatus[entry.movieId]}
                    />
                    <div className="space-y-1">
                      <p
                        title={title}
                        className="line-clamp-2 min-h-[2rem] text-xs font-medium leading-snug text-[#F8FAFC] group-hover:text-[#C4B5FD]"
                      >
                        {title}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FBBF24]">
                        <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                        {entry.score.toFixed(1)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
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
