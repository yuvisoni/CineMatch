import { ExternalLink } from "lucide-react";
import type { MovieRecord, TmdbMovieEnrichment } from "@/types";

interface MovieInfoSectionProps {
  movie: MovieRecord;
  tmdb: TmdbMovieEnrichment | null;
}

function formatCurrency(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return "Unknown";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatRuntime(minutes: number | null | undefined): string {
  if (typeof minutes !== "number" || minutes <= 0) return "Unknown";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hrs > 0 ? `${minutes} min (${hrs}h ${mins}m)` : `${minutes} min`;
}

function formatReleaseDate(
  releaseDate: string | null | undefined,
  year: number | null
): string {
  if (releaseDate) {
    const parsed = new Date(`${releaseDate}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }).format(parsed);
    }
    return releaseDate;
  }
  return year ? String(year) : "Unknown";
}

function formatLanguage(code: string | null | undefined): string {
  if (!code) return "Unknown";
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "language" });
    return dn.of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function normalizeImdbUrl(imdbId: string | null): string | null {
  if (!imdbId) return null;
  const trimmed = imdbId.trim();
  if (!trimmed) return null;
  const id = trimmed.startsWith("tt") ? trimmed : `tt${trimmed}`;
  return /^tt\d{4,10}$/.test(id) ? `https://www.imdb.com/title/${id}/` : null;
}

export function MovieInfoSection({ movie, tmdb }: MovieInfoSectionProps) {
  const genres =
    tmdb?.genres && tmdb.genres.length > 0 ? tmdb.genres : movie.genres;
  const spokenLanguages =
    tmdb?.spokenLanguages && tmdb.spokenLanguages.length > 0
      ? tmdb.spokenLanguages.map((l) => l.englishName || l.name).join(", ")
      : formatLanguage(tmdb?.originalLanguage);
  const countries =
    tmdb?.productionCountries && tmdb.productionCountries.length > 0
      ? tmdb.productionCountries.map((c) => c.name).join(", ")
      : "Unknown";
  const companies =
    tmdb?.productionCompanies && tmdb.productionCompanies.length > 0
      ? tmdb.productionCompanies.map((c) => c.name).join(", ")
      : "Unknown";

  const imdbUrl = normalizeImdbUrl(movie.imdbId);
  const tmdbUrl =
    movie.tmdbId && movie.tmdbId > 0
      ? `https://www.themoviedb.org/movie/${movie.tmdbId}`
      : null;

  const facts: Array<{ label: string; value: string }> = [
    {
      label: "Release Date",
      value: formatReleaseDate(tmdb?.releaseDate, movie.year),
    },
    { label: "Runtime", value: formatRuntime(tmdb?.runtime) },
    { label: "Status", value: tmdb?.status || "Unknown" },
    {
      label: "Original Language",
      value: formatLanguage(tmdb?.originalLanguage),
    },
    { label: "Spoken Languages", value: spokenLanguages },
    { label: "Production Countries", value: countries },
    { label: "Budget", value: formatCurrency(tmdb?.budget) },
    { label: "Box Office Revenue", value: formatCurrency(tmdb?.revenue) },
    { label: "Production Companies", value: companies },
    {
      label: "Genres",
      value: genres.length > 0 ? genres.join(", ") : "Unknown",
    },
  ];

  return (
    <section aria-labelledby="movie-info-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2
          id="movie-info-heading"
          className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
        >
          Movie Information
        </h2>

        {imdbUrl || tmdbUrl ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {imdbUrl ? (
              <a
                href={imdbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-3 py-1.5 text-xs font-semibold text-[#FBBF24] ring-1 ring-white/10 transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <span>IMDb</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
            {tmdbUrl ? (
              <a
                href={tmdbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-3 py-1.5 text-xs font-semibold text-[#22D3EE] ring-1 ring-white/10 transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <span>TMDB</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      <dl className="grid grid-cols-1 gap-x-8 gap-y-5 rounded-2xl bg-[#101117] p-6 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label} className="space-y-1">
            <dt className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
              {fact.label}
            </dt>
            <dd className="text-sm leading-relaxed text-[#F8FAFC]">
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
