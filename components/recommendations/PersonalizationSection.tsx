"use client";

import { ArrowUpRight, Check, RotateCcw, Sparkles, Star } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { MovieRow } from "@/components/home/MovieRow";
import type { DisplayMovie } from "@/components/home/types";
import { MoviePoster } from "@/components/media/MoviePoster";
import {
  retryEnrichMovie,
  useEnrichedMovies,
  useViewportEnrichment,
} from "@/lib/tmdb/client-enrichment-store";

interface PersonalizationSectionProps {
  starterMovies: DisplayMovie[];
  ratings: Record<number, number>;
  contentWeight?: number;
  recommendations: DisplayMovie[];
  loadingRecommendations: boolean;
  onRateMovie: (movieId: number, rating: number) => void;
  onRemoveRating: (movieId: number) => void;
  onContentWeightChange?: (weight: number) => void;
  onResetPreferences: () => void;
  isInWatchlist: (movieId: number) => boolean;
  onQuickView: (movie: DisplayMovie) => void;
  onToggleWatchlist: (movie: DisplayMovie) => void;
  onPlayTrailer: (movie: DisplayMovie) => void;
  onSeeAll: (
    title: string,
    subtitle: string | undefined,
    movies: DisplayMovie[]
  ) => void;
}

export function PersonalizationSection({
  starterMovies,
  ratings,
  recommendations,
  loadingRecommendations,
  onRateMovie,
  onRemoveRating,
  onResetPreferences,
  isInWatchlist,
  onQuickView,
  onToggleWatchlist,
  onPlayTrailer,
  onSeeAll,
}: PersonalizationSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const ratedCount = Object.keys(ratings).length;
  const hasEnoughRatings = ratedCount >= 3;
  const [editingOverride, setEditingOverride] = useState(false);
  const showPicker = !hasEnoughRatings || editingOverride;

  const {
    resolvedMovies: resolvedStarters,
    statusById: starterStatusById,
  } = useEnrichedMovies(starterMovies);

  useViewportEnrichment(sectionRef, starterMovies, showPicker);

  return (
    <section id="for-you" ref={sectionRef} className="space-y-8">
      {/* Recommended For You Row (when user has >= 3 saved ratings) */}
      {hasEnoughRatings ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#22D3EE]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tailored from your {ratedCount} rated films</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/for-you"
                className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6]/15 px-3 py-1.5 text-xs font-medium text-[#C4B5FD] ring-1 ring-[#8B5CF6]/35 transition hover:bg-[#8B5CF6]/25 hover:text-white"
              >
                <span>Open For You Studio</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={() => setEditingOverride((v) => !v)}
                className="rounded-lg bg-[#171820] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10"
              >
                {editingOverride ? "Done Editing" : "Edit Preferences"}
              </button>
            </div>
          </div>

          {loadingRecommendations && recommendations.length === 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
                />
              ))}
            </div>
          ) : (
            <MovieRow
              title="Recommended For You"
              subtitle={
                recommendations[0]?.reason ??
                "Personalised matches from your taste profile"
              }
              movies={recommendations}
              isInWatchlist={isInWatchlist}
              onQuickView={onQuickView}
              onToggleWatchlist={onToggleWatchlist}
              onPlayTrailer={onPlayTrailer}
              seeAllHref="/for-you"
              onSeeAll={onSeeAll}
            />
          )}
        </div>
      ) : null}

      {/* Taste Picker Onboarding / Editor */}
      {showPicker ? (
        <div className="rounded-2xl bg-[#101117] p-6 ring-1 ring-white/8 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
                Personalise Your Feed
              </p>
              <h2 className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl">
                Rate at least 3 films you know
              </h2>
              <p className="text-sm text-[#A1A1AA]">
                Pick a star rating for a few favourites below or from any Quick
                View card to unlock personalised recommendations.
              </p>
              <div className="pt-1.5">
                <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#171820] ring-1 ring-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((ratedCount / 3) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="rounded-full bg-[#171820] px-3.5 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10">
                {ratedCount} / 3 minimum rated
              </span>
              {ratedCount > 0 ? (
                <button
                  type="button"
                  onClick={onResetPreferences}
                  aria-label="Reset taste preferences"
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[#A1A1AA] transition hover:bg-white/5 hover:text-[#F8FAFC]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {resolvedStarters.map((movie) => {
              const userRating = ratings[movie.movieId];
              const isRated = typeof userRating === "number";

              return (
                <div
                  key={movie.movieId}
                  className={`flex flex-col rounded-xl bg-[#171820] p-2.5 transition ring-1 ${
                    isRated ? "ring-[#8B5CF6]/60" : "ring-white/6"
                  }`}
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => onQuickView(movie)}
                      className="block w-full focus:outline-none"
                    >
                      <MoviePoster
                        title={movie.cleanTitle}
                        posterPath={movie.posterPath}
                        year={movie.year}
                        size="w342"
                        enrichmentStatus={starterStatusById[movie.movieId]}
                        onRetryEnrich={() => {
                          void retryEnrichMovie(movie.movieId);
                        }}
                      />
                    </button>

                    {isRated ? (
                      <button
                        type="button"
                        onClick={() => onRemoveRating(movie.movieId)}
                        title="Clear rating"
                        aria-label={`Clear rating for ${movie.cleanTitle}`}
                        className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#8B5CF6] text-white shadow"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  <p className="mt-2 truncate text-xs font-medium text-[#F8FAFC]">
                    {movie.cleanTitle}
                  </p>

                  <div
                    className="mt-1.5 flex items-center justify-between gap-0.5"
                    role="group"
                    aria-label={`Rate ${movie.cleanTitle}`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = (userRating ?? 0) >= star;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => onRateMovie(movie.movieId, star)}
                          aria-label={`Rate ${movie.cleanTitle} ${star} stars`}
                          className="rounded p-0.5 transition hover:scale-110 focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              active
                                ? "fill-[#FBBF24] text-[#FBBF24]"
                                : "text-[#A1A1AA]/45 hover:text-[#FBBF24]"
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
