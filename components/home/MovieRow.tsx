"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import type { DisplayMovie } from "@/components/home/types";
import { MovieCard } from "@/components/movies/MovieCard";
import {
  useEnrichedMovies,
  useViewportEnrichment,
} from "@/lib/tmdb/client-enrichment-store";

interface MovieRowProps {
  id?: string;
  title: string;
  subtitle?: string;
  movies: DisplayMovie[];
  preEnriched?: boolean;
  isInWatchlist: (movieId: number) => boolean;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onPlayTrailer?: (movie: DisplayMovie) => void;
  seeAllHref?: string;
  onSeeAll?: (
    title: string,
    subtitle: string | undefined,
    movies: DisplayMovie[]
  ) => void;
  priorityFirstCards?: boolean;
}

export function MovieRow({
  id,
  title,
  subtitle,
  movies,
  preEnriched = false,
  isInWatchlist,
  onQuickView,
  onToggleWatchlist,
  onPlayTrailer,
  seeAllHref,
  onSeeAll,
  priorityFirstCards = false,
}: MovieRowProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const { resolvedMovies, statusById } = useEnrichedMovies(movies);
  useViewportEnrichment(sectionRef, movies, !preEnriched);

  const scrollTrack = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(280, Math.round(el.clientWidth * 0.82));
    el.scrollBy({
      left: direction * distance,
      behavior: "smooth",
    });
  };

  if (movies.length === 0) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      id={id}
      className="space-y-4"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-[#A1A1AA] sm:text-sm">
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {seeAllHref ? (
            <Link
              href={seeAllHref}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] transition hover:bg-white/5 hover:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            >
              See All
            </Link>
          ) : onSeeAll ? (
            <button
              type="button"
              onClick={() => onSeeAll(title, subtitle, resolvedMovies)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] transition hover:bg-white/5 hover:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            >
              See All
            </button>
          ) : null}

          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => scrollTrack(-1)}
              aria-label={`Scroll ${title} left`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#171820] text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollTrack(1)}
              aria-label={`Scroll ${title} right`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#171820] text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Scroll Container with safe padding so hover scale never clips */}
      <div
        ref={trackRef}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            scrollTrack(1);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            scrollTrack(-1);
          }
        }}
        aria-label={`${title} horizontal list`}
        className="scrollbar-none -mx-1.5 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-1.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/60 sm:gap-4"
      >
        {resolvedMovies.map((movie, idx) => (
          <div
            key={movie.movieId}
            className="w-[43%] shrink-0 snap-start sm:w-[23%] md:w-[22%] lg:w-[15.2%] xl:w-[13.5%]"
          >
            <MovieCard
              movie={movie}
              enrichmentStatus={
                statusById[movie.movieId] ??
                (!preEnriched && movie.tmdbId !== null ? "idle" : undefined)
              }
              inWatchlist={isInWatchlist(movie.movieId)}
              onQuickView={onQuickView}
              onToggleWatchlist={onToggleWatchlist}
              onPlayTrailer={onPlayTrailer}
              priority={priorityFirstCards && idx < 4}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
