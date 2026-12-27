"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { GenreDiscovery } from "@/components/home/GenreDiscovery";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { MovieRow } from "@/components/home/MovieRow";
import {
  mergeDisplayWithCard,
  mergeMovieWithCard,
  type DisplayMovie,
  type HeroSlideMovie,
  type MovieCollectionSpec,
} from "@/components/home/types";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { PersonalizationSection } from "@/components/recommendations/PersonalizationSection";
import {
  resetDeferredHomePayloadForNavigation,
  subscribeDeferredHomePayload,
} from "@/lib/home/deferred-home-stream";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  seedEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type { RecommendationItem, TmdbCardEnrichment, TmdbTrailer } from "@/types";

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
const CollectionModal = dynamic(
  () => import("@/components/movies/CollectionModal").then((m) => m.CollectionModal),
  { ssr: false }
);

interface CineMatchHomeClientProps {
  heroSlides: HeroSlideMovie[];
  collections: MovieCollectionSpec[];
  starterMovies: DisplayMovie[];
  genres: string[];
  initialGenreMovies: DisplayMovie[];
}

export function CineMatchHomeClient({
  heroSlides: initialHeroSlides,
  collections: initialCollections,
  starterMovies: initialStarterMovies,
  genres,
  initialGenreMovies: initialGenreList,
}: CineMatchHomeClientProps) {
  const router = useRouter();
  const [heroSlides, setHeroSlides] =
    useState<HeroSlideMovie[]>(initialHeroSlides);
  const [collections, setCollections] =
    useState<MovieCollectionSpec[]>(initialCollections);
  const [starterMovies, setStarterMovies] =
    useState<DisplayMovie[]>(initialStarterMovies);
  const [initialGenreMovies, setInitialGenreMovies] =
    useState<DisplayMovie[]>(initialGenreList);
  const [activeSection, setActiveSection] = useState<
    "home" | "discover" | "for-you" | "watchlist"
  >("home");

  const {
    hydrated,
    watchlist,
    ratings,
    contentWeight,
    isInWatchlist,
    toggleWatchlist,
    clearWatchlist,
    setRating,
    removeRating,
    setContentWeight,
    resetPreferences,
  } = useUserPreferences();

  const [recommendations, setRecommendations] = useState<DisplayMovie[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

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
  const [seeAllCollection, setSeeAllCollection] = useState<{
    title: string;
    subtitle?: string;
    movies: DisplayMovie[];
  } | null>(null);

  const isOverlayOpen = Boolean(
    quickViewMovie ||
      activeTrailer ||
      searchOpen ||
      watchlistOpen ||
      seeAllCollection
  );

  // Seed SSR-enriched movie metadata and subscribe to streamed deferred SSR collections
  useEffect(() => {
    seedEnrichedMovies([
      ...initialHeroSlides,
      ...initialCollections.flatMap((c) => c.movies),
      ...initialStarterMovies,
      ...initialGenreList,
    ]);

    const unsubscribe = subscribeDeferredHomePayload((payload) => {
      if (payload.heroSlides.length > 0) {
        setHeroSlides((prev) => {
          const seen = new Set(prev.map((s) => s.movieId));
          const extra = payload.heroSlides.filter((s) => !seen.has(s.movieId));
          return extra.length > 0 ? [...prev, ...extra] : prev;
        });
      }

      const cardMap = new Map<number, TmdbCardEnrichment>(
        payload.enrichedCards.map((c) => [c.movieId, c])
      );

      if (cardMap.size > 0) {
        seedEnrichedMovies([
          ...payload.heroSlides,
          ...payload.modernCollections.flatMap((c) => c.movies),
          ...payload.secondaryCollections.flatMap((c) => c.movies),
          ...initialStarterMovies.map((m) =>
            mergeDisplayWithCard(m, cardMap.get(m.movieId))
          ),
        ]);

        setStarterMovies((prev) =>
          prev.map((m) => mergeDisplayWithCard(m, cardMap.get(m.movieId)))
        );
        setInitialGenreMovies((prev) =>
          prev.map((m) => mergeDisplayWithCard(m, cardMap.get(m.movieId)))
        );
      }

      const extraCollections = [
        ...payload.modernCollections,
        ...payload.secondaryCollections,
      ];
      if (extraCollections.length > 0 || cardMap.size > 0) {
        setCollections((prev) => {
          const updatedPrimary = prev.map((col) => ({
            ...col,
            movies: col.movies.map((m) =>
              mergeDisplayWithCard(m, cardMap.get(m.movieId))
            ),
            preEnriched: col.id === "top-rated" ? true : col.preEnriched,
          }));
          const existingIds = new Set(updatedPrimary.map((c) => c.id));
          const appended = extraCollections.filter(
            (c) => !existingIds.has(c.id)
          );
          if (appended.length === 0) return updatedPrimary;
          const modern = appended.filter((c) =>
            ["trending-movies", "now-playing", "upcoming-movies"].includes(c.id)
          );
          const secondary = appended.filter(
            (c) =>
              !["trending-movies", "now-playing", "upcoming-movies"].includes(
                c.id
              )
          );
          return [...updatedPrimary, ...modern, ...secondary];
        });
      }
    });

    try {
      const savedScroll = window.sessionStorage.getItem("cinematch.homeScrollY");
      if (savedScroll) {
        const y = Number(savedScroll);
        window.sessionStorage.removeItem("cinematch.homeScrollY");
        if (Number.isFinite(y) && y > 0) {
          window.requestAnimationFrame(() => {
            window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
          });
        }
      }
      window.sessionStorage.setItem(
        "cinematch.lastContext",
        JSON.stringify({ label: "Back to Home", href: "/" })
      );
    } catch {
      // sessionStorage optional
    }

    const handleSaveScroll = () => {
      try {
        window.sessionStorage.setItem(
          "cinematch.homeScrollY",
          String(window.scrollY)
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", handleSaveScroll);
    return () => {
      unsubscribe();
      resetDeferredHomePayloadForNavigation();
      handleSaveScroll();
      window.removeEventListener("pagehide", handleSaveScroll);
    };
  }, [
    initialCollections,
    initialGenreList,
    initialHeroSlides,
    initialStarterMovies,
  ]);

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

  // Fetch genuine ML hybrid recommendations when user has >= 3 rated movies
  useEffect(() => {
    if (!hydrated) return;
    const count = Object.keys(ratings).length;
    if (count < 3) {
      queueMicrotask(() => {
        setRecommendations([]);
        setLoadingRecs(false);
      });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    queueMicrotask(() => {
      if (!signal.aborted) setLoadingRecs(true);
    });

    (async () => {
      try {
        const res = await fetch("/api/recommendations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "hybrid",
            ratings,
            contentWeight,
            topN: 16,
          }),
          signal,
        });
        if (!res.ok || signal.aborted) return;

        const data = (await res.json()) as { items: RecommendationItem[] };
        const baseRecs: DisplayMovie[] = data.items.map((item) => ({
          ...mergeMovieWithCard(item, null),
          similarityScore: item.similarityScore,
          predictedRating: item.predictedRating,
          hybridScore: item.hybridScore,
          reason: item.reason,
        }));
        setRecommendations(baseRecs);
        setLoadingRecs(false);

        if (baseRecs.length > 0) {
          void requestEnrichment(baseRecs.map((m) => m.movieId));
        }
      } catch {
        if (!signal.aborted) setLoadingRecs(false);
      }
    })();

    return () => controller.abort();
  }, [contentWeight, hydrated, ratings]);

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

  const handleNavigateSection = useCallback(
    (section: "home" | "discover" | "for-you") => {
      setActiveSection(section);
      const id = section === "home" ? "hero" : section;
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    []
  );

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection={watchlistOpen ? "watchlist" : activeSection}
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
        onNavigateSection={handleNavigateSection}
      />

      <HeroCarousel
        slides={heroSlides}
        isOverlayOpen={isOverlayOpen}
        isInWatchlist={isInWatchlist}
        onToggleWatchlist={toggleWatchlist}
        onQuickView={(movie) => setQuickViewMovie(movie)}
        onWatchTrailer={(title, trailer) => setActiveTrailer({ title, trailer })}
      />

      <main className="mx-auto max-w-[1440px] space-y-14 px-4 pt-10 sm:space-y-16 sm:px-8 sm:pt-12 lg:px-12">
        <PersonalizationSection
          starterMovies={starterMovies}
          ratings={ratings}
          contentWeight={contentWeight}
          recommendations={recommendations}
          loadingRecommendations={loadingRecs}
          onRateMovie={setRating}
          onRemoveRating={removeRating}
          onContentWeightChange={setContentWeight}
          onResetPreferences={resetPreferences}
          isInWatchlist={isInWatchlist}
          onQuickView={(m) => setQuickViewMovie(m)}
          onToggleWatchlist={toggleWatchlist}
          onPlayTrailer={handlePlayCardTrailer}
          onSeeAll={(title, subtitle, movies) =>
            setSeeAllCollection({ title, subtitle, movies })
          }
        />

        {collections.map((collection, idx) => (
          <MovieRow
            key={collection.id}
            id={collection.id}
            title={collection.title}
            subtitle={collection.subtitle}
            movies={collection.movies}
            preEnriched={collection.preEnriched}
            seeAllHref={collection.seeAllHref}
            isInWatchlist={isInWatchlist}
            onQuickView={(m) => setQuickViewMovie(m)}
            onToggleWatchlist={toggleWatchlist}
            onPlayTrailer={handlePlayCardTrailer}
            onSeeAll={(title, subtitle, movies) =>
              setSeeAllCollection({ title, subtitle, movies })
            }
            priorityFirstCards={idx === 0}
          />
        ))}

        <GenreDiscovery
          genres={genres}
          initialMovies={initialGenreMovies}
          isInWatchlist={isInWatchlist}
          onQuickView={(m) => setQuickViewMovie(m)}
          onToggleWatchlist={toggleWatchlist}
          onPlayTrailer={handlePlayCardTrailer}
        />
      </main>

      <Footer />

      {quickViewMovie ? (
        <QuickViewModal
          movie={quickViewMovie}
          onClose={() => setQuickViewMovie(null)}
          isInWatchlist={isInWatchlist}
          onToggleWatchlist={toggleWatchlist}
          onSelectMovie={(m) => setQuickViewMovie(m)}
          onPlayTrailer={(title, trailer) => setActiveTrailer({ title, trailer })}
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

      {seeAllCollection ? (
        <CollectionModal
          collection={seeAllCollection}
          onClose={() => setSeeAllCollection(null)}
          isInWatchlist={isInWatchlist}
          onQuickView={(m) => setQuickViewMovie(m)}
          onToggleWatchlist={toggleWatchlist}
          onPlayTrailer={handlePlayCardTrailer}
        />
      ) : null}
    </div>
  );
}
