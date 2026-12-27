"use client";

import { Bookmark, Check, Heart } from "lucide-react";
import type { DisplayMovie } from "@/components/home/types";
import { MovieCard } from "@/components/movies/MovieCard";
import { StarRatingInput } from "@/components/ui/StarRatingInput";
import type { LibraryMovieEntry } from "@/lib/library/library-utils";
import type { ClientEnrichmentStatus } from "@/lib/tmdb/client-enrichment-store";

interface LibraryMovieCardProps {
  entry: LibraryMovieEntry;
  enrichmentStatus?: ClientEnrichmentStatus;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onToggleFavorite: (movie: DisplayMovie) => void;
  onRateMovie: (movieId: number, rating: number) => void;
  onRemoveRating: (movieId: number) => void;
  onPlayTrailer?: (movie: DisplayMovie) => void;
}

export function LibraryMovieCard({
  entry,
  enrichmentStatus,
  onQuickView,
  onToggleWatchlist,
  onToggleFavorite,
  onRateMovie,
  onRemoveRating,
  onPlayTrailer,
}: LibraryMovieCardProps) {
  const { movie, inWatchlist, inFavorites, userRating } = entry;

  return (
    <div
      data-testid={`library-card-${movie.movieId}`}
      className="flex flex-col rounded-2xl bg-[#101117] p-2.5 ring-1 ring-white/8 transition hover:ring-white/15"
    >
      <div className="relative">
        <MovieCard
          movie={movie}
          enrichmentStatus={enrichmentStatus}
          inWatchlist={inWatchlist}
          onQuickView={onQuickView}
          onToggleWatchlist={onToggleWatchlist}
          onPlayTrailer={onPlayTrailer}
        />

        {inFavorites ? (
          <span
            aria-label="In favourites"
            className="pointer-events-none absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#08090D]/80 text-rose-400 backdrop-blur-md ring-1 ring-rose-400/40"
          >
            <Heart className="h-3.5 w-3.5 fill-rose-400" aria-hidden="true" />
          </span>
        ) : null}
      </div>

      {/* Inline library collection actions + half-star rating */}
      <div className="mt-2.5 space-y-2 border-t border-white/8 pt-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleWatchlist(movie)}
            aria-pressed={inWatchlist}
            aria-label={
              inWatchlist
                ? `Remove ${movie.cleanTitle} from watchlist`
                : `Add ${movie.cleanTitle} to watchlist`
            }
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
              inWatchlist
                ? "bg-[#22D3EE]/15 text-[#22D3EE] ring-1 ring-[#22D3EE]/35"
                : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-[#F8FAFC]"
            }`}
          >
            {inWatchlist ? (
              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{inWatchlist ? "Saved" : "Watchlist"}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(movie)}
            aria-pressed={inFavorites}
            aria-label={
              inFavorites
                ? `Remove ${movie.cleanTitle} from favourites`
                : `Add ${movie.cleanTitle} to favourites`
            }
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
              inFavorites
                ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/35"
                : "bg-[#171820] text-[#A1A1AA] hover:bg-white/10 hover:text-[#F8FAFC]"
            }`}
          >
            <Heart
              className={`h-3 w-3 shrink-0 ${inFavorites ? "fill-rose-400 text-rose-400" : ""}`}
              aria-hidden="true"
            />
            <span className="truncate">{inFavorites ? "Faved" : "Favourite"}</span>
          </button>
        </div>

        <div className="rounded-lg bg-[#171820]/80 px-2 py-1.5">
          <StarRatingInput
            movieTitle={movie.cleanTitle}
            value={userRating}
            onRate={(rating) => onRateMovie(movie.movieId, rating)}
            onRemove={() => onRemoveRating(movie.movieId)}
            compact
          />
        </div>
      </div>
    </div>
  );
}
