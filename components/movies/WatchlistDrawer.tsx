"use client";

import { Bookmark, Heart, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { DisplayMovie } from "@/components/home/types";
import { MoviePoster } from "@/components/media/MoviePoster";
import { useUserPreferences } from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";

interface WatchlistDrawerProps {
  isOpen: boolean;
  initialTab?: "watchlist" | "favorites";
  onClose: () => void;
  movies: DisplayMovie[];
  onRemove: (movie: DisplayMovie) => void;
  onClearAll: () => void;
}

export function WatchlistDrawer({
  isOpen,
  initialTab = "watchlist",
  onClose,
  movies,
  onRemove,
  onClearAll,
}: WatchlistDrawerProps) {
  const { favorites, toggleFavorite, hydrated, cloudSyncing } =
    useUserPreferences();
  const [tab, setTab] = useState<"watchlist" | "favorites">(initialTab);

  useEffect(() => {
    if (isOpen) {
      queueMicrotask(() => setTab(initialTab));
    }
  }, [initialTab, isOpen]);

  const activeMovies = tab === "favorites" ? favorites : movies;
  const { resolvedMovies, statusById } = useEnrichedMovies(activeMovies);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);

    if (activeMovies.length > 0) {
      void requestEnrichment(activeMovies.map((m) => m.movieId));
    }

    return () => window.removeEventListener("keydown", handleKey);
  }, [activeMovies, isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tab === "favorites" ? "Your Favourites" : "Your Watchlist"}
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-[#101117] shadow-2xl ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("watchlist")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "watchlist"
                  ? "bg-[#8B5CF6]/20 text-[#C4B5FD] ring-1 ring-[#8B5CF6]/40"
                  : "text-[#A1A1AA] hover:bg-white/5 hover:text-[#F8FAFC]"
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Watchlist ({movies.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("favorites")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "favorites"
                  ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40"
                  : "text-[#A1A1AA] hover:bg-white/5 hover:text-[#F8FAFC]"
              }`}
            >
              <Heart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Favourites ({favorites.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {tab === "watchlist" && resolvedMovies.length > 0 ? (
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-lg px-2.5 py-1.5 text-xs text-[#A1A1AA] transition hover:bg-white/5 hover:text-[#F8FAFC]"
              >
                Clear
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close library drawer"
              className="rounded-lg bg-[#171820] p-2 text-[#A1A1AA] transition hover:bg-white/10 hover:text-[#F8FAFC]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {!hydrated || (cloudSyncing && resolvedMovies.length === 0) ? (
            <div className="space-y-3" aria-label="Loading library">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-xl bg-[#171820]"
                />
              ))}
            </div>
          ) : resolvedMovies.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              {tab === "favorites" ? (
                <Heart
                  className="mb-3 h-10 w-10 text-[#A1A1AA]/40"
                  aria-hidden="true"
                />
              ) : (
                <Bookmark
                  className="mb-3 h-10 w-10 text-[#A1A1AA]/40"
                  aria-hidden="true"
                />
              )}
              <p className="text-sm font-medium text-[#F8FAFC]">
                {tab === "favorites"
                  ? "No favourite films yet"
                  : "Your watchlist is empty"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#A1A1AA]">
                {tab === "favorites"
                  ? "Mark films as favourites from any movie details page to find them here."
                  : "Save movies from any collection or quick-view modal to keep them handy for later."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {resolvedMovies.map((movie) => (
                <div
                  key={movie.movieId}
                  className="flex items-center gap-3.5 rounded-xl bg-[#171820] p-2.5 ring-1 ring-white/8"
                >
                  <Link
                    href={`/movie/${movie.movieId}`}
                    onClick={onClose}
                    className="w-14 shrink-0 focus:outline-none"
                  >
                    <MoviePoster
                      title={movie.cleanTitle}
                      posterPath={movie.posterPath}
                      year={movie.year}
                      size="w342"
                      enrichmentStatus={statusById[movie.movieId]}
                    />
                  </Link>

                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/movie/${movie.movieId}`}
                      onClick={onClose}
                      className="block w-full truncate text-left text-sm font-medium text-[#F8FAFC] hover:text-[#22D3EE]"
                    >
                      {movie.cleanTitle}
                    </Link>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      {movie.year ?? "—"} · {movie.genres.slice(0, 2).join(", ")}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      tab === "favorites"
                        ? toggleFavorite(movie)
                        : onRemove(movie)
                    }
                    aria-label={
                      tab === "favorites"
                        ? `Remove ${movie.cleanTitle} from favourites`
                        : `Remove ${movie.cleanTitle} from watchlist`
                    }
                    className="rounded-lg p-2 text-[#A1A1AA] transition hover:bg-white/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-white/10 px-6 py-3.5">
          <Link
            href="/library"
            onClick={onClose}
            className="flex w-full items-center justify-center rounded-xl bg-[#8B5CF6]/18 px-4 py-2.5 text-xs font-semibold text-[#C4B5FD] ring-1 ring-[#8B5CF6]/35 transition hover:bg-[#8B5CF6]/28"
          >
            Open Full My Library
          </Link>
        </div>
      </div>
    </div>
  );
}
