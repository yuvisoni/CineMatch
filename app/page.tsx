import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { Suspense } from "react";
import { CineMatchHomeClient } from "@/components/home/CineMatchHomeClient";
import { DeferredHomeHydrator } from "@/components/home/DeferredHomeHydrator";
import {
  mergeMovieWithCard,
  type DisplayMovie,
  type HeroSlideMovie,
  type MovieCollectionSpec,
} from "@/components/home/types";
import { isTmdbConfigured } from "@/lib/env";
import {
  getAllGenres,
  getHighestRatedMovies,
  getMovieById,
  getPopularMovies,
  searchMovies,
} from "@/lib/ml";
import {
  enrichMoviesBatch,
  getMovieTmdbFullPageDataByMovieId,
  getTmdbDiscoveryFeed,
  isTmdbCanonicalId,
  type HybridTmdbHit,
} from "@/lib/tmdb";
import { getBackdropImageUrl } from "@/lib/tmdb/image-urls";
import type { MovieRecord, TmdbCardEnrichment } from "@/types";

export const dynamic = "force-dynamic";

// Mix iconic classics with acclaimed modern releases in the hero showcase
const HERO_MOVIE_IDS = [
  79132, // Inception (2010) — prioritized immediately on first SSR flush
  100872585, // Oppenheimer (2023)
  109487, // Interstellar (2014)
  100693134, // Dune: Part Two (2024)
  5618, // Spirited Away (2001)
  318, // The Shawshank Redemption (1994)
];

const STARTER_PERSONALIZATION_IDS = [
  79132, // Inception
  318, // The Shawshank Redemption
  58559, // The Dark Knight
  5618, // Spirited Away
  4973, // Amélie
  2571, // The Matrix
];

const ROW_CARD_LIMIT = 8;

function compactDisplayMovie(movie: DisplayMovie): DisplayMovie {
  // MovieCard renders title/year/genres/rating/poster only; strip multi-sentence overviews from row payloads.
  return {
    ...movie,
    genres: movie.genres.slice(0, 3),
    overview: null,
  };
}

function takeUnique(
  candidates: MovieRecord[],
  usedIds: Set<number>,
  limit: number
): MovieRecord[] {
  const picked: MovieRecord[] = [];
  for (const movie of candidates) {
    if (usedIds.has(movie.movieId)) continue;
    usedIds.add(movie.movieId);
    picked.push(movie);
    if (picked.length >= limit) break;
  }
  return picked;
}

function takeUniqueTmdbHits(
  hits: HybridTmdbHit[],
  usedIds: Set<number>,
  limit: number
): DisplayMovie[] {
  const picked: DisplayMovie[] = [];
  for (const hit of hits) {
    if (usedIds.has(hit.movie.movieId)) continue;
    usedIds.add(hit.movie.movieId);
    picked.push(compactDisplayMovie(mergeMovieWithCard(hit.movie, hit.card)));
    if (picked.length >= limit) break;
  }
  return picked;
}

