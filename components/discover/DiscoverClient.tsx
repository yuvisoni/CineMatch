"use client";

import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { MovieCard } from "@/components/movies/MovieCard";
import {
  parseDiscoverSearchParams,
  serializeDiscoverSearchParams,
  type DiscoverFilterState,
  type GenreMatchMode,
} from "@/lib/discover/url-params";
import type { MovieSortOption } from "@/lib/ml/search";
import type { TmdbDiscoveryFeed } from "@/lib/tmdb/types";
import {
  clearRecentSearches,
  readRecentSearches,
  saveRecentSearch,
  useUserPreferences,
} from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  seedEnrichedMovies,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type {
  MovieRecord,
  PaginatedMoviesResult,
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

interface DiscoverClientProps {
  catalogBounds: {
    totalMovies: number;
    minYear: number;
    maxYear: number;
    genres: string[];
  };
  initialFilters: DiscoverFilterState;
  initialMovies: DisplayMovie[];
  initialMeta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    source?: string;
  };
}

const SORT_LABELS: Array<{ value: MovieSortOption; label: string }> = [
  { value: "relevance", label: "Relevance" },
  { value: "popular", label: "Most Popular" },
  { value: "weighted", label: "Highest Weighted Rating" },
  { value: "rating", label: "Highest Community Rating" },
  { value: "year_desc", label: "Newest Release" },
  { value: "year_asc", label: "Oldest Release" },
  { value: "title", label: "Title A–Z" },
  { value: "title_desc", label: "Title Z–A" },
];

const DECADES = [
  { label: "Pre-1970", min: undefined, max: 1969 },
  { label: "1970s", min: 1970, max: 1979 },
  { label: "1980s", min: 1980, max: 1989 },
  { label: "1990s", min: 1990, max: 1999 },
  { label: "2000s", min: 2000, max: 2009 },
  { label: "2010s", min: 2010, max: 2019 },
  { label: "2020s+", min: 2020, max: undefined },
];

const DISCOVERY_FEEDS: Array<{
  id: TmdbDiscoveryFeed | "all" | "historical";
  label: string;
}> = [
  { id: "all", label: "Classic & Modern" },
  { id: "trending", label: "Trending" },
  { id: "now_playing", label: "Now Playing" },
  { id: "popular", label: "Popular" },
  { id: "upcoming", label: "Upcoming" },
  { id: "top_rated", label: "Top Rated" },
  { id: "historical", label: "Historical Archive (9,742)" },
];

