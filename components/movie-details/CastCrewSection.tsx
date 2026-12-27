"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { CastAvatar } from "@/components/media/CastAvatar";
import type { TmdbCastMember, TmdbMovieCrew } from "@/types";

interface CastCrewSectionProps {
  cast: TmdbCastMember[];
  crew: TmdbMovieCrew | null;
  director: string | null;
}

export function CastCrewSection({
  cast,
  crew,
  director,
}: CastCrewSectionProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);

  const directors =
    crew && crew.directors.length > 0
      ? crew.directors
      : director
        ? [director]
        : [];
  const writers = crew?.writers ?? [];
  const producers = crew?.producers ?? [];
  const cinematographers = crew?.cinematographers ?? [];
  const composers = crew?.composers ?? [];

  const crewRows = [
    { label: "Director", people: directors },
    { label: "Writers", people: writers },
    { label: "Producers", people: producers },
    { label: "Cinematography", people: cinematographers },
    { label: "Music Composer", people: composers },
  ].filter((item) => item.people.length > 0);

  if (cast.length === 0 && crewRows.length === 0) {
    return null;
  }

  const scrollTrack = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(240, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  return (
    <section aria-labelledby="cast-crew-heading" className="space-y-8">
      {cast.length > 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2
              id="cast-crew-heading"
              className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
            >
              Top Billed Cast
            </h2>

            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                onClick={() => scrollTrack(-1)}
                aria-label="Scroll cast left"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#171820] text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollTrack(1)}
                aria-label="Scroll cast right"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#171820] text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            ref={trackRef}
            tabIndex={0}
            aria-label="Cast members"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") scrollTrack(1);
              else if (e.key === "ArrowLeft") scrollTrack(-1);
            }}
            className="scrollbar-none flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]/40"
          >
            {cast.map((member) => (
              <article
                key={`${member.id}-${member.order}`}
                className="flex w-28 shrink-0 snap-start flex-col items-center text-center sm:w-32"
              >
                <CastAvatar
                  name={member.name}
                  character={member.character}
                  profilePath={member.profilePath}
                  className="h-24 w-24 sm:h-28 sm:w-28"
                />
                <p className="mt-2.5 line-clamp-2 text-xs font-semibold text-[#F8FAFC] sm:text-sm">
                  {member.name}
                </p>
                {member.character ? (
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-[#A1A1AA] sm:text-xs">
                    {member.character}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {crewRows.length > 0 ? (
        <div className="space-y-3">
          {cast.length === 0 ? (
            <h2
              id="cast-crew-heading"
              className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
            >
              Key Crew
            </h2>
          ) : (
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Key Crew
            </h3>
          )}

          <dl className="grid grid-cols-1 gap-4 rounded-2xl bg-[#101117] p-5 sm:grid-cols-2 lg:grid-cols-3">
            {crewRows.map((item) => (
              <div key={item.label} className="space-y-1">
                <dt className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                  {item.label}
                </dt>
                <dd className="text-sm font-medium text-[#F8FAFC]">
                  {item.people.join(", ")}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </section>
  );
}