function buildMovieLensBasePools() {
  const usedIds = new Set<number>();

  const popularRaw = takeUnique(
    getPopularMovies({ limit: 16 }).items,
    usedIds,
    ROW_CARD_LIMIT
  );
  const topRatedRaw = takeUnique(
    getHighestRatedMovies({ limit: 24 }).items,
    usedIds,
    ROW_CARD_LIMIT
  );
  const criticallyAcclaimedRaw = takeUnique(
    getHighestRatedMovies({ limit: 50 }).items,
    usedIds,
    ROW_CARD_LIMIT
  );
  const actionRaw = takeUnique(
    searchMovies({ genre: "Action", sort: "weighted", limit: 30 }).items,
    usedIds,
    ROW_CARD_LIMIT
  );
  const scifiRaw = takeUnique(
    searchMovies({ genre: "Sci-Fi", sort: "weighted", limit: 30 }).items,
    usedIds,
    ROW_CARD_LIMIT
  );
  const comedyRaw = takeUnique(
    searchMovies({ genre: "Comedy", sort: "weighted", limit: 30 }).items,
    usedIds,
    ROW_CARD_LIMIT
  );

  const hiddenGemsPool = searchMovies({
    sort: "weighted",
    limit: 100,
    page: 1,
  })
    .items.concat(
      searchMovies({ sort: "weighted", limit: 100, page: 2 }).items,
      searchMovies({ sort: "weighted", limit: 100, page: 3 }).items
    )
    .filter(
      (m) => m.voteCount >= 25 && m.voteCount <= 75 && m.weightedRating >= 3.8
    );
  const hiddenGemsRaw = takeUnique(hiddenGemsPool, usedIds, ROW_CARD_LIMIT);

  const initialGenrePool = getHighestRatedMovies({ limit: 48 }).items.filter(
    (m) => !popularRaw.some((p) => p.movieId === m.movieId)
  );
  const initialGenreRaw =
    initialGenrePool.length >= 6
      ? initialGenrePool.slice(0, 6)
      : getHighestRatedMovies({ limit: 6 }).items;

  return {
    usedIds,
    popularRaw,
    topRatedRaw,
    criticallyAcclaimedRaw,
    actionRaw,
    scifiRaw,
    comedyRaw,
    hiddenGemsRaw,
    initialGenreRaw,
  };
}

async function resolveHeroSlide(
  movieId: number,
  requestOpts: { timeoutMs: number; maxRetries: number }
): Promise<HeroSlideMovie | null> {
  const fullRes = await getMovieTmdbFullPageDataByMovieId(movieId, requestOpts);
  const mlMovie = fullRes.exists
    ? fullRes.movie
    : !isTmdbCanonicalId(movieId)
      ? getMovieById(movieId)
      : null;
  if (!mlMovie) return null;

  const tmdb = fullRes.exists ? fullRes.details : null;
  return {
    movieId: mlMovie.movieId,
    title: mlMovie.title,
    cleanTitle: tmdb?.title || mlMovie.cleanTitle,
    year: mlMovie.year,
    genres:
      tmdb?.genres && tmdb.genres.length > 0 ? tmdb.genres : mlMovie.genres,
    voteAverage: mlMovie.voteAverage,
    voteCount: mlMovie.voteCount,
    weightedRating: mlMovie.weightedRating,
    tmdbId: mlMovie.tmdbId,
    posterPath: tmdb?.posterPath ?? null,
    backdropPath: tmdb?.backdropPath ?? null,
    tmdbRating: tmdb?.tmdbRating ?? null,
    overview: tmdb?.overview ?? null,
    runtime: tmdb?.runtime ?? null,
    tagline: tmdb?.tagline ?? null,
    director: fullRes.exists ? (fullRes.credits?.director ?? null) : null,
    trailer: fullRes.exists ? fullRes.trailers.primaryTrailer : null,
  };
}

