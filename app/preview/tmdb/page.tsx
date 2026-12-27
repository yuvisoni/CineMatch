import { Star } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CastAvatar } from "@/components/media/CastAvatar";
import { MovieBackdrop } from "@/components/media/MovieBackdrop";
import { MoviePoster } from "@/components/media/MoviePoster";
import { TmdbAttribution } from "@/components/tmdb/TmdbAttribution";
import { TrailerPlayerButton } from "@/components/tmdb/TrailerModal";
import { getMovieById } from "@/lib/ml";
import {
  enrichMoviesBatch,
  getMovieTmdbCastByMovieId,
  getMovieTmdbDetailsByMovieId,
  getMovieTmdbTrailersByMovieId,
} from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TMDB Integration Preview (Dev Only)",
  robots: { index: false, follow: false },
};

const FEATURED_MOVIE_ID = 79132; // Inception (2010)
const PREVIEW_MOVIE_IDS = [
  79132, // Inception (2010)
  1, // Toy Story (1995)
  2571, // The Matrix (1999)
  318, // The Shawshank Redemption (1994)
  296, // Pulp Fiction (1994)
  58559, // The Dark Knight (2008)
  4973, // Amélie (2001)
  5618, // Spirited Away (2001)
  109487, // Interstellar (2014)
  480, // Jurassic Park (1993)
  122882, // Mad Max: Fury Road (2015)
  356, // Forrest Gump (1994)
];

export default async function TmdbPreviewPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const previewReqOpts = { timeoutMs: 3000, maxRetries: 1 };
  const [featuredDetails, featuredCast, featuredTrailers, enrichedCards] =
    await Promise.all([
      getMovieTmdbDetailsByMovieId(FEATURED_MOVIE_ID, previewReqOpts),
      getMovieTmdbCastByMovieId(FEATURED_MOVIE_ID, previewReqOpts),
      getMovieTmdbTrailersByMovieId(FEATURED_MOVIE_ID, previewReqOpts),
      enrichMoviesBatch(PREVIEW_MOVIE_IDS, {
        concurrency: 6,
        requestOptions: previewReqOpts,
      }),
    ]);

  const featuredMovie = featuredDetails.exists ? featuredDetails.movie : null;
  const featuredTmdb = featuredDetails.exists ? featuredDetails.tmdb : null;
  const featuredTitle =
    featuredTmdb?.title ?? featuredMovie?.cleanTitle ?? "Featured Movie";

  return (
    <div className="mx-auto min-h-screen w-full max-w-6xl space-y-12 px-6 py-10 sm:px-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-400">
            Development Preview Only
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
            CineMatch 2.0 — TMDB Media Integration
          </h1>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          {featuredDetails.exists ? `TMDB: ${featuredDetails.tmdbStatus}` : "Unavailable"}
        </span>
      </header>

      {/* Featured Cinematic Backdrop + Cast + Trailer */}
      <section className="space-y-6">
        <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
          <MovieBackdrop
            title={featuredTitle}
            backdropPath={featuredTmdb?.backdropPath}
            priority
          />
          <div className="bg-gradient-to-t from-[#0b0f19] via-[#0b0f19]/90 to-transparent p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  {featuredMovie?.year ? (
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-medium">
                      {featuredMovie.year}
                    </span>
                  ) : null}
                  {featuredTmdb?.runtime ? (
                    <span>{featuredTmdb.runtime} min</span>
                  ) : null}
                  {featuredTmdb?.director ? (
                    <span>Directed by {featuredTmdb.director}</span>
                  ) : null}
                </div>
                <h2 className="text-2xl font-bold text-white sm:text-3xl">
                  {featuredTitle}
                </h2>
                {featuredTmdb?.tagline ? (
                  <p className="text-sm italic text-violet-300">
                    {featuredTmdb.tagline}
                  </p>
                ) : null}
                {featuredTmdb?.overview ? (
                  <p className="line-clamp-3 text-sm leading-relaxed text-slate-300">
                    {featuredTmdb.overview}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
                  {featuredTmdb?.tmdbRating !== null &&
                  featuredTmdb?.tmdbRating !== undefined ? (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-300">
                      <Star className="h-3.5 w-3.5 fill-amber-300" aria-hidden="true" />
                      TMDB {featuredTmdb.tmdbRating.toFixed(1)} / 10 (
                      {featuredTmdb.tmdbVoteCount.toLocaleString()} votes)
                    </span>
                  ) : null}
                  {featuredMovie ? (
                    <span className="text-cyan-300">
                      MovieLens {featuredMovie.voteAverage.toFixed(2)} / 5 (
                      {featuredMovie.voteCount.toLocaleString()} ratings)
                    </span>
                  ) : null}
                </div>
              </div>

              <TrailerPlayerButton
                movieTitle={featuredTitle}
                trailer={
                  featuredTrailers.exists
                    ? featuredTrailers.primaryTrailer
                    : null
                }
              />
            </div>
          </div>
        </div>

        {/* Cast Photographs */}
        {featuredCast.exists && featuredCast.cast.length > 0 ? (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Top Cast
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
              {featuredCast.cast.slice(0, 6).map((member) => (
                <div
                  key={member.id}
                  className="flex flex-col items-center rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 text-center"
                >
                  <CastAvatar
                    name={member.name}
                    character={member.character}
                    profilePath={member.profilePath}
                  />
                  <p className="mt-2.5 line-clamp-1 text-xs font-semibold text-white">
                    {member.name}
                  </p>
                  <p className="line-clamp-1 text-[11px] text-slate-400">
                    {member.character}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 12 Enriched Movie Posters Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Enriched Movie Catalogue Sample (12 Titles)
          </h2>
          <span className="text-xs text-slate-400">
            Batch enriched via MovieLens &rarr; TMDB mapping
          </span>
        </div>

        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
          {enrichedCards.map((card) => {
            const mlMovie = getMovieById(card.movieId);
            const displayYear =
              mlMovie?.year ??
              (card.releaseDate
                ? Number(card.releaseDate.slice(0, 4)) || null
                : null);

            return (
              <article
                key={card.movieId}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-slate-900/50 p-3"
              >
                <MoviePoster
                  title={card.title}
                  posterPath={card.posterPath}
                  year={displayYear}
                  size="w500"
                />
                <div className="mt-3 flex flex-1 flex-col justify-between space-y-2">
                  <div>
                    <h3 className="line-clamp-1 text-sm font-semibold text-white">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {displayYear ?? "Year N/A"} &middot;{" "}
                      {mlMovie?.genres.slice(0, 2).join(", ") || "Movie"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-medium text-amber-300">
                      <Star className="h-3 w-3 fill-amber-300" aria-hidden="true" />
                      {card.tmdbRating !== null
                        ? `TMDB ${card.tmdbRating.toFixed(1)}`
                        : "TMDB N/A"}
                    </span>
                    {mlMovie ? (
                      <span className="text-cyan-300">
                        ML {mlMovie.voteAverage.toFixed(1)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <TmdbAttribution variant="credits" />
    </div>
  );
}
