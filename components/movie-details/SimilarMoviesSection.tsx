"use client";

import { useRef } from "react";
import type { DisplayMovie } from "@/components/home/types";
import { MovieCard } from "@/components/movies/MovieCard";
import {
  useEnrichedMovies,
  useViewportEnrichment,
} from "@/lib/tmdb/client-enrichment-store";

interface SimilarMoviesSectionProps {
  sourceTitle: string;
  movies: DisplayMovie[];
  isInWatchlist: (movieId: number) => boolean;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onPlayTrailer: (movie: DisplayMovie) => void;
}

export function SimilarMoviesSection({
  sourceTitle,
  movies,
  isInWatchlist,
  onQuickView,
  onToggleWatchlist,
  onPlayTrailer,
}: SimilarMoviesSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const { resolvedMovies, statusById } = useEnrichedMovies(movies);
  useViewportEnrichment(sectionRef, movies, true);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="more-like-this-heading"
      className="space-y-5"
    >
      <div>
        <h2
          id="more-like-this-heading"
          className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
        >
          More Like This
        </h2>
        <p className="mt-1 text-xs text-[#A1A1AA] sm:text-sm">
          Content-similar films recommended from genres, themes, and tags matching{" "}
          {sourceTitle}.
        </p>
      </div>

      {resolvedMovies.length === 0 ? (
        <div className="rounded-2xl bg-[#101117] px-6 py-10 text-center text-sm text-[#A1A1AA]">
          No similar films were found in the catalog for this title.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {resolvedMovies.map((sim) => (
            <div key={sim.movieId} className="space-y-1.5">
              <MovieCard
                movie={sim}
                enrichmentStatus={statusById[sim.movieId]}
                inWatchlist={isInWatchlist(sim.movieId)}
                onQuickView={onQuickView}
                onToggleWatchlist={onToggleWatchlist}
                onPlayTrailer={onPlayTrailer}
              />
              {sim.reason ? (
                <p
                  title={sim.reason}
                  className="line-clamp-2 px-0.5 text-[11px] leading-snug text-[#A1A1AA]"
                >
                  {sim.reason}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