const getCachedPrimaryHomeData = unstable_cache(
  async (tmdbMode: "live" | "offline") => {
    const ssrRequestOpts = { timeoutMs: 3200, maxRetries: 1 };
    const pools = buildMovieLensBasePools();
    const localStarterRecords = STARTER_PERSONALIZATION_IDS.filter(
      (id) => !isTmdbCanonicalId(id)
    )
      .map((id) => getMovieById(id))
      .filter((m): m is MovieRecord => Boolean(m));

    const [firstSlide, popularEnriched] =
      tmdbMode === "live"
        ? await Promise.all([
            resolveHeroSlide(HERO_MOVIE_IDS[0]!, ssrRequestOpts),
            enrichMoviesBatch(
              pools.popularRaw.map((m) => m.movieId),
              { concurrency: 6, requestOptions: ssrRequestOpts }
            ),
          ])
        : [await resolveHeroSlide(HERO_MOVIE_IDS[0]!, ssrRequestOpts), []];

    const popularCardMap = new Map<number, TmdbCardEnrichment>(
      popularEnriched.map((c) => [c.movieId, c])
    );

    const primaryCollections: MovieCollectionSpec[] = [
      {
        id: "popular-picks",
        title: "Popular Picks",
        subtitle: "Most watched and rated classics across the MovieLens community",
        movies: pools.popularRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, popularCardMap.get(m.movieId)))
        ),
        preEnriched: true,
        seeAllHref: "/discover?sort=popular",
      },
      {
        id: "top-rated",
        title: "Top Rated Movies",
        subtitle: "Bayesian-weighted community favorites with high consensus",
        movies: pools.topRatedRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, null))
        ),
        preEnriched: false,
        seeAllHref: "/discover?sort=weighted",
      },
    ];

    const heroSlides = firstSlide ? [firstSlide] : [];
    const starterMovies = localStarterRecords.map((m) =>
      compactDisplayMovie(mergeMovieWithCard(m, popularCardMap.get(m.movieId)))
    );
    const initialGenreMovies = pools.initialGenreRaw.map((m) =>
      compactDisplayMovie(mergeMovieWithCard(m, popularCardMap.get(m.movieId)))
    );

    return {
      heroSlides,
      collections: primaryCollections,
      starterMovies,
      genres: getAllGenres(),
      initialGenreMovies,
    };
  },
  ["home-primary-v1"],
  { revalidate: 1800 }
);

const getCachedDeferredHomeData = unstable_cache(
  async (tmdbMode: "live" | "offline") => {
    const ssrRequestOpts = { timeoutMs: 2200, maxRetries: 0 };
    const pools = buildMovieLensBasePools();

    const secondaryCollections: MovieCollectionSpec[] = [
      {
        id: "critically-acclaimed",
        title: "Critically Acclaimed",
        subtitle: "Enduring cinema standouts ranked by weighted score",
        movies: pools.criticallyAcclaimedRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, null))
        ),
        preEnriched: false,
        seeAllHref: "/discover?sort=weighted&minRating=4",
      },
      {
        id: "action-adventure",
        title: "Action & Adventure",
        subtitle: "High-stakes blockbusters and kinetic thrillers",
        movies: pools.actionRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, null))
        ),
        preEnriched: false,
        seeAllHref: "/discover?genre=Action&sort=weighted",
      },
      {
        id: "mind-bending-scifi",
        title: "Mind-Bending Sci-Fi",
        subtitle: "Speculative worlds, time, and cybernetic cinema",
        movies: pools.scifiRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, null))
        ),
        preEnriched: false,
        seeAllHref: "/discover?genre=Sci-Fi&sort=weighted",
      },
      {
        id: "comedy-picks",
        title: "Comedy Picks",
        subtitle: "Sharp satires, dark comedies, and crowd-pleasers",
        movies: pools.comedyRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, null))
        ),
        preEnriched: false,
        seeAllHref: "/discover?genre=Comedy&sort=weighted",
      },
      {
        id: "hidden-gems",
        title: "Hidden Gems",
        subtitle: "Under-the-radar films with devoted acclaim and fewer ratings",
        movies: pools.hiddenGemsRaw.map((m) =>
          compactDisplayMovie(mergeMovieWithCard(m, null))
        ),
        preEnriched: false,
        seeAllHref: "/discover?minRating=3.8&sort=weighted",
      },
    ];

    if (tmdbMode === "offline") {
      return {
        heroSlides: [] as HeroSlideMovie[],
        modernCollections: [] as MovieCollectionSpec[],
        secondaryCollections,
        enrichedCards: [] as TmdbCardEnrichment[],
      };
    }

    const deferEnrichIds = Array.from(
      new Set([
        ...pools.topRatedRaw.map((m) => m.movieId),
        ...STARTER_PERSONALIZATION_IDS.filter((id) => !isTmdbCanonicalId(id)),
      ])
    );

    const [
      secondaryHeroRaw,
      trendingFeed,
      nowPlayingFeed,
      upcomingFeed,
      enrichedCards,
    ] = await Promise.all([
      Promise.all(
        HERO_MOVIE_IDS.slice(1).map((id) => resolveHeroSlide(id, ssrRequestOpts))
      ),
      getTmdbDiscoveryFeed("trending", 1, { timeoutMs: 2500, maxRetries: 1 }),
      getTmdbDiscoveryFeed("now_playing", 1, { timeoutMs: 2500, maxRetries: 1 }),
      getTmdbDiscoveryFeed("upcoming", 1, { timeoutMs: 2500, maxRetries: 1 }),
      enrichMoviesBatch(deferEnrichIds, {
        concurrency: 6,
        requestOptions: ssrRequestOpts,
      }),
    ]);

    const usedModernIds = new Set(pools.usedIds);
    const trendingMovies = takeUniqueTmdbHits(
      trendingFeed.hits,
      usedModernIds,
      ROW_CARD_LIMIT
    );
    const nowPlayingMovies = takeUniqueTmdbHits(
      nowPlayingFeed.hits,
      usedModernIds,
      ROW_CARD_LIMIT
    );
    const upcomingMovies = takeUniqueTmdbHits(
      upcomingFeed.hits,
      usedModernIds,
      ROW_CARD_LIMIT
    );

    const modernCollections: MovieCollectionSpec[] = [
      ...(trendingMovies.length > 0
        ? [
            {
              id: "trending-movies",
              title: "Trending Movies",
              subtitle: "This week's standout releases across global cinema",
              movies: trendingMovies,
              preEnriched: true,
              seeAllHref: "/discover?feed=trending",
            },
          ]
        : []),
      ...(nowPlayingMovies.length > 0
        ? [
            {
              id: "now-playing",
              title: "Now Playing",
              subtitle: "Currently in theatres worldwide via TMDB",
              movies: nowPlayingMovies,
              preEnriched: true,
              seeAllHref: "/discover?feed=now_playing",
            },
          ]
        : []),
      ...(upcomingMovies.length > 0
        ? [
            {
              id: "upcoming-movies",
              title: "Upcoming Movies",
              subtitle: "Most anticipated upcoming theatrical releases",
              movies: upcomingMovies,
              preEnriched: true,
              seeAllHref: "/discover?feed=upcoming",
            },
          ]
        : []),
    ];

    return {
      heroSlides: secondaryHeroRaw.filter(
        (s): s is HeroSlideMovie => s !== null
      ),
      modernCollections,
      secondaryCollections,
      enrichedCards,
    };
  },
  ["home-deferred-v1"],
  { revalidate: 1800 }
);

