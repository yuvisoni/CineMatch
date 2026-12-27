/**
 * Official TMDB movie genre ID <-> CineMatch genre name normalization.
 */

const TMDB_GENRE_ID_TO_NAME: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Children",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Musical",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
};

const CINEMATCH_GENRE_TO_TMDB_ID: Record<string, number> = {
  Action: 28,
  Adventure: 12,
  Animation: 16,
  Children: 10751,
  Family: 10751,
  Comedy: 35,
  Crime: 80,
  Documentary: 99,
  Drama: 18,
  Fantasy: 14,
  History: 36,
  Horror: 27,
  Musical: 10402,
  Mystery: 9648,
  Romance: 10749,
  "Sci-Fi": 878,
  "Science Fiction": 878,
  Thriller: 53,
  War: 10752,
  Western: 37,
};

export function normalizeTmdbGenreName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "Science Fiction") return "Sci-Fi";
  if (trimmed === "Family") return "Children";
  if (trimmed === "Music") return "Musical";
  return trimmed;
}

export function mapTmdbGenreIdsToNames(ids: number[] | undefined): string[] {
  if (!ids || ids.length === 0) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const mapped = TMDB_GENRE_ID_TO_NAME[id];
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      names.push(mapped);
    }
  }
  return names;
}

export function mapCineMatchGenresToTmdbIds(genres: string[]): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const g of genres) {
    const tid = CINEMATCH_GENRE_TO_TMDB_ID[g];
    if (tid && !seen.has(tid)) {
      seen.add(tid);
      ids.push(tid);
    }
  }
  return ids;
}
