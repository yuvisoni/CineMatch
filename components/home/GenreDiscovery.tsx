"use client";

import { useRef, useState } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { MovieCard } from "@/components/movies/MovieCard";
import {
  requestEnrichment,
  useEnrichedMovies,
  useViewportEnrichment,
} from "@/lib/tmdb/client-enrichment-store";
import type { MovieRecord } from "@/types";

interface GenreDiscoveryProps {
  genres: string[];
  initialMovies: DisplayMovie[];
  isInWatchlist: (movieId: number) => boolean;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onPlayTrailer: (movie: DisplayMovie) => void;
}

export function GenreDiscovery({
  genres,
  initialMovies,
  isInWatchlist,
  onQuickView,
  onToggleWatchlist,
  onPlayTrailer,
}: GenreDiscoveryProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const activeGenreRef = useRef<string>("All");
  const [selectedGenre, setSelectedGenre] = useState<string>("All");
  const [movies, setMovies] = useState<DisplayMovie[]>(initialMovies);
  const [loading, setLoading] = useState(false);

  const { resolvedMovies, statusById } = useEnrichedMovies(movies);
  useViewportEnrichment(sectionRef, initialMovies, selectedGenre === "All");

  const handleSelectGenre = async (genre: string) => {
    activeGenreRef.current = genre;
    setSelectedGenre(genre);

    if (genre === "All") {
      setMovies(initialMovies);
      setLoading(false);
      void requestEnrichment(initialMovies.map((m) => m.movieId));
      return;
    }

    setLoading(true);
    try {
      const url = `/api/movies?category=highest_rated&genre=${encodeURIComponent(genre)}&limit=12`;
      const res = await fetch(url);
      if (!res.ok || activeGenreRef.current !== genre) return;

      const data = (await res.json()) as { items: MovieRecord[] };
      const baseMovies = data.items.map((m) => mergeMovieWithCard(m, null));
      setMovies(baseMovies);
      setLoading(false);

      if (baseMovies.length > 0) {
        void requestEnrichment(baseMovies.map((m) => m.movieId));
      }
    } catch {
      if (activeGenreRef.current === genre) {
        setLoading(false);
      }
    }
  };

  const pillOptions = ["All", ...genres];

  return (
    <section id="discover" ref={sectionRef} className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl">
          Browse by Genre
        </h2>
        <p className="mt-0.5 text-xs text-[#A1A1AA] sm:text-sm">
          Explore top-rated films across the catalogue
        </p>
      </div>

      {/* Genre Pills */}
      <div
        role="tablist"
        aria-label="Filter movies by genre"
        className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {pillOptions.map((genre) => {
          const isActive = selectedGenre === genre;
          return (
            <button
              key={genre}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectGenre(genre)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] sm:text-sm ${
                isActive
                  ? "bg-[#7C3AED] text-white shadow-sm shadow-[#8B5CF6]/30"
                  : "bg-[#171820] text-[#A1A1AA] ring-1 ring-white/8 hover:bg-white/10 hover:text-[#F8FAFC]"
              }`}
            >
              {genre}
            </button>
          );
        })}
      </div>

      {/* Filtered Grid */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {resolvedMovies.map((movie) => (
            <MovieCard
              key={movie.movieId}
              movie={movie}
              enrichmentStatus={statusById[movie.movieId]}
              inWatchlist={isInWatchlist(movie.movieId)}
              onQuickView={onQuickView}
              onToggleWatchlist={onToggleWatchlist}
              onPlayTrailer={onPlayTrailer}
            />
          ))}
        </div>
      )}
    </section>
  );
}
