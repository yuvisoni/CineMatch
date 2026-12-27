import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { Suspense } from "react";
import { DiscoverClient } from "@/components/discover/DiscoverClient";
import { mergeMovieWithCard } from "@/components/home/types";
import { parseDiscoverSearchParams } from "@/lib/discover/url-params";
import { isTmdbConfigured } from "@/lib/env";
import { getCatalogBounds } from "@/lib/ml";
import {
  enrichMoviesBatch,
  executeHybridCatalogSearch,
} from "@/lib/tmdb";
import type { MovieRecord, TmdbCardEnrichment } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Discover Movies",
  description:
    "Explore classic cinema and modern global releases together by genre, release year, community rating, and live feeds.",
};

interface DiscoverPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const getCachedDefaultDiscoverPage = unstable_cache(
  async (tmdbMode: "live" | "offline") => {
    const ssrReq = { timeoutMs: 3000, maxRetries: 1 };
    const result = (await executeHybridCatalogSearch(
      {
        query: "",
        genres: [],
        genreMode: "any",
        sort: "popular",
        page: 1,
        limit: 24,
        source: "hybrid",
      },
      ssrReq
    )) as {
      items: MovieRecord[];
      cards?: TmdbCardEnrichment[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      source: string;
    };

    const cardById = new Map<number, TmdbCardEnrichment>();
    for (const c of result.cards ?? []) {
      cardById.set(c.movieId, c);
    }
    if (tmdbMode === "live") {
      const missingIds = result.items
        .filter((m) => !cardById.has(m.movieId))
        .map((m) => m.movieId);
      if (missingIds.length > 0) {
        const batch = await enrichMoviesBatch(missingIds, {
          concurrency: 6,
          requestOptions: ssrReq,
        });
        for (const c of batch) {
          cardById.set(c.movieId, c);
        }
      }
    }

    const movies = result.items.map((m) =>
      mergeMovieWithCard(m, cardById.get(m.movieId) ?? null)
    );
    return {
      movies,
      meta: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
        source: result.source,
      },
    };
  },
  ["discover-default-v1"],
  { revalidate: 900 }
);

export default async function DiscoverPage({ searchParams }: DiscoverPageProps) {
  const rawParams = await searchParams;
  const catalogBounds = getCatalogBounds();
  const initialFilters = parseDiscoverSearchParams(rawParams, {
    minYear: catalogBounds.minYear,
    maxYear: catalogBounds.maxYear,
    validGenres: catalogBounds.genres,
  });

  const isDefaultPublicView =
    !initialFilters.q &&
    !initialFilters.feed &&
    initialFilters.source !== "historical" &&
    initialFilters.genres.length === 0 &&
    initialFilters.minYear === undefined &&
    initialFilters.maxYear === undefined &&
    initialFilters.minRating === undefined &&
    initialFilters.minVotes === undefined &&
    initialFilters.sort === "popular" &&
    initialFilters.page === 1;

  if (isDefaultPublicView) {
    const cached = await getCachedDefaultDiscoverPage(
      isTmdbConfigured() ? "live" : "offline"
    );
    return (
      <Suspense>
        <DiscoverClient
          catalogBounds={catalogBounds}
          initialFilters={initialFilters}
          initialMovies={cached.movies}
          initialMeta={cached.meta}
        />
      </Suspense>
    );
  }

  const ssrReq = { timeoutMs: 3000, maxRetries: 1 };
  const result = (await executeHybridCatalogSearch(
    {
      query: initialFilters.q,
      genres: initialFilters.genres,
      genreMode: initialFilters.genreMode,
      minYear: initialFilters.minYear,
      maxYear: initialFilters.maxYear,
      minRating: initialFilters.minRating,
      minVotes: initialFilters.minVotes,
      sort: initialFilters.sort,
      page: initialFilters.page,
      limit: 24,
      feed: initialFilters.feed,
      source: initialFilters.source === "historical" ? "historical" : "hybrid",
    },
    ssrReq
  )) as {
    items: MovieRecord[];
    cards?: TmdbCardEnrichment[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    source: string;
  };

  const cardById = new Map<number, TmdbCardEnrichment>();
  for (const c of result.cards ?? []) {
    cardById.set(c.movieId, c);
  }
  const missingIds = result.items
    .filter((m) => !cardById.has(m.movieId))
    .map((m) => m.movieId);
  if (missingIds.length > 0) {
    const batch = await enrichMoviesBatch(missingIds, {
      concurrency: 6,
      requestOptions: ssrReq,
    });
    for (const c of batch) {
      cardById.set(c.movieId, c);
    }
  }

  const initialMovies = result.items.map((m) =>
    mergeMovieWithCard(m, cardById.get(m.movieId) ?? null)
  );

  return (
    <Suspense>
      <DiscoverClient
        catalogBounds={catalogBounds}
        initialFilters={initialFilters}
        initialMovies={initialMovies}
        initialMeta={{
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages,
          source: result.source,
        }}
      />
    </Suspense>
  );
}
