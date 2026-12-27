import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { MovieDetailsClient } from "@/components/movie-details/MovieDetailsClient";
import { getMovieById, recommendSimilarMovies } from "@/lib/ml";
import { recommendSimilarModernMovies } from "@/lib/ml/modern-content";
import {
  enrichMoviesBatch,
  getMovieTmdbFullPageDataByMovieId,
  MAX_CANONICAL_MOVIE_ID,
} from "@/lib/tmdb";
import type { TmdbCardEnrichment } from "@/types";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

function parseRouteMovieId(rawId: string): number | null {
  const trimmed = rawId.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_CANONICAL_MOVIE_ID) {
    return null;
  }
  return parsed;
}

const loadMoviePagePayload = cache(async (movieId: number) => {
  const ssrRequestOpts = { timeoutMs: 6500, maxRetries: 1 };
  const full = await getMovieTmdbFullPageDataByMovieId(movieId, ssrRequestOpts);
  if (!full.exists) return null;
  return full;
});

function resolveSiteUrl(): URL | undefined {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured);
    } catch {
      return undefined;
    }
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    try {
      return new URL(`https://${vercelUrl}`);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const movieId = parseRouteMovieId(id);
  if (!movieId) {
    notFound();
  }

  const data = await loadMoviePagePayload(movieId);
  if (!data) {
    notFound();
  }

  const title = data.details?.title || data.movie.cleanTitle;
  const yearLabel = data.movie.year ? ` (${data.movie.year})` : "";
  const fullTitle = `${title}${yearLabel}`;
  const rawOverview =
    data.details?.overview ||
    `${title}${yearLabel} — ${data.movie.genres.join(", ") || "Film"} rated ${data.movie.voteAverage.toFixed(1)}/5 on CineMatch.`;
  const description =
    rawOverview.length > 165
      ? `${rawOverview.slice(0, 162).trimEnd()}...`
      : rawOverview;

  const ogImageUrl =
    data.details?.backdropUrl || data.details?.posterUrl || undefined;
  const siteUrl = resolveSiteUrl();

  return {
    ...(siteUrl ? { metadataBase: siteUrl } : {}),
    title: fullTitle,
    description,
    alternates: {
      canonical: `/movie/${data.movie.movieId}`,
    },
    openGraph: {
      title: `${fullTitle} | CineMatch`,
      description,
      type: "video.movie",
      url: `/movie/${data.movie.movieId}`,
      ...(ogImageUrl
        ? {
            images: [
              {
                url: ogImageUrl,
                alt: `${title} backdrop`,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: ogImageUrl ? "summary_large_image" : "summary",
      title: `${fullTitle} | CineMatch`,
      description,
      ...(ogImageUrl ? { images: [ogImageUrl] } : {}),
    },
  };
}

export default async function MovieDetailsPage({ params }: PageProps) {
  const { id } = await params;
  const movieId = parseRouteMovieId(id);
  if (!movieId) {
    notFound();
  }

  const data = await loadMoviePagePayload(movieId);
  if (!data) {
    notFound();
  }

  const { movie, tmdbStatus, details, credits, trailers } = data;
  const displayTitle = details?.title || movie.cleanTitle;

  const displayMovie: DisplayMovie = {
    movieId: movie.movieId,
    title: movie.title,
    cleanTitle: displayTitle,
    year: movie.year,
    genres:
      details?.genres && details.genres.length > 0
        ? details.genres
        : movie.genres,
    voteAverage: movie.voteAverage,
    voteCount: movie.voteCount,
    weightedRating: movie.weightedRating,
    tmdbId: movie.tmdbId,
    posterPath: details?.posterPath ?? null,
    backdropPath: details?.backdropPath ?? null,
    tmdbRating: details?.tmdbRating ?? null,
    overview: details?.overview ?? null,
    runtime: details?.runtime ?? null,
  };

  // Fetch genuine ML similar recommendations for MovieLens titles, or content-based modern fallback
  const rawSimilar = getMovieById(movie.movieId)
    ? recommendSimilarMovies(movie.movieId, 18)
    : await recommendSimilarModernMovies(movie.movieId, 18, undefined, {
        timeoutMs: 3000,
        maxRetries: 1,
      });
  const seenSimilarIds = new Set<number>([movie.movieId]);
  const dedupedSimilar = rawSimilar.filter((item) => {
    if (seenSimilarIds.has(item.movieId)) return false;
    seenSimilarIds.add(item.movieId);
    return true;
  });

  const ssrCardMap = new Map<number, TmdbCardEnrichment>();
  if (dedupedSimilar.length > 0) {
    const batch = await enrichMoviesBatch(
      dedupedSimilar.map((m) => m.movieId),
      { concurrency: 6, requestOptions: { timeoutMs: 2500, maxRetries: 1 } }
    );
    for (const card of batch) {
      ssrCardMap.set(card.movieId, card);
    }
  }

  const similarMovies: DisplayMovie[] = dedupedSimilar.map((item) => ({
    ...mergeMovieWithCard(item, ssrCardMap.get(item.movieId) ?? null),
    similarityScore: item.similarityScore,
    reason: item.reason,
  }));

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: displayTitle,
    ...(details?.releaseDate ? { datePublished: details.releaseDate } : {}),
    ...(details?.overview ? { description: details.overview } : {}),
    genre: displayMovie.genres,
    ...(credits?.director
      ? {
          director: {
            "@type": "Person",
            name: credits.director,
          },
        }
      : {}),
    ...(details?.posterUrl || details?.backdropUrl
      ? { image: details?.posterUrl || details?.backdropUrl }
      : {}),
    aggregateRating:
      details?.tmdbRating !== null && details?.tmdbRating !== undefined
        ? {
            "@type": "AggregateRating",
            ratingValue: details.tmdbRating,
            bestRating: 10,
            worstRating: 0,
            ratingCount: Math.max(1, details.tmdbVoteCount),
          }
        : {
            "@type": "AggregateRating",
            ratingValue: movie.voteAverage,
            bestRating: 5,
            worstRating: 0.5,
            ratingCount: Math.max(1, movie.voteCount),
          },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <MovieDetailsClient
        movie={movie}
        displayMovie={displayMovie}
        tmdb={details}
        tmdbStatus={tmdbStatus}
        director={credits?.director ?? details?.director ?? null}
        crew={credits?.crew ?? null}
        cast={credits?.cast ?? []}
        primaryTrailer={trailers.primaryTrailer}
        trailers={trailers.trailers}
        similarMovies={similarMovies}
      />
    </>
  );
}