export function DiscoverClient({
  catalogBounds,
  initialFilters,
  initialMovies,
  initialMeta,
}: DiscoverClientProps) {
  const router = useRouter();

  const {
    watchlist,
    favorites,
    ratings,
    isInWatchlist,
    toggleWatchlist,
    clearWatchlist,
    setRating,
    removeRating,
  } = useUserPreferences();

  const [filters, setFilters] = useState<DiscoverFilterState>(initialFilters);
  const [searchDraft, setSearchDraft] = useState(initialFilters.q);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  // Local-only personal filters (never serialized into shareable URLs)
  const [hideRated, setHideRated] = useState(false);
  const [excludeWatchlist, setExcludeWatchlist] = useState(false);
  const [collectionScope, setCollectionScope] = useState<
    "all" | "favorites" | "watchlist"
  >("all");

  const [rawMovies, setRawMovies] = useState<DisplayMovie[]>(initialMovies);
  const [meta, setMeta] = useState(initialMeta);
  const [loading, setLoading] = useState(false);
  const [loadingSurprise, setLoadingSurprise] = useState(false);
  const [surpriseNotice, setSurpriseNotice] = useState<string | null>(null);

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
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

  const { resolvedMovies, statusById } = useEnrichedMovies(rawMovies);

  // Track last query string synced to URL so Back/Forward navigation works cleanly
  const lastPushedQueryRef = useRef<string>(
    serializeDiscoverSearchParams(initialFilters)
  );
  const isFirstMountRef = useRef(true);

  useEffect(() => {
    seedEnrichedMovies(initialMovies);
    queueMicrotask(() => {
      setRecentSearches(readRecentSearches());
    });

    try {
      const savedScroll = window.sessionStorage.getItem("cinematch.discoverScrollY");
      if (savedScroll) {
        const y = Number(savedScroll);
        window.sessionStorage.removeItem("cinematch.discoverScrollY");
        if (Number.isFinite(y) && y > 0) {
          window.requestAnimationFrame(() => {
            window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
          });
        }
      }
      window.sessionStorage.setItem(
        "cinematch.lastContext",
        JSON.stringify({
          label: "Back to Discover",
          href: `${window.location.pathname}${window.location.search}`,
        })
      );
    } catch {
      // sessionStorage optional
    }

    const handleScrollSave = () => {
      try {
        window.sessionStorage.setItem(
          "cinematch.discoverScrollY",
          String(window.scrollY)
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", handleScrollSave);
    return () => {
      handleScrollSave();
      window.removeEventListener("pagehide", handleScrollSave);
    };
  }, [initialMovies]);

  // Global Ctrl+K / Cmd+K search shortcut
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, []);

  // Listen to browser Back / Forward URL searchParam changes synchronously via popstate
  useEffect(() => {
    const handlePopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const rawObj: Record<string, string> = {};
      sp.forEach((value, key) => {
        rawObj[key] = value;
      });
      const currentQueryStr = sp.toString();
      lastPushedQueryRef.current = currentQueryStr;

      const parsed = parseDiscoverSearchParams(rawObj, {
        minYear: catalogBounds.minYear,
        maxYear: catalogBounds.maxYear,
        validGenres: catalogBounds.genres,
      });
      setFilters(parsed);
      setSearchDraft(parsed.q);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [catalogBounds.genres, catalogBounds.maxYear, catalogBounds.minYear]);

  // Compute local exclude/include ID sets strictly from client preferences
  const localPersonalConstraints = useMemo(() => {
    const excludeSet = new Set<number>();
    if (hideRated) {
      for (const idStr of Object.keys(ratings)) {
        const id = Number(idStr);
        if (Number.isInteger(id) && id > 0) excludeSet.add(id);
      }
    }
    if (excludeWatchlist) {
      for (const item of watchlist) {
        excludeSet.add(item.movieId);
      }
    }

    let includeIds: number[] | undefined;
    if (collectionScope === "favorites") {
      includeIds = favorites.map((m) => m.movieId);
    } else if (collectionScope === "watchlist") {
      includeIds = watchlist.map((m) => m.movieId);
    }

    return {
      excludeIds: excludeSet.size > 0 ? Array.from(excludeSet) : undefined,
      includeIds,
    };
  }, [collectionScope, excludeWatchlist, favorites, hideRated, ratings, watchlist]);

  // Debounce search input into filters (resetting page to 1)
  useEffect(() => {
    const trimmed = searchDraft.trim();
    if (trimmed === filters.q) return;

    const timer = window.setTimeout(() => {
      if (trimmed) {
        setRecentSearches(saveRecentSearch(trimmed));
      }
      setFilters((prev) => ({
        ...prev,
        q: trimmed,
        feed: trimmed ? undefined : prev.feed,
        sort: trimmed && prev.sort === "popular" ? "relevance" : prev.sort,
        page: 1,
      }));
    }, 240);

    return () => window.clearTimeout(timer);
  }, [filters.q, searchDraft]);

  // Sync filter updates synchronously into browser history and fetch matching catalogue slice
  useEffect(() => {
    const serialized = serializeDiscoverSearchParams(filters);
    if (serialized !== lastPushedQueryRef.current) {
      lastPushedQueryRef.current = serialized;
      const targetUrl = serialized ? `/discover?${serialized}` : "/discover";
      window.history.pushState(null, "", targetUrl);
    }
    try {
      const currentHref = serialized ? `/discover?${serialized}` : "/discover";
      window.sessionStorage.setItem(
        "cinematch.lastContext",
        JSON.stringify({ label: "Back to Discover", href: currentHref })
      );
    } catch {
      // ignore
    }

    if (
      isFirstMountRef.current &&
      !localPersonalConstraints.excludeIds &&
      !localPersonalConstraints.includeIds
    ) {
      isFirstMountRef.current = false;
      return;
    }
    isFirstMountRef.current = false;

    // Short-circuit empty favorites/watchlist locally without spurious request
    if (
      localPersonalConstraints.includeIds &&
      localPersonalConstraints.includeIds.length === 0
    ) {
      queueMicrotask(() => {
        setRawMovies([]);
        setMeta({ page: 1, limit: 24, total: 0, totalPages: 1 });
        setLoading(false);
      });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    queueMicrotask(() => {
      if (!signal.aborted) setLoading(true);
    });

    (async () => {
      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: filters.q,
            feed: filters.feed,
            source: filters.source === "historical" ? "historical" : "hybrid",
            genres: filters.genres,
            genreMode: filters.genreMode,
            minYear: filters.minYear,
            maxYear: filters.maxYear,
            minRating: filters.minRating,
            minVotes: filters.minVotes,
            sort: filters.sort,
            page: filters.page,
            limit: 24,
            excludeIds: localPersonalConstraints.excludeIds,
            includeIds: localPersonalConstraints.includeIds,
          }),
          signal,
        });
        if (!res.ok || signal.aborted) return;

        const data = (await res.json()) as PaginatedMoviesResult & {
          cards?: TmdbCardEnrichment[];
          source?: string;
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
        setRawMovies(base);
        setMeta({
          page: data.page,
          limit: data.limit,
          total: data.total,
          totalPages: data.totalPages,
          source: data.source,
        });
        setLoading(false);

        const missingIds = base
          .filter((m) => !cardById.has(m.movieId))
          .map((m) => m.movieId);
        if (missingIds.length > 0) {
          void requestEnrichment(missingIds);
        }
      } catch {
        if (!signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [filters, localPersonalConstraints]);

  const updateFilters = useCallback(
    (updater: (prev: DiscoverFilterState) => DiscoverFilterState) => {
      setFilters((prev) => ({
        ...updater(prev),
        page: 1,
      }));
    },
    []
  );

  const handleToggleGenre = useCallback(
    (genre: string) => {
      updateFilters((prev) => {
        const exists = prev.genres.includes(genre);
        const nextGenres = exists
          ? prev.genres.filter((g) => g !== genre)
          : [...prev.genres, genre];
        return { ...prev, genres: nextGenres };
      });
    },
    [updateFilters]
  );

  const handleResetFilters = useCallback(() => {
    setSearchDraft("");
    setHideRated(false);
    setExcludeWatchlist(false);
    setCollectionScope("all");
    setFilters({
      q: "",
      feed: undefined,
      source: undefined,
      genres: [],
      genreMode: "any",
      minYear: undefined,
      maxYear: undefined,
      minRating: undefined,
      minVotes: undefined,
      sort: "popular",
      page: 1,
    });
  }, []);

  const handleSurpriseMe = useCallback(async () => {
    if (loadingSurprise) return;
    setLoadingSurprise(true);
    setSurpriseNotice(null);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: filters.q,
          feed: filters.feed,
          source: filters.source === "historical" ? "historical" : "hybrid",
          genres: filters.genres,
          genreMode: filters.genreMode,
          minYear: filters.minYear,
          maxYear: filters.maxYear,
          minRating: filters.minRating,
          minVotes: filters.minVotes,
          excludeIds: localPersonalConstraints.excludeIds,
          includeIds: localPersonalConstraints.includeIds,
          surprise: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          movie: MovieRecord | null;
          totalMatching: number;
        };
        if (data.movie) {
          const pickedDisplay = mergeMovieWithCard(data.movie, null);
          void requestEnrichment([pickedDisplay.movieId]);
          setQuickViewMovie(pickedDisplay);
          setSurpriseNotice(
            `Random catalogue pick from ${data.totalMatching.toLocaleString("en-US")} matching films`
          );
        } else {
          setSurpriseNotice("No matching films available for Surprise Me.");
        }
      }
    } catch {
      setSurpriseNotice("Unable to select a random movie right now.");
    } finally {
      setLoadingSurprise(false);
    }
  }, [filters, loadingSurprise, localPersonalConstraints]);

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

  // Build active filter chips
  const activeChips: Array<{ id: string; label: string; onClear: () => void }> =
    [];
  if (filters.feed) {
    const feedLabel =
      DISCOVERY_FEEDS.find((f) => f.id === filters.feed)?.label ?? filters.feed;
    activeChips.push({
      id: "feed",
      label: `Feed: ${feedLabel}`,
      onClear: () => updateFilters((p) => ({ ...p, feed: undefined })),
    });
  } else if (filters.source === "historical") {
    activeChips.push({
      id: "source",
      label: "Historical Archive (9,742)",
      onClear: () => updateFilters((p) => ({ ...p, source: undefined })),
    });
  }
  if (filters.q) {
    activeChips.push({
      id: "q",
      label: `Search: "${filters.q}"`,
      onClear: () => {
        setSearchDraft("");
        updateFilters((p) => ({ ...p, q: "" }));
      },
    });
  }
  for (const g of filters.genres) {
    activeChips.push({
      id: `genre-${g}`,
      label: g,
      onClear: () => handleToggleGenre(g),
    });
  }
  if (filters.minYear !== undefined || filters.maxYear !== undefined) {
    activeChips.push({
      id: "years",
      label: `Years: ${filters.minYear ?? catalogBounds.minYear}–${
        filters.maxYear ?? catalogBounds.maxYear
      }`,
      onClear: () =>
        updateFilters((p) => ({ ...p, minYear: undefined, maxYear: undefined })),
    });
  }
  if (filters.minRating !== undefined && filters.minRating > 0) {
    activeChips.push({
      id: "minRating",
      label: `Min ${filters.minRating.toFixed(1)}★`,
      onClear: () => updateFilters((p) => ({ ...p, minRating: undefined })),
    });
  }
  if (filters.minVotes !== undefined && filters.minVotes > 0) {
    activeChips.push({
      id: "minVotes",
      label: `${filters.minVotes}+ votes`,
      onClear: () => updateFilters((p) => ({ ...p, minVotes: undefined })),
    });
  }
  if (hideRated) {
    activeChips.push({
      id: "hideRated",
      label: "Hide rated",
      onClear: () => setHideRated(false),
    });
  }
  if (excludeWatchlist) {
    activeChips.push({
      id: "excludeWatchlist",
      label: "Exclude watchlist",
      onClear: () => setExcludeWatchlist(false),
    });
  }
  if (collectionScope !== "all") {
    activeChips.push({
      id: "scope",
      label:
        collectionScope === "favorites" ? "Favourites only" : "Watchlist only",
      onClear: () => setCollectionScope("all"),
    });
  }

  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endIndex = Math.min(meta.total, meta.page * meta.limit);

  const filterControlsBody = (
    <div className="space-y-6">
      {/* Genres */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Genres
          </h2>
          {filters.genres.length > 1 ? (
            <div
              role="group"
              aria-label="Genre match mode"
              className="inline-flex rounded-lg bg-[#08090D] p-0.5 text-[11px]"
            >
              {(["any", "all"] as GenreMatchMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateFilters((p) => ({ ...p, genreMode: mode }))}
                  className={`rounded-md px-2 py-0.5 font-medium transition ${
                    filters.genreMode === mode
                      ? "bg-[#7C3AED] text-white"
                      : "text-[#A1A1AA] hover:text-white"
                  }`}
                >
                  Match {mode}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {catalogBounds.genres.map((genre) => {
            const active = filters.genres.includes(genre);
            return (
              <button
                key={genre}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleGenre(genre)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                  active
                    ? "bg-[#7C3AED] text-white"
                    : "bg-[#171820] text-[#A1A1AA] ring-1 ring-white/8 hover:bg-white/10 hover:text-white"
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>
      </div>

      {/* Release Year */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
          Release Year ({catalogBounds.minYear}–{catalogBounds.maxYear})
        </h2>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[11px] text-[#A1A1AA]">
            <span>From</span>
            <input
              type="number"
              min={catalogBounds.minYear}
              max={filters.maxYear ?? catalogBounds.maxYear}
              value={filters.minYear ?? ""}
              placeholder={String(catalogBounds.minYear)}
              aria-label="Minimum release year"
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) {
                  updateFilters((p) => ({ ...p, minYear: undefined }));
                  return;
                }
                const yr = Number(raw);
                if (
                  Number.isInteger(yr) &&
                  yr >= catalogBounds.minYear &&
                  yr <= catalogBounds.maxYear
                ) {
                  updateFilters((p) => ({ ...p, minYear: yr }));
                }
              }}
              className="w-full rounded-lg bg-[#171820] px-2.5 py-1.5 text-xs text-[#F8FAFC] ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </label>

          <label className="space-y-1 text-[11px] text-[#A1A1AA]">
            <span>To</span>
            <input
              type="number"
              min={filters.minYear ?? catalogBounds.minYear}
              max={catalogBounds.maxYear}
              value={filters.maxYear ?? ""}
              placeholder={String(catalogBounds.maxYear)}
              aria-label="Maximum release year"
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) {
                  updateFilters((p) => ({ ...p, maxYear: undefined }));
                  return;
                }
                const yr = Number(raw);
                if (
                  Number.isInteger(yr) &&
                  yr >= catalogBounds.minYear &&
                  yr <= catalogBounds.maxYear
                ) {
                  updateFilters((p) => ({ ...p, maxYear: yr }));
                }
              }}
              className="w-full rounded-lg bg-[#171820] px-2.5 py-1.5 text-xs text-[#F8FAFC] ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {DECADES.map((d) => {
            const clampedMin =
              d.min !== undefined
                ? Math.max(catalogBounds.minYear, d.min)
                : undefined;
            const clampedMax =
              d.max !== undefined
                ? Math.min(catalogBounds.maxYear, d.max)
                : undefined;
            const active =
              filters.minYear === clampedMin && filters.maxYear === clampedMax;
            return (
              <button
                key={d.label}
                type="button"
                onClick={() =>
                  updateFilters((p) => ({
                    ...p,
                    minYear: active ? undefined : clampedMin,
                    maxYear: active ? undefined : clampedMax,
                  }))
                }
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                    : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* MovieLens Community Rating & Votes */}
      <div className="space-y-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Community Rating
          </h2>
          <p className="text-[11px] text-[#A1A1AA]/80">
            MovieLens 0.5 – 5.0★ scale
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[undefined, 3.0, 3.5, 4.0, 4.5].map((val) => {
            const active = filters.minRating === val;
            return (
              <button
                key={String(val ?? "any")}
                type="button"
                onClick={() => updateFilters((p) => ({ ...p, minRating: val }))}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-[#FBBF24]/20 text-[#FBBF24] ring-1 ring-[#FBBF24]/40"
                    : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                }`}
              >
                {val === undefined ? "Any" : `${val.toFixed(1)}★+`}
              </button>
            );
          })}
        </div>

        <label className="block space-y-1 text-xs text-[#A1A1AA]">
          <span className="text-[11px]">Minimum Votes</span>
          <select
            value={filters.minVotes ?? ""}
            aria-label="Minimum vote count"
            onChange={(e) => {
              const v = e.target.value ? Number(e.target.value) : undefined;
              updateFilters((p) => ({ ...p, minVotes: v }));
            }}
            className="w-full rounded-lg bg-[#171820] px-2.5 py-2 text-xs text-[#F8FAFC] ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          >
            <option value="">Any vote count</option>
            <option value="10">10+ ratings</option>
            <option value="25">25+ ratings</option>
            <option value="50">50+ ratings</option>
            <option value="100">100+ ratings</option>
          </select>
        </label>
      </div>

      {/* Personal Library Filters (Client-only) */}
      <div className="space-y-2.5 border-t border-white/8 pt-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
          Your Library (Private)
        </h2>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#E4E4E7]">
          <input
            type="checkbox"
            checked={hideRated}
            onChange={(e) => setHideRated(e.target.checked)}
            className="h-4 w-4 rounded accent-[#8B5CF6]"
          />
          <span>Hide already-rated ({Object.keys(ratings).length})</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#E4E4E7]">
          <input
            type="checkbox"
            checked={excludeWatchlist}
            onChange={(e) => setExcludeWatchlist(e.target.checked)}
            className="h-4 w-4 rounded accent-[#8B5CF6]"
          />
          <span>Exclude Watchlist ({watchlist.length})</span>
        </label>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {(
            [
              { id: "all", label: "All Movies" },
              { id: "favorites", label: `Favourites (${favorites.length})` },
              { id: "watchlist", label: `Watchlist (${watchlist.length})` },
            ] as const
          ).map((scope) => (
            <button
              key={scope.id}
              type="button"
              onClick={() => setCollectionScope(scope.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                collectionScope === scope.id
                  ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                  : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10"
              }`}
            >
              {scope.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection={watchlistOpen ? "watchlist" : "discover"}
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

      <main className="mx-auto max-w-[1440px] space-y-8 px-4 pb-12 pt-24 sm:px-8 lg:px-12">
        {/* Top Heading & Search Bar */}
        <section className="space-y-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
                Classic &amp; Modern Global Cinema
              </p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
                Discover Movies
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleSurpriseMe}
                disabled={loadingSurprise || meta.total === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:bg-[#6D28D9] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-white"
              >
                <Shuffle className="h-4 w-4" aria-hidden="true" />
                <span>{loadingSurprise ? "Picking..." : "Surprise Me"}</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                aria-expanded={mobileFiltersOpen}
                className="inline-flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-2.5 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10 lg:hidden"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>Filters</span>
              </button>
            </div>
          </div>

          {surpriseNotice ? (
            <p className="text-xs text-[#22D3EE]">{surpriseNotice}</p>
          ) : null}

          {/* Classic + Modern Discovery Feeds */}
          <div
            role="group"
            aria-label="Discovery feeds"
            className="flex flex-wrap items-center gap-2"
          >
            {DISCOVERY_FEEDS.map((item) => {
              const active =
                item.id === "all"
                  ? !filters.feed && filters.source !== "historical"
                  : item.id === "historical"
                    ? !filters.feed && filters.source === "historical"
                    : filters.feed === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    updateFilters((p) => {
                      if (item.id === "all") {
                        return { ...p, feed: undefined, source: undefined };
                      }
                      if (item.id === "historical") {
                        return { ...p, feed: undefined, source: "historical" };
                      }
                      return {
                        ...p,
                        feed: item.id,
                        source: undefined,
                        q: "",
                      };
                    })
                  }
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                    active
                      ? "bg-[#7C3AED] text-white shadow-md shadow-[#8B5CF6]/25"
                      : "bg-[#101117] text-[#A1A1AA] ring-1 ring-white/10 hover:bg-[#171820] hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Integrated Search Field + Recent Searches */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 rounded-2xl bg-[#101117] px-4 py-3 ring-1 ring-white/12 focus-within:ring-2 focus-within:ring-[#8B5CF6]">
              <Search
                className="h-5 w-5 shrink-0 text-[#A1A1AA]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search titles, accents (Amelie), partial words, or title + year (Inception 2010)..."
                aria-label="Search Discover catalogue"
                className="w-full bg-transparent text-sm text-[#F8FAFC] placeholder-[#A1A1AA]/70 focus:outline-none sm:text-base"
              />
              {loading ? (
                <Loader2
                  className="h-4 w-4 shrink-0 animate-spin text-[#8B5CF6]"
                  aria-label="Loading search results"
                />
              ) : null}
              {searchDraft ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft("");
                    updateFilters((p) => ({ ...p, q: "" }));
                  }}
                  aria-label="Clear search"
                  className="rounded-lg bg-white/8 px-2.5 py-1 text-xs font-medium text-[#A1A1AA] transition hover:bg-white/15 hover:text-white"
                >
                  Clear
                </button>
              ) : null}
            </div>

            {recentSearches.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#A1A1AA]">Recent:</span>
                {recentSearches.slice(0, 6).map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setSearchDraft(term)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#171820] px-2.5 py-1 text-[#E4E4E7] ring-1 ring-white/8 transition hover:bg-white/10"
                  >
                    <Clock className="h-3 w-3 text-[#A1A1AA]" aria-hidden="true" />
                    <span>{term}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setRecentSearches(clearRecentSearches())}
                  className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-white"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Clear recent</span>
                </button>
              </div>
            ) : null}
          </div>
        </section>

        {/* Collapsible Mobile Filters Drawer */}
        {mobileFiltersOpen ? (
          <div className="rounded-2xl bg-[#101117] p-5 ring-1 ring-white/12 lg:hidden">
            {filterControlsBody}
          </div>
        ) : null}

        {/* Main Content Grid + Desktop Sidebar */}
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <aside
            aria-label="Filter controls"
            className="hidden w-72 shrink-0 rounded-2xl bg-[#101117] p-5 ring-1 ring-white/10 lg:block"
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Filter className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                Filters
              </span>
              {activeChips.length > 0 ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs text-[#22D3EE] hover:text-white"
                >
                  Clear All
                </button>
              ) : null}
            </div>
            {filterControlsBody}
          </aside>

          <div className="min-w-0 flex-1 space-y-5">
            {/* Result Count, Active Chips & Sort */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#101117] px-4 py-3 ring-1 ring-white/8">
              <p className="text-sm text-[#A1A1AA]">
                {meta.source === "hybrid_browse" ? (
                  <>
                    Showing{" "}
                    <span className="font-semibold text-[#F8FAFC]">
                      {startIndex.toLocaleString("en-US")}–
                      {endIndex.toLocaleString("en-US")}
                    </span>{" "}
                    blended classic &amp; modern films · Page{" "}
                    <span className="font-semibold text-[#F8FAFC]">
                      {meta.page}
                    </span>
                  </>
                ) : (
                  <>
                    Showing{" "}
                    <span className="font-semibold text-[#F8FAFC]">
                      {startIndex.toLocaleString("en-US")}–
                      {endIndex.toLocaleString("en-US")}
                    </span>{" "}
                    of{" "}
                    <span className="font-semibold text-[#F8FAFC]">
                      {meta.total.toLocaleString("en-US")}
                    </span>{" "}
                    {meta.source === "historical" || meta.source === "local"
                      ? "historical archive films"
                      : "matching films"}
                  </>
                )}
              </p>

              <label className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <span>Sort by</span>
                <select
                  value={filters.sort}
                  aria-label="Sort results"
                  onChange={(e) =>
                    updateFilters((p) => ({
                      ...p,
                      sort: e.target.value as MovieSortOption,
                    }))
                  }
                  className="rounded-lg bg-[#171820] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                >
                  {SORT_LABELS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Active Filter Chips */}
            {activeChips.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {activeChips.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={chip.onClear}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#8B5CF6]/18 px-3 py-1 text-xs font-medium text-[#E9D5FF] ring-1 ring-[#8B5CF6]/35 transition hover:bg-[#8B5CF6]/30"
                  >
                    <span>{chip.label}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              </div>
            ) : null}

            {/* Movie Grid */}
            {loading && resolvedMovies.length === 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
                  />
                ))}
              </div>
            ) : resolvedMovies.length === 0 ? (
              <div className="rounded-2xl bg-[#101117] px-6 py-16 text-center ring-1 ring-white/8">
                <p className="text-base font-semibold text-[#F8FAFC]">
                  No films matched those filters
                </p>
                <p className="mt-1.5 text-sm text-[#A1A1AA]">
                  Try broadening your release year window, switching genre match mode,
                  or clearing some filters.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#7C3AED]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              </div>
            ) : (
              <div
                className={`grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 ${
                  loading ? "opacity-75 transition-opacity" : ""
                }`}
              >
                {resolvedMovies.map((movie, idx) => (
                  <MovieCard
                    key={movie.movieId}
                    movie={movie}
                    enrichmentStatus={statusById[movie.movieId]}
                    inWatchlist={isInWatchlist(movie.movieId)}
                    onQuickView={(m) => setQuickViewMovie(m)}
                    onToggleWatchlist={toggleWatchlist}
                    onPlayTrailer={handlePlayCardTrailer}
                    priority={idx < 6}
                  />
                ))}
              </div>
            )}

            {/* Pagination Controls */}
            {meta.totalPages > 1 ? (
              <nav
                aria-label="Catalogue pagination"
                className="flex flex-wrap items-center justify-between gap-4 border-t border-white/8 pt-6"
              >
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() =>
                    setFilters((p) => ({
                      ...p,
                      page: Math.max(1, p.page - 1),
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-4 py-2 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>

                <span className="text-xs font-medium text-[#A1A1AA] sm:text-sm">
                  Page{" "}
                  <span className="text-[#F8FAFC]">{meta.page}</span> of{" "}
                  <span className="text-[#F8FAFC]">
                    {meta.totalPages.toLocaleString("en-US")}
                  </span>
                </span>

                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() =>
                    setFilters((p) => ({
                      ...p,
                      page: Math.min(meta.totalPages, p.page + 1),
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-4 py-2 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            ) : null}
          </div>
        </div>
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
