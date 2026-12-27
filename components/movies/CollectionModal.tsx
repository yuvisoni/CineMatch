"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import type { DisplayMovie } from "@/components/home/types";
import { MovieCard } from "@/components/movies/MovieCard";
import {
  requestEnrichment,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";

interface CollectionModalProps {
  collection: {
    title: string;
    subtitle?: string;
    movies: DisplayMovie[];
  } | null;
  onClose: () => void;
  isInWatchlist: (movieId: number) => boolean;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onPlayTrailer: (movie: DisplayMovie) => void;
}

const EMPTY_MOVIES: DisplayMovie[] = [];

export function CollectionModal({
  collection,
  onClose,
  isInWatchlist,
  onQuickView,
  onToggleWatchlist,
  onPlayTrailer,
}: CollectionModalProps) {
  const rawMovies = collection?.movies ?? EMPTY_MOVIES;
  const { resolvedMovies, statusById } = useEnrichedMovies(rawMovies);

  useEffect(() => {
    if (!collection) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);

    if (collection.movies.length > 0) {
      void requestEnrichment(collection.movies.map((m) => m.movieId));
    }

    return () => window.removeEventListener("keydown", handleKey);
  }, [collection, onClose]);

  if (!collection) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={collection.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[#101117] shadow-2xl ring-1 ring-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              {collection.title}
            </h2>
            {collection.subtitle ? (
              <p className="text-xs text-[#A1A1AA]">{collection.subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close collection modal"
            className="rounded-lg bg-[#171820] p-2 text-[#A1A1AA] transition hover:bg-white/10 hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto p-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {resolvedMovies.map((movie) => (
              <MovieCard
                key={movie.movieId}
                movie={movie}
                enrichmentStatus={statusById[movie.movieId]}
                inWatchlist={isInWatchlist(movie.movieId)}
                onQuickView={(m) => {
                  onClose();
                  onQuickView(m);
                }}
                onToggleWatchlist={onToggleWatchlist}
                onPlayTrailer={onPlayTrailer}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
