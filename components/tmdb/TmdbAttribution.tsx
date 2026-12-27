import Image from "next/image";

interface TmdbAttributionProps {
  variant?: "compact" | "credits";
  className?: string;
}

export function TmdbAttribution({
  variant = "credits",
  className = "",
}: TmdbAttributionProps) {
  if (variant === "compact") {
    return (
      <div
        className={`flex flex-wrap items-center gap-3 text-xs text-slate-400 ${className}`}
      >
        <Image
          src="/tmdb-logo.svg"
          alt="TMDB (The Movie Database)"
          width={148}
          height={20}
          className="h-5 w-auto"
        />
        <span>
          This product uses the TMDB API but is not endorsed or certified by
          TMDB.
        </span>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="tmdb-credits-heading"
      className={`rounded-2xl border border-slate-800/80 bg-[#0d253f]/30 p-5 ${className}`}
    >
      <h2
        id="tmdb-credits-heading"
        className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400"
      >
        About &amp; Data Attribution
      </h2>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Image
            src="/tmdb-logo.svg"
            alt="TMDB (The Movie Database)"
            width={166}
            height={22}
            className="h-5 w-auto shrink-0"
          />
          <p className="text-xs leading-relaxed text-slate-300">
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.
          </p>
        </div>
        <p className="text-xs text-slate-400">
          Catalog &amp; historical ratings sourced from MovieLens Latest Small
          (GroupLens Research).
        </p>
      </div>
    </section>
  );
}
