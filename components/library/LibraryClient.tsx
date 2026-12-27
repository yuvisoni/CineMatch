"use client";

import {
  Bookmark,
  Cloud,
  Film,
  HardDrive,
  Heart,
  Layers,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { LibraryMovieCard } from "@/components/library/LibraryMovieCard";
import {
  buildCombinedLibraryEntries,
  computeLibraryCounts,
  extractLibraryGenres,
  filterAndSortLibraryEntries,
  type LibraryCollectionTab,
  type LibrarySortOption,
} from "@/lib/library/library-utils";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type { MovieRecord, TmdbTrailer } from "@/types";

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

interface LibraryClientProps {
  catalogMinYear: number;
  catalogMaxYear: number;
  catalogGenres: string[];
}

const SORT_OPTIONS: Array<{ value: LibrarySortOption; label: string }> = [
  { value: "recent", label: "Recently Added" },
  { value: "title-asc", label: "Title (A–Z)" },
  { value: "title-desc", label: "Title (Z–A)" },
  { value: "user-rating-desc", label: "Your Rating (High–Low)" },
  { value: "community-rating-desc", label: "TMDB / Community Rating" },
  { value: "year-desc", label: "Release Year (Newest)" },
  { value: "year-asc", label: "Release Year (Oldest)" },
];

export function LibraryClient({
  catalogMinYear,
  catalogMaxYear,
  catalogGenres,
}: LibraryClientProps) {
  const {
    hydrated,
    mode,
    cloudSyncing,
    watchlist,
    favorites,
    ratings,
    ratingTimestamps,
    watchlistTimestamps,
    favoriteTimestamps,
    isInWatchlist,
    toggleWatchlist,
    clearWatchlist,
    toggleFavorite,
    setRating,
    removeRating,
  } = useUserPreferences();

  const [activeTab, setActiveTab] = useState<LibraryCollectionTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGenre, setSelectedGenre] = useState("All");
  const [minYearInput, setMinYearInput] = useState("");
  const [maxYearInput, setMaxYearInput] = useState("");
  const [sortBy, setSortBy] = useState<LibrarySortOption>("recent");
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Catalog metadata resolved on demand for rated IDs missing from watchlist/favorites
  const [ratedMoviesById, setRatedMoviesById] = useState<
    Record<number, DisplayMovie>
  >({});
  const [resolvingRated, setResolvingRated] = useState(false);

  // Interactive modals and navigation drawers
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"watchlist" | "favorites">(
    "watchlist"
  );
  const [quickViewMovie, setQuickViewMovie] = useState<DisplayMovie | null>(
    null
  );
  const [trailerState, setTrailerState] = useState<{
    title: string;
    trailer: TmdbTrailer;
  } | null>(null);

  useEffect(() => {
    try {
      const savedScroll = window.sessionStorage.getItem("cinematch.libraryScrollY");
      if (savedScroll) {
        const y = Number(savedScroll);
        window.sessionStorage.removeItem("cinematch.libraryScrollY");
        if (Number.isFinite(y) && y > 0) {
          window.requestAnimationFrame(() => {
            window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
          });
        }
      }
      window.sessionStorage.setItem(
        "cinematch.lastContext",
        JSON.stringify({ label: "Back to My Library", href: "/library" })
      );
    } catch {
      // sessionStorage optional
    }

    const handleSaveScroll = () => {
      try {
        window.sessionStorage.setItem(
          "cinematch.libraryScrollY",
          String(window.scrollY)
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", handleSaveScroll);
    return () => {
      handleSaveScroll();
      window.removeEventListener("pagehide", handleSaveScroll);
    };
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOverlayOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Resolve DisplayMovie records for rated IDs not already present in watchlist/favorites
  const missingRatedIds = useMemo(() => {
    const knownIds = new Set<number>([
      ...watchlist.map((m) => m.movieId),
      ...favorites.map((m) => m.movieId),
      ...Object.keys(ratedMoviesById).map(Number),
    ]);
    return Object.keys(ratings)
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0 && !knownIds.has(id));
  }, [favorites, ratedMoviesById, ratings, watchlist]);

  useEffect(() => {
    if (!hydrated || missingRatedIds.length === 0) return;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setResolvingRated(true);
    });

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
        // fail softly; resolved watchlist/favorite cards remain visible
      } finally {
        if (!cancelled) setResolvingRated(false);
      }
    };

    void loadMissing();
    return () => {
      cancelled = true;
    };
  }, [hydrated, missingRatedIds]);

  const counts = useMemo(
    () => computeLibraryCounts({ watchlist, favorites, ratings }),
    [watchlist, favorites, ratings]
  );

  const rawEntries = useMemo(
    () =>
      buildCombinedLibraryEntries({
        watchlist,
        favorites,
        ratings,
        ratedMoviesById,
        watchlistTimestamps,
        favoriteTimestamps,
        ratingTimestamps,
      }),
    [
      favoriteTimestamps,
      favorites,
      ratedMoviesById,
      ratingTimestamps,
      ratings,
      watchlist,
      watchlistTimestamps,
    ]
  );

  // Enrich all combined library movies via shared TMDB store
  const baseMovies = useMemo(
    () => rawEntries.map((entry) => entry.movie),
    [rawEntries]
  );
  const { resolvedMovies, statusById } = useEnrichedMovies(baseMovies);

  useEffect(() => {
    if (baseMovies.length === 0) return;
    void requestEnrichment(baseMovies.map((m) => m.movieId));
  }, [baseMovies]);

  const enrichedEntries = useMemo(() => {
    const byId = new Map(resolvedMovies.map((m) => [m.movieId, m]));
    return rawEntries.map((entry) => ({
      ...entry,
      movie: byId.get(entry.movie.movieId) ?? entry.movie,
    }));
  }, [rawEntries, resolvedMovies]);

  const availableGenres = useMemo(() => {
    const fromLibrary = extractLibraryGenres(enrichedEntries);
    return fromLibrary.length > 0 ? fromLibrary : catalogGenres;
  }, [catalogGenres, enrichedEntries]);

  const parsedMinYear = useMemo(() => {
    if (!minYearInput.trim()) return null;
    const n = Number(minYearInput);
    return Number.isInteger(n) && n >= 1888 && n <= catalogMaxYear + 5 ? n : null;
  }, [catalogMaxYear, minYearInput]);

  const parsedMaxYear = useMemo(() => {
    if (!maxYearInput.trim()) return null;
    const n = Number(maxYearInput);
    return Number.isInteger(n) && n >= 1888 && n <= catalogMaxYear + 5 ? n : null;
  }, [catalogMaxYear, maxYearInput]);

  const filteredEntries = useMemo(
    () =>
      filterAndSortLibraryEntries(
        enrichedEntries,
        {
          tab: activeTab,
          query: searchQuery,
          genre: selectedGenre,
          minYear: parsedMinYear,
          maxYear: parsedMaxYear,
          sort: sortBy,
        },
        {
          watchlistTimestamps,
          favoriteTimestamps,
          ratingTimestamps,
        }
      ),
    [
      activeTab,
      enrichedEntries,
      favoriteTimestamps,
      parsedMaxYear,
      parsedMinYear,
      ratingTimestamps,
      searchQuery,
      selectedGenre,
      sortBy,
      watchlistTimestamps,
    ]
  );

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedGenre !== "All" ||
    parsedMinYear !== null ||
    parsedMaxYear !== null ||
    sortBy !== "recent";

  const clearAllFilters = () => {
    setSearchQuery("");
    setSelectedGenre("All");
    setMinYearInput("");
    setMaxYearInput("");
    setSortBy("recent");
  };

  const handlePlayCardTrailer = useCallback(async (movie: DisplayMovie) => {
    if (movie.tmdbId === null) return;
    try {
      const res = await fetch(`/api/movies/${movie.movieId}/trailers`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        primaryTrailer: TmdbTrailer | null;
      };
      if (data.primaryTrailer) {
        setTrailerState({
          title: movie.cleanTitle,
          trailer: data.primaryTrailer,
        });
      }
    } catch {
      // fail silently
    }
  }, []);

  const tabs: Array<{
    id: LibraryCollectionTab;
    label: string;
    count: number;
    icon: typeof Layers;
  }> = [
    { id: "all", label: "All Saved", count: counts.all, icon: Layers },
    { id: "watchlist", label: "Watchlist", count: counts.watchlist, icon: Bookmark },
    { id: "favorites", label: "Favourites", count: counts.favorites, icon: Heart },
    { id: "rated", label: "Rated Movies", count: counts.rated, icon: Star },
  ];

  const isLoadingLibrary =
    !hydrated ||
    (cloudSyncing && counts.all === 0) ||
    (resolvingRated && enrichedEntries.length < counts.all);

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection="library"
        watchlistCount={watchlist.length}
        hasPreferences={Object.keys(ratings).length >= 3}
        onOpenSearch={() => setSearchOverlayOpen(true)}
        onOpenWatchlist={() => {
          setDrawerTab("watchlist");
          setWatchlistOpen(true);
        }}
        onOpenFavorites={() => {
          setDrawerTab("favorites");
          setWatchlistOpen(true);
        }}
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 pb-16 pt-24 sm:px-8 lg:px-12">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
              {mode === "authenticated" ? (
                <>
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cloud Synced Library</span>
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Local Browser Library</span>
                </>
              )}
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              My Library
            </h1>
            <p className="max-w-2xl text-sm text-[#A1A1AA]">
              Manage your saved watchlist, favourite films, and half-star ratings
              in one unified collection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {mode === "guest" ? (
              <Link
                href="/login?next=%2Flibrary"
                className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#7C3AED]"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In to Sync</span>
              </Link>
            ) : (
              <Link
                href="/settings"
                className="inline-flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10"
              >
                <span>Account Settings</span>
              </Link>
            )}
            <Link
              href="/for-you"
              className="inline-flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-semibold text-[#C4B5FD] ring-1 ring-[#8B5CF6]/35 transition hover:bg-[#8B5CF6]/20"
            >
              <span>For You Recommendations</span>
            </Link>
          </div>
        </header>

        {/* Collection Tabs with Dynamic Counts */}
        <div
          role="tablist"
          aria-label="Library collections"
          className="flex flex-wrap gap-2"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`library-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                  active
                    ? "bg-[#8B5CF6] text-white shadow-lg shadow-[#8B5CF6]/25"
                    : "bg-[#101117] text-[#A1A1AA] ring-1 ring-white/10 hover:bg-[#171820] hover:text-[#F8FAFC]"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
                <span
                  data-testid={`library-count-${tab.id}`}
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white/8 text-[#F8FAFC]"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search, Filter & Sort Controls */}
        <section
          aria-label="Library filters"
          className="space-y-4 rounded-2xl bg-[#101117] p-4 ring-1 ring-white/10 sm:p-5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved titles, genres, or years..."
                aria-label="Search within library"
                className="h-11 w-full rounded-xl bg-[#171820] pl-10 pr-9 text-sm text-[#F8FAFC] placeholder-[#A1A1AA]/65 ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear library search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2 sm:hidden">
              <button
                type="button"
                onClick={() => setShowMobileFilters((v) => !v)}
                aria-expanded={showMobileFilters}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#171820] px-4 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/10"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>{showMobileFilters ? "Hide Filters" : "Filters & Sort"}</span>
              </button>
            </div>

            <div
              className={`grid grid-cols-1 gap-3 sm:grid-cols-4 lg:flex lg:items-center ${
                showMobileFilters ? "grid" : "hidden sm:grid lg:flex"
              }`}
            >
              <select
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                aria-label="Filter library by genre"
                className="h-11 rounded-xl bg-[#171820] px-3 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <option value="All">All Genres</option>
                {availableGenres.map((genre) => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>

              <input
                type="number"
                inputMode="numeric"
                min={catalogMinYear}
                max={catalogMaxYear}
                value={minYearInput}
                onChange={(e) => setMinYearInput(e.target.value)}
                placeholder={`From ${catalogMinYear}`}
                aria-label="Minimum release year"
                className="h-11 w-full rounded-xl bg-[#171820] px-3 text-xs text-[#F8FAFC] placeholder-[#A1A1AA]/65 ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] lg:w-28"
              />

              <input
                type="number"
                inputMode="numeric"
                min={catalogMinYear}
                max={catalogMaxYear}
                value={maxYearInput}
                onChange={(e) => setMaxYearInput(e.target.value)}
                placeholder={`To ${catalogMaxYear}`}
                aria-label="Maximum release year"
                className="h-11 w-full rounded-xl bg-[#171820] px-3 text-xs text-[#F8FAFC] placeholder-[#A1A1AA]/65 ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] lg:w-28"
              />

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as LibrarySortOption)}
                aria-label="Sort library movies"
                className="h-11 rounded-xl bg-[#171820] px-3 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
            <span>
              Showing{" "}
              <strong className="font-semibold text-[#F8FAFC]">
                {filteredEntries.length}
              </strong>{" "}
              {filteredEntries.length === 1 ? "movie" : "movies"}
            </span>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/8 px-3 py-1.5 text-xs font-medium text-[#F8FAFC] transition hover:bg-white/15"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Filters</span>
              </button>
            ) : null}
          </div>
        </section>

        {/* Results Grid / Loading Skeletons / Empty States */}
        {isLoadingLibrary ? (
          <div
            aria-label="Loading saved movies"
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
          >
            {Array.from({ length: 12 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[2/3] animate-pulse rounded-2xl bg-[#171820]"
              />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div
            data-testid="library-empty-state"
            className="flex flex-col items-center justify-center rounded-2xl bg-[#101117] px-6 py-16 text-center ring-1 ring-white/10"
          >
            <Film
              className="mb-3 h-10 w-10 text-[#A1A1AA]/45"
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              {hasActiveFilters
                ? "No saved films match your filters"
                : activeTab === "all"
                  ? "Your library is empty"
                  : activeTab === "watchlist"
                    ? "Your watchlist is empty"
                    : activeTab === "favorites"
                      ? "No favourite films yet"
                      : "No rated films yet"}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-[#A1A1AA]">
              {hasActiveFilters
                ? "Try clearing your search query, genre filter, or year range."
                : "Bookmark movies to your watchlist, heart your favourites, or leave half-star ratings while exploring CineMatch."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7C3AED]"
                >
                  Clear Filters
                </button>
              ) : null}
              <Link
                href="/discover"
                className="rounded-xl bg-[#171820] px-4 py-2.5 text-sm font-semibold text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10"
              >
                Discover Movies
              </Link>
            </div>
          </div>
        ) : (
          <section aria-label="Saved movies grid">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filteredEntries.map((entry) => (
                <LibraryMovieCard
                  key={entry.movie.movieId}
                  entry={entry}
                  enrichmentStatus={statusById[entry.movie.movieId]}
                  onQuickView={(movie) => setQuickViewMovie(movie)}
                  onToggleWatchlist={toggleWatchlist}
                  onToggleFavorite={toggleFavorite}
                  onRateMovie={setRating}
                  onRemoveRating={removeRating}
                  onPlayTrailer={handlePlayCardTrailer}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />

      {searchOverlayOpen ? (
        <SearchOverlay
          isOpen
          onClose={() => setSearchOverlayOpen(false)}
          onSelectMovie={(movie) => {
            setSearchOverlayOpen(false);
            setQuickViewMovie(movie);
          }}
        />
      ) : null}

      {watchlistOpen ? (
        <WatchlistDrawer
          isOpen
          initialTab={drawerTab}
          onClose={() => setWatchlistOpen(false)}
          movies={watchlist}
          onRemove={(movie) => toggleWatchlist(movie)}
          onClearAll={clearWatchlist}
        />
      ) : null}

      {quickViewMovie ? (
        <QuickViewModal
          movie={quickViewMovie}
          onClose={() => setQuickViewMovie(null)}
          isInWatchlist={isInWatchlist}
          onToggleWatchlist={toggleWatchlist}
          onSelectMovie={(movie) => setQuickViewMovie(movie)}
          onPlayTrailer={(title, trailer) => {
            setQuickViewMovie(null);
            setTrailerState({ title, trailer });
          }}
          userRating={ratings[quickViewMovie.movieId]}
          onRateMovie={setRating}
          onRemoveRating={removeRating}
        />
      ) : null}

      {trailerState ? (
        <TrailerModal
          isOpen
          movieTitle={trailerState.title}
          trailer={trailerState.trailer}
          onClose={() => setTrailerState(null)}
        />
      ) : null}
    </div>
  );
}
