"use client";

import { Bookmark, Check, Info, Play, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { DisplayMovie } from "@/components/home/types";
import { MoviePoster } from "@/components/media/MoviePoster";
import {
  retryEnrichMovie,
  type ClientEnrichmentStatus,
} from "@/lib/tmdb/client-enrichment-store";

interface MovieCardProps {
  movie: DisplayMovie;
  enrichmentStatus?: ClientEnrichmentStatus;
  inWatchlist: boolean;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onPlayTrailer?: (movie: DisplayMovie) => void;
  priority?: boolean;
}

export function MovieCard({
  movie,
  enrichmentStatus,
  inWatchlist,
  onQuickView,
  onToggleWatchlist,
  onPlayTrailer,
  priority = false,
}: MovieCardProps) {
  const [actionsMounted, setActionsMounted] = useState(false);

  const displayRating =
    movie.tmdbRating !== null
      ? movie.tmdbRating.toFixed(1)
      : movie.voteAverage > 0
        ? movie.voteAverage.toFixed(1)
        : null;

  const matchPercent =
    typeof movie.hybridScore === "number" && movie.hybridScore > 0
      ? Math.round(movie.hybridScore * 100)
      : null;

  return (
    <article
      onMouseEnter={() => {
        if (!actionsMounted) setActionsMounted(true);
      }}
      onFocusCapture={() => {
        if (!actionsMounted) setActionsMounted(true);
      }}
      className="group relative flex flex-col"
    >
      <div className="relative overflow-hidden rounded-xl bg-[#171820] shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-transform duration-300 ease-out will-change-transform group-hover:scale-[1.03] group-focus-within:scale-[1.03]">
        <Link
          href={`/movie/${movie.movieId}`}
          aria-label={`View full details for ${movie.cleanTitle}`}
          className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
        >
          <MoviePoster
            title={movie.cleanTitle}
            posterPath={movie.posterPath}
            year={movie.year}
            size="w342"
            priority={priority}
            enrichmentStatus={enrichmentStatus}
            onRetryEnrich={() => {
              void retryEnrichMovie(movie.movieId);
            }}
            sizes="(max-width: 640px) 44vw, (max-width: 1024px) 22vw, 210px"
          />
        </Link>

        {/* Genuine ML Match Score badge (only rendered when backend provides hybridScore) */}
        {matchPercent !== null ? (
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-[#08090D]/80 px-2.5 py-1 text-[11px] font-semibold text-[#22D3EE] backdrop-blur-md ring-1 ring-[#22D3EE]/35">
            {matchPercent}% Match
          </span>
        ) : null}

        {/* Hover / Focus Action Overlay (deferred until pointer/focus interaction to minimize initial DOM) */}
        {actionsMounted ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-[#08090D] via-[#08090D]/85 to-transparent p-3 pt-12 opacity-0 transition-opacity duration-200 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onQuickView(movie);
                }}
                aria-label={`Quick View — ${movie.cleanTitle}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#7C3AED] px-2.5 py-2 text-xs font-medium text-white transition hover:bg-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-white"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quick View</span>
              </button>

              {onPlayTrailer && movie.tmdbId !== null ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onPlayTrailer(movie);
                  }}
                  aria-label={`Play trailer for ${movie.cleanTitle}`}
                  title="Watch Trailer"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                </button>
              ) : null}

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleWatchlist(movie);
                }}
                aria-label={
                  inWatchlist
                    ? `Remove ${movie.cleanTitle} from watchlist`
                    : `Add ${movie.cleanTitle} to watchlist`
                }
                title={inWatchlist ? "In Watchlist" : "Add to Watchlist"}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg backdrop-blur-md transition focus:outline-none focus:ring-2 focus:ring-white ${
                  inWatchlist
                    ? "bg-[#22D3EE]/25 text-[#22D3EE] ring-1 ring-[#22D3EE]/50"
                    : "bg-white/15 text-[#F8FAFC] hover:bg-white/25"
                }`}
              >
                {inWatchlist ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Metadata below poster */}
      <div className="mt-2.5 space-y-1 px-0.5">
        <Link
          href={`/movie/${movie.movieId}`}
          className="line-clamp-2 min-h-[2.5rem] w-full text-left text-sm font-medium leading-snug text-[#F8FAFC] transition hover:text-[#22D3EE] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
          title={movie.cleanTitle}
        >
          {movie.cleanTitle}
        </Link>
        <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
          <span>{movie.year ?? "—"}</span>
          {displayRating ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#F8FAFC]">
              <Star
                className="h-3 w-3 fill-[#FBBF24] text-[#FBBF24]"
                aria-hidden="true"
              />
              {displayRating}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
