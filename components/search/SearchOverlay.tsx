"use client";

import { ArrowUpRight, Clock, Search, Star, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { mergeMovieWithCard, type DisplayMovie } from "@/components/home/types";
import { MoviePoster } from "@/components/media/MoviePoster";
import {
  clearRecentSearches,
  readRecentSearches,
  saveRecentSearch,
} from "@/lib/state/user-preferences-store";
import {
  requestEnrichment,
  seedEnrichedMovies,
  useEnrichedMovies,
} from "@/lib/tmdb/client-enrichment-store";
import type { MovieRecord, TmdbCardEnrichment } from "@/types";

interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMovie: (movie: DisplayMovie) => void;
}

export function SearchOverlay({
  isOpen,
  onClose,
  onSelectMovie,
}: SearchOverlayProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [rawResults, setRawResults] = useState<DisplayMovie[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const { resolvedMovies: results, statusById } = useEnrichedMovies(rawResults);

  useEffect(() => {
    if (!isOpen) return;
    queueMicrotask(() => {
      setRecentSearches(readRecentSearches());
    });
    setTimeout(() => inputRef.current?.focus(), 30);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) return;

    const controller = new AbortController();
    const { signal } = controller;

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=10&sort=relevance`,
          { signal }
        );
        if (!res.ok || signal.aborted) return;

        const data = (await res.json()) as {
          items: MovieRecord[];
          cards?: TmdbCardEnrichment[];
        };
        const cardById = new Map<number, TmdbCardEnrichment>();
        for (const c of data.cards ?? []) {
          cardById.set(c.movieId, c);
        }
        const baseItems = data.items.map((m) =>
          mergeMovieWithCard(m, cardById.get(m.movieId) ?? null)
        );
        const preSeeded = baseItems.filter((m) => cardById.has(m.movieId));
        if (preSeeded.length > 0) {
          seedEnrichedMovies(preSeeded);
        }
        setRawResults(baseItems);
        setActiveIndex(0);
        setLoading(false);

        const missingIds = baseItems
          .filter((m) => !cardById.has(m.movieId))
          .map((m) => m.movieId);
        if (missingIds.length > 0) {
          void requestEnrichment(missingIds);
        }
      } catch {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query]);

  if (!isOpen) return null;

  const trimmedQuery = query.trim();

  const handleKeyNavigation = (e: React.KeyboardEvent) => {
    if (results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      const selected = results[activeIndex];
      if (selected) {
        e.preventDefault();
        if (trimmedQuery) {
          setRecentSearches(saveRecentSearch(trimmedQuery));
        }
        onClose();
        onSelectMovie(selected);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search movies"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-4 pt-16 backdrop-blur-md sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl bg-[#101117] shadow-2xl ring-1 ring-white/15"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyNavigation}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <Search className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              if (!nextVal.trim()) {
                setRawResults([]);
                setLoading(false);
              }
            }}
            placeholder="Search titles or add a year (e.g. Inception 2010)..."
            aria-label="Search movies by title"
            className="w-full bg-transparent text-base text-[#F8FAFC] placeholder-[#A1A1AA]/70 focus:outline-none"
          />
          {trimmedQuery ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setRawResults([]);
                setLoading(false);
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="rounded-lg bg-white/8 px-2 py-1 text-xs text-[#A1A1AA] transition hover:bg-white/15 hover:text-[#F8FAFC]"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-lg bg-[#171820] p-1.5 text-[#A1A1AA] transition hover:bg-white/10 hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[62vh] overflow-y-auto p-3">
          {!trimmedQuery ? (
            <div className="space-y-4 p-2">
              {recentSearches.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Recent Searches
                    </span>
                    <button
                      type="button"
                      onClick={() => setRecentSearches(clearRecentSearches())}
                      className="inline-flex items-center gap-1 text-xs text-[#A1A1AA] transition hover:text-[#F8FAFC]"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Clear Recent</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map((recent) => (
                      <button
                        key={recent}
                        type="button"
                        onClick={() => setQuery(recent)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#171820] px-3 py-1.5 text-xs text-[#E4E4E7] ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
                      >
                        <Clock className="h-3 w-3 text-[#A1A1AA]" aria-hidden="true" />
                        <span>{recent}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="px-2 py-6 text-center text-sm text-[#A1A1AA]">
                Search across classic and modern cinema by title, accent, or release year.
                <div className="mt-3">
                  <Link
                    href="/discover"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22D3EE] hover:text-white"
                  >
                    <span>Explore full Discover catalogue</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          ) : loading && results.length === 0 ? (
            <div className="space-y-2 p-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-xl bg-[#171820]/70 p-2.5"
                >
                  <div className="h-16 w-11 animate-pulse rounded bg-white/10" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/3 animate-pulse rounded bg-white/10" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-white/10" />
                  </div>
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-medium text-[#F8FAFC]">
                No movies matched &ldquo;{trimmedQuery}&rdquo;
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Try a shorter title, alternate spelling, or browse with Discover filters.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <ul role="listbox" aria-label="Search results" className="space-y-1">
                {results.map((movie, idx) => {
                  const isSelected = idx === activeIndex;
                  const rating =
                    movie.tmdbRating !== null
                      ? movie.tmdbRating.toFixed(1)
                      : movie.voteAverage.toFixed(1);
                  return (
                    <li key={movie.movieId} role="option" aria-selected={isSelected}>
                      <Link
                        href={`/movie/${movie.movieId}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          setRecentSearches(saveRecentSearch(trimmedQuery));
                          onClose();
                        }}
                        className={`flex w-full items-center gap-3.5 rounded-xl p-2 text-left transition ${
                          isSelected
                            ? "bg-[#8B5CF6]/20 ring-1 ring-[#8B5CF6]/40"
                            : "hover:bg-white/5"
                        }`}
                      >
                        <div className="w-11 shrink-0">
                          <MoviePoster
                            title={movie.cleanTitle}
                            posterPath={movie.posterPath}
                            year={movie.year}
                            size="w342"
                            enrichmentStatus={statusById[movie.movieId]}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[#F8FAFC]">
                            {movie.cleanTitle}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">
                            {movie.year ?? "—"} ·{" "}
                            {movie.genres.slice(0, 3).join(", ")}
                          </p>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 pr-2 text-xs font-medium text-[#F8FAFC]">
                          <Star
                            className="h-3.5 w-3.5 fill-[#FBBF24] text-[#FBBF24]"
                            aria-hidden="true"
                          />
                          {rating}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <div className="border-t border-white/10 pt-2">
                <Link
                  href={`/discover?q=${encodeURIComponent(trimmedQuery)}`}
                  onClick={() => {
                    setRecentSearches(saveRecentSearch(trimmedQuery));
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6]/15 py-2.5 text-xs font-semibold text-[#C4B5FD] transition hover:bg-[#8B5CF6]/25 hover:text-white"
                >
                  <span>View all results for &ldquo;{trimmedQuery}&rdquo; in Discover</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
