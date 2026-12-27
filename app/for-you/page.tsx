import type { Metadata } from "next";
import { ForYouClient } from "@/components/for-you/ForYouClient";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { getAllGenres } from "@/lib/ml";
import { enrichMoviesBatch, resolveMoviesBatchAsync } from "@/lib/tmdb";
import type { MovieRecord, TmdbCardEnrichment } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "For You",
  description:
    "Rate movies you love and discover your next favourite film with tailored recommendations.",
};

// Balanced starter selection: Classics, Modern Hollywood, Bollywood, Indian Regional & International
const STARTER_IDS = [
  79132, // Inception (Classic Sci-Fi/Thriller)
  100872585, // Oppenheimer (2023 Modern Hollywood)
  100693134, // Dune: Part Two (2024 Modern Sci-Fi)
  100872906, // Jawan (2023 Bollywood Action)
  100858485, // Kantara (2022 Indian Regional)
  100496243, // Parasite (2019 International / Korean)
  5618, // Spirited Away (2001 Japanese Animation)
  4973, // Amélie (2001 French Romance/Comedy)
  318, // The Shawshank Redemption (1994 Classic Drama)
  58559, // The Dark Knight (2008 Action/Crime)
  100299534, // Avengers: Endgame (2019 Blockbuster)
  2571, // The Matrix (1999 Classic Sci-Fi)
];

export default async function ForYouPage() {
  const resolved = await resolveMoviesBatchAsync(STARTER_IDS, {
    concurrency: 6,
    requestOptions: { timeoutMs: 3000, maxRetries: 1 },
  });
  const resolvedMap = new Map(resolved.map((m) => [m.movieId, m]));
  const starterRecords = STARTER_IDS.map((id) => resolvedMap.get(id)).filter(
    (m): m is MovieRecord => Boolean(m)
  );

  const enriched = await enrichMoviesBatch(
    starterRecords.map((m) => m.movieId),
    { concurrency: 6, requestOptions: { timeoutMs: 3000, maxRetries: 1 } }
  );
  const enrichMap = new Map<number, TmdbCardEnrichment>(
    enriched.map((c) => [c.movieId, c])
  );

  const starterMovies: DisplayMovie[] = starterRecords.map((m) =>
    mergeMovieWithCard(m, enrichMap.get(m.movieId) ?? null)
  );
  const genres = getAllGenres();

  return <ForYouClient starterMovies={starterMovies} genres={genres} />;
}
