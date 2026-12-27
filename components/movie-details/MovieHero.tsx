"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Heart,
  Play,
  Share2,
  Star,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import type { DisplayMovie } from "@/components/home/types";
import { MovieBackdrop } from "@/components/media/MovieBackdrop";
import { MoviePoster } from "@/components/media/MoviePoster";
import { StarRatingInput } from "@/components/ui/StarRatingInput";
import { isTmdbCanonicalId } from "@/lib/tmdb/identity";
import type { TmdbAvailabilityStatus, TmdbMovieEnrichment, TmdbTrailer } from "@/types";

interface MovieHeroProps {
  movie: DisplayMovie;
  tmdb: TmdbMovieEnrichment | null;
  tmdbStatus: TmdbAvailabilityStatus;
  director: string | null;
  primaryTrailer: TmdbTrailer | null;
  inWatchlist: boolean;
  isFavorited: boolean;
  userRating: number | undefined;
  backHref?: string;
  backLabel?: string;
  onWatchTrailer: () => void;
  onToggleWatchlist: () => void;
  onToggleFavorite: () => void;
  onShare: () => void;
  onRate: (rating: number) => void;
  onRemoveRating: () => void;
}

function formatLanguageName(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "language" });
    return dn.of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

export function MovieHero({
  movie,
  tmdb,
  tmdbStatus,
  director,
  primaryTrailer,
  inWatchlist,
  isFavorited,
  userRating,
  backHref = "/",
  backLabel = "Back to Home",
  onWatchTrailer,
  onToggleWatchlist,
  onToggleFavorite,
  onShare,
  onRate,
  onRemoveRating,
}: MovieHeroProps) {
  const prefersReducedMotion = useReducedMotion();

  const title = tmdb?.title || movie.cleanTitle;
  const originalTitle =
    tmdb?.originalTitle && tmdb.originalTitle !== title
      ? tmdb.originalTitle
      : null;
  const backdropPath = tmdb?.backdropPath ?? movie.backdropPath;
  const posterPath = tmdb?.posterPath ?? movie.posterPath;
  const runtime = tmdb?.runtime ?? movie.runtime;
  const genres =
    tmdb?.genres && tmdb.genres.length > 0 ? tmdb.genres : movie.genres;
  const overview = tmdb?.overview ?? movie.overview;
  const tagline = tmdb?.tagline ?? null;
  const tmdbRating = tmdb?.tmdbRating ?? movie.tmdbRating;
  const tmdbVoteCount = tmdb?.tmdbVoteCount ?? 0;
  const originalLang = formatLanguageName(tmdb?.originalLanguage);

  return (
    <section
      aria-label={`${title} overview`}
      className="relative w-full overflow-hidden bg-[#08090D]"
    >
      {/* Full-Width Backdrop */}
      <div className="absolute inset-0 h-[520px] sm:h-[600px] lg:h-[680px]">
        <MovieBackdrop
          title={title}
          backdropPath={backdropPath}
          priority
          eager
          className="h-full w-full rounded-none opacity-65"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#08090D] via-[#08090D]/80 to-[#08090D]/30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090D] via-[#08090D]/55 to-transparent"
        />
      </div>

      {/* Content Container */}
      <div className="relative z-10 mx-auto max-w-[1440px] px-4 pb-10 pt-24 sm:px-8 sm:pt-28 lg:px-12 lg:pb-14 lg:pt-32">
        <div className="mb-6">
          <Link
            href={backHref}
            className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/18 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        </div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: "easeOut" }}
          className="flex flex-col gap-7 md:flex-row md:items-end lg:gap-10"
        >
          {/* Left Portrait Poster */}
          <div className="mx-auto w-44 shrink-0 shadow-[0_24px_48px_rgba(0,0,0,0.7)] sm:w-52 md:mx-0 md:w-60 lg:w-64">
            <MoviePoster
              title={title}
              posterPath={posterPath}
              year={movie.year}
              size="w780"
              priority
              enrichmentStatus={
                tmdbStatus === "missing_tmdb_id" || tmdbStatus === "not_found"
                  ? tmdbStatus
                  : posterPath
                    ? "ok"
                    : tmdbStatus === "unavailable"
                      ? "unavailable"
                      : "idle"
              }
              sizes="(max-width: 640px) 176px, (max-width: 1024px) 240px, 256px"
              className="ring-1 ring-white/15"
            />
          </div>

          {/* Right Movie Metadata & Actions */}
          <div className="flex-1 space-y-5 text-center md:text-left">
            <div className="space-y-2">
              {tagline ? (
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#22D3EE] sm:text-sm">
                  {tagline}
                </p>
              ) : null}

              <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl lg:text-5xl">
                {title}
              </h1>

              {originalTitle ? (
                <p className="text-sm text-[#A1A1AA]">
                  Original title: <span className="text-[#E4E4E7]">{originalTitle}</span>
                </p>
              ) : null}
            </div>

            {/* Quick Facts Row */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-[#A1A1AA] md:justify-start">
              {movie.year ? (
                <span className="font-medium text-[#F8FAFC]">{movie.year}</span>
              ) : null}
              {runtime ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
                  {runtime} min
                </span>
              ) : null}
              {originalLang ? <span>{originalLang}</span> : null}
              {director ? (
                <span className="inline-flex items-center gap-1.5 text-[#F8FAFC]">
                  <UserCheck
                    className="h-4 w-4 text-[#22D3EE]"
                    aria-hidden="true"
                  />
                  <span>Directed by {director}</span>
                </span>
              ) : null}
            </div>

            {/* Clear Separation Between TMDB, MovieLens Community & User Ratings */}
            <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
              {tmdbRating !== null ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-[#171820]/90 px-3.5 py-1.5 text-xs ring-1 ring-white/12 backdrop-blur-md">
                  <Star
                    className="h-3.5 w-3.5 fill-[#FBBF24] text-[#FBBF24]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#F8FAFC]">
                    TMDB {tmdbRating.toFixed(1)} / 10
                  </span>
                  {tmdbVoteCount > 0 ? (
                    <span className="text-[#A1A1AA]">
                      ({tmdbVoteCount.toLocaleString("en-US")})
                    </span>
                  ) : null}
                </div>
              ) : null}

              {!isTmdbCanonicalId(movie.movieId) ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-[#171820]/90 px-3.5 py-1.5 text-xs ring-1 ring-white/12 backdrop-blur-md">
                  <span className="h-2 w-2 rounded-full bg-[#8B5CF6]" aria-hidden="true" />
                  <span className="font-semibold text-[#F8FAFC]">
                    MovieLens {movie.voteAverage.toFixed(1)} / 5
                  </span>
                  <span className="text-[#A1A1AA]">
                    ({movie.voteCount.toLocaleString("en-US")} ratings)
                  </span>
                </div>
              ) : null}

              {typeof userRating === "number" ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-[#22D3EE]/15 px-3.5 py-1.5 text-xs font-semibold text-[#22D3EE] ring-1 ring-[#22D3EE]/35">
                  <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Your Rating {userRating.toFixed(1)} / 5</span>
                </div>
              ) : null}
            </div>

            {/* Genres */}
            {genres.length > 0 ? (
              <div className="flex flex-wrap justify-center gap-2 md:justify-start">
                {genres.map((genre) => (
                  <span
                    key={genre}
                    className="rounded-full bg-white/8 px-3 py-1 text-xs font-medium text-[#E4E4E7]"
                  >
                    {genre}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Overview */}
            {overview ? (
              <p className="mx-auto max-w-3xl text-sm leading-relaxed text-[#E4E4E7] sm:text-base md:mx-0">
                {overview}
              </p>
            ) : tmdbStatus === "missing_tmdb_id" || tmdbStatus === "unavailable" ? (
              <p className="mx-auto max-w-2xl text-sm leading-relaxed text-[#A1A1AA] md:mx-0">
                Displaying MovieLens catalog information for {title}.{" "}
                {tmdbStatus === "missing_tmdb_id"
                  ? "This archive title does not currently have a linked TMDB profile."
                  : "Extended TMDB synopsis metadata is temporarily unavailable."}
              </p>
            ) : null}

            {/* Interactive Controls */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 md:justify-start">
              {primaryTrailer ? (
                <button
                  type="button"
                  onClick={onWatchTrailer}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:bg-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Watch Trailer</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={onToggleWatchlist}
                aria-pressed={inWatchlist}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium backdrop-blur-md transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                  inWatchlist
                    ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                    : "bg-white/12 text-[#F8FAFC] hover:bg-white/20"
                }`}
              >
                {inWatchlist ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{inWatchlist ? "In Watchlist" : "Add to Watchlist"}</span>
              </button>

              <button
                type="button"
                onClick={onToggleFavorite}
                aria-pressed={isFavorited}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium backdrop-blur-md transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                  isFavorited
                    ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40"
                    : "bg-white/12 text-[#F8FAFC] hover:bg-white/20"
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${isFavorited ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                <span>{isFavorited ? "Favourited" : "Add to Favourites"}</span>
              </button>

              <button
                type="button"
                onClick={onShare}
                aria-label={`Share ${title}`}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-white/12 px-4 py-2.5 text-sm font-medium text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>Share</span>
              </button>
            </div>

            {/* Personal Interactive Star Rating */}
            <div className="flex flex-col items-center gap-2 pt-2 sm:flex-row sm:justify-center md:justify-start">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Your Rating
              </span>
              <StarRatingInput
                movieTitle={title}
                value={userRating}
                onRate={onRate}
                onRemove={onRemoveRating}
              />
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