async function DeferredHomeStream({
  tmdbMode,
}: {
  tmdbMode: "live" | "offline";
}) {
  const payload = await getCachedDeferredHomeData(tmdbMode);
  return <DeferredHomeHydrator payload={payload} />;
}

export async function generateMetadata(): Promise<Metadata> {
  const tmdbMode = isTmdbConfigured() ? "live" : "offline";
  const primary = await getCachedPrimaryHomeData(tmdbMode);
  const hero = primary.heroSlides[0];
  const heroBackdrop = getBackdropImageUrl(hero?.backdropPath, "w1280");
  if (!heroBackdrop) return {};
  return {
    openGraph: {
      images: [
        {
          url: heroBackdrop,
          alt: hero?.cleanTitle ?? "CineMatch Featured Film",
        },
      ],
    },
  };
}

export default async function HomePage() {
  const tmdbMode = isTmdbConfigured() ? "live" : "offline";
  const primary = await getCachedPrimaryHomeData(tmdbMode);

  return (
    <>
      <CineMatchHomeClient
        heroSlides={primary.heroSlides}
        collections={primary.collections}
        starterMovies={primary.starterMovies}
        genres={primary.genres}
        initialGenreMovies={primary.initialGenreMovies}
      />
      <Suspense fallback={null}>
        <DeferredHomeStream tmdbMode={tmdbMode} />
      </Suspense>
    </>
  );
}
