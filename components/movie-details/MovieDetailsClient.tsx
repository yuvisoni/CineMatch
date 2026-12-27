"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { DisplayMovie } from "@/components/home/types";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { CastCrewSection } from "@/components/movie-details/CastCrewSection";
import { MediaGallerySection } from "@/components/movie-details/MediaGallerySection";
import { MovieHero } from "@/components/movie-details/MovieHero";
import { MovieInfoSection } from "@/components/movie-details/MovieInfoSection";
import { SimilarMoviesSection } from "@/components/movie-details/SimilarMoviesSection";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import { seedEnrichedMovies } from "@/lib/tmdb/client-enrichment-store";
import type {
  MovieRecord,
  TmdbAvailabilityStatus,
  TmdbCastMember,
  TmdbMovieCrew,
  TmdbMovieEnrichment,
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

interface MovieDetailsClientProps {
  movie: MovieRecord;
  displayMovie: DisplayMovie;
  tmdb: TmdbMovieEnrichment | null;
  tmdbStatus: TmdbAvailabilityStatus;
  director: string | null;
  crew: TmdbMovieCrew | null;
  cast: TmdbCastMember[];
  primaryTrailer: TmdbTrailer | null;
  trailers: TmdbTrailer[];
  similarMovies: DisplayMovie[];
}

export function MovieDetailsClient({
  movie,
  displayMovie,
  tmdb,
  tmdbStatus,
  director,
  crew,
  cast,
  primaryTrailer,
  trailers,
  similarMovies,
}: MovieDetailsClientProps) {
  const router = useRouter();
  const {
    watchlist,
    ratings,
    isInWatchlist,
    isFavorite,
    toggleWatchlist,
    toggleFavorite,
    clearWatchlist,
    setRating,
    removeRating,
  } = useUserPreferences();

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
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [backContext, setBackContext] = useState<{
    href: string;
    label: string;
  }>({ href: "/", label: "Back to Home" });

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem("cinematch.lastContext");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { href?: string; label?: string };
      if (
        typeof parsed.href === "string" &&
        parsed.href.startsWith("/") &&
        !parsed.href.startsWith("//") &&
        typeof parsed.label === "string" &&
        parsed.label.trim().length > 0
      ) {
        queueMicrotask(() => {
          setBackContext({
            href: parsed.href!,
            label: parsed.label!.trim(),
          });
        });
      }
    } catch {
      // fall back to default home link
    }
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    seedEnrichedMovies([displayMovie, ...similarMovies]);
  }, [displayMovie, similarMovies]);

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

  const title = tmdb?.title || movie.cleanTitle;
  const overviewSnippet = tmdb?.overview?.slice(0, 140) || "";

  const handleToggleWatchlistHero = useCallback(() => {
    toggleWatchlist(displayMovie);
  }, [displayMovie, toggleWatchlist]);

  const handleToggleFavoriteHero = useCallback(() => {
    toggleFavorite(displayMovie);
  }, [displayMovie, toggleFavorite]);

  const handleShare = useCallback(async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: `${title} — CineMatch`,
          text: overviewSnippet || `Explore ${title} on CineMatch`,
          url,
        });
        showToast("Shared link");
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
    }

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(url);
        showToast("Link copied to clipboard");
        return;
      }
    } catch {
      // fall through
    }
    showToast("Unable to copy link on this browser");
  }, [overviewSnippet, showToast, title]);

  const handlePlayCardTrailer = useCallback(async (cardMovie: DisplayMovie) => {
    try {
      const res = await fetch(`/api/movies/${cardMovie.movieId}/trailers`);
      if (res.ok) {
        const data = (await res.json()) as {
          primaryTrailer: TmdbTrailer | null;
        };
        if (data.primaryTrailer) {
          setActiveTrailer({
            title: cardMovie.cleanTitle,
            trailer: data.primaryTrailer,
          });
          return;
        }
      }
    } catch {
      // fall back to quick view
    }
    setQuickViewMovie(cardMovie);
  }, []);

  const handleNavigateSection = useCallback(
    (section: "home" | "discover" | "for-you") => {
      if (section === "home") router.push("/");
      else router.push(`/#${section}`);
    },
    [router]
  );

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection={watchlistOpen ? "watchlist" : undefined}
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

      <main>
        <MovieHero
          movie={displayMovie}
          tmdb={tmdb}
          tmdbStatus={tmdbStatus}
          director={director}
          primaryTrailer={primaryTrailer}
          inWatchlist={isInWatchlist(movie.movieId)}
          isFavorited={isFavorite(movie.movieId)}
          userRating={ratings[movie.movieId]}
          backHref={backContext.href}
          backLabel={backContext.label}
          onWatchTrailer={() => {
            if (primaryTrailer) {
              setActiveTrailer({ title, trailer: primaryTrailer });
            }
          }}
          onToggleWatchlist={handleToggleWatchlistHero}
          onToggleFavorite={handleToggleFavoriteHero}
          onShare={() => void handleShare()}
          onRate={(star) => {
            setRating(movie.movieId, star);
          }}
          onRemoveRating={() => {
            removeRating(movie.movieId);
          }}
        />

        <div className="mx-auto max-w-[1440px] space-y-14 px-4 pt-6 sm:space-y-16 sm:px-8 lg:px-12">
          <CastCrewSection cast={cast} crew={crew} director={director} />

          <MovieInfoSection movie={movie} tmdb={tmdb} />

          <MediaGallerySection
            movieId={movie.movieId}
            movieTitle={title}
            tmdbId={movie.tmdbId}
            primaryBackdropPath={tmdb?.backdropPath ?? null}
            trailers={trailers}
            onPlayTrailer={(trailer) => setActiveTrailer({ title, trailer })}
          />

          <SimilarMoviesSection
            sourceTitle={title}
            movies={similarMovies}
            isInWatchlist={isInWatchlist}
            onQuickView={(m) => setQuickViewMovie(m)}
            onToggleWatchlist={toggleWatchlist}
            onPlayTrailer={handlePlayCardTrailer}
          />
        </div>
      </main>

      <Footer />

      {/* Subtle Toast Notification */}
      {toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="movie-toast"
          className="fixed bottom-6 right-6 z-50 rounded-xl bg-[#171820]/95 px-4 py-3 text-sm font-medium text-[#F8FAFC] shadow-2xl ring-1 ring-[#8B5CF6]/40 backdrop-blur-md"
        >
          {toastMessage}
        </div>
      ) : null}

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
