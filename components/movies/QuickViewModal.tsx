"use client";

import {
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Play,
  Star,
  UserCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { CastAvatar } from "@/components/media/CastAvatar";
import { MovieBackdrop } from "@/components/media/MovieBackdrop";
import { MoviePoster } from "@/components/media/MoviePoster";
import { StarRatingInput } from "@/components/ui/StarRatingInput";
import {
  ingestDetailsEnrichment,
  requestEnrichment,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type {
  RecommendationItem,
  TmdbAvailabilityStatus,
  TmdbCastMember,
  TmdbMovieEnrichment,
  TmdbTrailer,
} from "@/types";

interface QuickViewModalProps {
  movie: DisplayMovie | null;
  onClose: () => void;
  isInWatchlist: (movieId: number) => boolean;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onSelectMovie: (movie: DisplayMovie) => void;
  onPlayTrailer: (title: string, trailer: TmdbTrailer) => void;
  userRating: number | undefined;
  onRateMovie: (movieId: number, rating: number) => void;
  onRemoveRating?: (movieId: number) => void;
}

export function QuickViewModal({
  movie,
  onClose,
  isInWatchlist,
  onToggleWatchlist,
  onSelectMovie,
  onPlayTrailer,
  userRating,
  onRateMovie,
  onRemoveRating,
}: QuickViewModalProps) {
  const [details, setDetails] = useState<TmdbMovieEnrichment | null>(null);
  const [cast, setCast] = useState<TmdbCastMember[]>([]);
  const [director, setDirector] = useState<string | null>(null);
  const [primaryTrailer, setPrimaryTrailer] = useState<TmdbTrailer | null>(null);
  const [similarBase, setSimilarBase] = useState<DisplayMovie[]>([]);
  const [loading, setLoading] = useState(false);

  const {
    resolvedMovies: resolvedSimilar,
    statusById: similarStatusById,
  } = useEnrichedMovies(similarBase);

  useEffect(() => {
    if (!movie) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [movie, onClose]);

  useEffect(() => {
    if (!movie) return;
    const controller = new AbortController();
    const { signal } = controller;

    Promise.resolve().then(() => {
      if (!signal.aborted) {
        setLoading(true);
        setDetails(null);
        setCast([]);
        setDirector(null);
        setPrimaryTrailer(null);
        setSimilarBase([]);
      }
    });

    (async () => {
      try {
        const [detailsRes, castRes, trailersRes, similarRes] = await Promise.all([
          fetch(`/api/movies/${movie.movieId}/details`, { signal }),
          fetch(`/api/movies/${movie.movieId}/cast`, { signal }),
          fetch(`/api/movies/${movie.movieId}/trailers`, { signal }),
          fetch(`/api/movies/${movie.movieId}/similar?limit=8`, { signal }),
        ]);

        if (signal.aborted) return;

        if (detailsRes.ok) {
          const d = (await detailsRes.json()) as {
            tmdbStatus: TmdbAvailabilityStatus;
            tmdb: TmdbMovieEnrichment | null;
          };
          setDetails(d.tmdb);
          // Share Quick View enrichment back into the homepage card store
          ingestDetailsEnrichment(movie.movieId, d.tmdbStatus, d.tmdb);
        }

        if (castRes.ok) {
          const c = (await castRes.json()) as {
            director: string | null;
            cast: TmdbCastMember[];
          };
          setDirector(c.director);
          setCast(c.cast.slice(0, 8));
        }

        if (trailersRes.ok) {
          const t = (await trailersRes.json()) as {
            primaryTrailer: TmdbTrailer | null;
          };
          setPrimaryTrailer(t.primaryTrailer);
        }

        if (similarRes.ok) {
          const s = (await similarRes.json()) as {
            items: RecommendationItem[];
          };
          const initialSim = s.items.map((item) => ({
            ...mergeMovieWithCard(item, null),
            similarityScore: item.similarityScore,
            reason: item.reason,
          }));
          setSimilarBase(initialSim);

          if (initialSim.length > 0) {
            void requestEnrichment(initialSim.map((m) => m.movieId));
          }
        }
      } catch {
        // Abort or transient network failure; MovieLens info remains intact
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [movie]);

  if (!movie) return null;

  const title = details?.title ?? movie.cleanTitle;
  const posterPath = details?.posterPath ?? movie.posterPath;
  const backdropPath = details?.backdropPath ?? movie.backdropPath;
  const overview = details?.overview ?? movie.overview;
  const runtime = details?.runtime ?? movie.runtime;
  const genres =
    details?.genres && details.genres.length > 0 ? details.genres : movie.genres;
  const tmdbRating = details?.tmdbRating ?? movie.tmdbRating;
  const inWatchlist = isInWatchlist(movie.movieId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[#101117] shadow-2xl ring-1 ring-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-4 top-4 z-20 rounded-full bg-black/60 p-2 text-[#F8FAFC] backdrop-blur-md transition hover:bg-black/80 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Backdrop Header */}
        <div className="relative h-56 w-full overflow-hidden sm:h-72">
          <MovieBackdrop
            title={title}
            backdropPath={backdropPath}
            className="h-full w-full rounded-none"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#101117] via-[#101117]/45 to-transparent" />
        </div>

        {/* Main Body */}
        <div className="-mt-20 relative z-10 space-y-8 px-5 pb-8 sm:px-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div className="w-32 shrink-0 shadow-2xl sm:w-40">
              <MoviePoster
                title={title}
                posterPath={posterPath}
                year={movie.year}
                size="w500"
                enrichmentStatus={
                  loading && !posterPath ? "loading" : undefined
                }
              />
            </div>

            <div className="flex-1 space-y-3">
              <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
                {title}
              </h2>

              {details?.tagline ? (
                <p className="text-sm italic text-[#A1A1AA]">{details.tagline}</p>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#A1A1AA] sm:text-sm">
                {movie.year ? <span>{movie.year}</span> : null}
                {runtime ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {runtime} min
                  </span>
                ) : null}
                {director ? (
                  <span className="inline-flex items-center gap-1 text-[#F8FAFC]/90">
                    <UserCheck
                      className="h-3.5 w-3.5 text-[#22D3EE]"
                      aria-hidden="true"
                    />
                    {director}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                {tmdbRating !== null ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#171820] px-3 py-1 font-semibold text-[#F8FAFC] ring-1 ring-white/10">
                    <Star
                      className="h-3.5 w-3.5 fill-[#FBBF24] text-[#FBBF24]"
                      aria-hidden="true"
                    />
                    TMDB {tmdbRating.toFixed(1)} / 10
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#171820] px-3 py-1 font-medium text-[#A1A1AA] ring-1 ring-white/10">
                  Community {movie.voteAverage.toFixed(1)} / 5 (
                  {movie.voteCount.toLocaleString("en-US")})
                </span>
              </div>

              {genres.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {genres.map((g) => (
                    <span
                      key={g}
                      className="rounded-md bg-white/8 px-2.5 py-0.5 text-xs text-[#F8FAFC]/90"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          {/* Action Buttons & Taste Rating */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-y border-white/8 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/movie/${movie.movieId}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-white"
              >
                <span>View Full Details</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              {primaryTrailer ? (
                <button
                  type="button"
                  onClick={() => onPlayTrailer(title, primaryTrailer)}
                  className="inline-flex items-center gap-2 rounded-lg bg-white/12 px-4 py-2.5 text-sm font-semibold text-[#F8FAFC] transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Watch {primaryTrailer.type}
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => onToggleWatchlist(movie)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                  inWatchlist
                    ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                    : "bg-[#171820] text-[#F8FAFC] ring-1 ring-white/10 hover:bg-white/10"
                }`}
              >
                {inWatchlist ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                )}
                {inWatchlist ? "In Watchlist" : "Add to Watchlist"}
              </button>
            </div>

            {/* Quick Star Rating for Recommendations */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#A1A1AA]">Your rating:</span>
              <StarRatingInput
                movieTitle={title}
                value={userRating}
                onRate={(star) => onRateMovie(movie.movieId, star)}
                onRemove={
                  onRemoveRating
                    ? () => onRemoveRating(movie.movieId)
                    : undefined
                }
                compact
              />
            </div>
          </div>

          {/* Overview */}
          {overview ? (
            <p className="text-sm leading-relaxed text-[#E4E4E7] sm:text-base">
              {overview}
            </p>
          ) : loading ? (
            <div className="h-16 animate-pulse rounded-lg bg-[#171820]" />
          ) : null}

          {/* Cast */}
          {cast.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Cast
              </h3>
              <div className="scrollbar-none flex gap-4 overflow-x-auto pb-2">
                {cast.map((member) => (
                  <div
                    key={member.id}
                    className="flex w-24 shrink-0 flex-col items-center text-center"
                  >
                    <CastAvatar
                      name={member.name}
                      character={member.character}
                      profilePath={member.profilePath}
                      className="h-16 w-16"
                    />
                    <p className="mt-2 line-clamp-1 text-xs font-medium text-[#F8FAFC]">
                      {member.name}
                    </p>
                    {member.character ? (
                      <p className="line-clamp-1 text-[11px] text-[#A1A1AA]">
                        {member.character}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* More Like This (Genuine TF-IDF Similarity) */}
          {resolvedSimilar.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-[#A1A1AA]">
                More Like This
              </h3>
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                {resolvedSimilar.map((sim) => (
                  <button
                    key={sim.movieId}
                    type="button"
                    onClick={() => onSelectMovie(sim)}
                    className="group rounded-xl text-left focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  >
                    <MoviePoster
                      title={sim.cleanTitle}
                      posterPath={sim.posterPath}
                      year={sim.year}
                      size="w342"
                      enrichmentStatus={similarStatusById[sim.movieId]}
                      className="transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    <p className="mt-2 truncate text-xs font-medium text-[#F8FAFC] group-hover:text-[#22D3EE]">
                      {sim.cleanTitle}
                    </p>
                    <p className="text-[11px] text-[#A1A1AA]">
                      {sim.year ?? "—"}
                      {typeof sim.similarityScore === "number"
                        ? ` · ${Math.round(sim.similarityScore * 100)}% similar`
                        : ""}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
