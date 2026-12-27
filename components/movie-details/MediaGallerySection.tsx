"use client";

import {
  ChevronLeft,
  ChevronRight,
  Film,
  Images,
  Maximize2,
  Play,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { MovieBackdrop } from "@/components/media/MovieBackdrop";
import { getBackdropImageUrl } from "@/lib/tmdb/image-urls";
import type { TmdbBackdropImage, TmdbTrailer } from "@/types";

interface MediaGallerySectionProps {
  movieId: number;
  movieTitle: string;
  tmdbId: number | null;
  primaryBackdropPath: string | null;
  trailers: TmdbTrailer[];
  onPlayTrailer: (trailer: TmdbTrailer) => void;
}

export function MediaGallerySection({
  movieId,
  movieTitle,
  tmdbId,
  primaryBackdropPath,
  trailers,
  onPlayTrailer,
}: MediaGallerySectionProps) {
  const initialBackdrops: TmdbBackdropImage[] = primaryBackdropPath
    ? [
        {
          filePath: primaryBackdropPath,
          url: getBackdropImageUrl(primaryBackdropPath, "w1280") ?? "",
          width: 1280,
          height: 720,
          aspectRatio: 1.778,
        },
      ]
    : [];

  const [backdrops, setBackdrops] =
    useState<TmdbBackdropImage[]>(initialBackdrops);
  const [loadedExtraBackdrops, setLoadedExtraBackdrops] = useState(false);
  const [loadingBackdrops, setLoadingBackdrops] = useState(false);
  const [activeViewerIndex, setActiveViewerIndex] = useState<number | null>(
    null
  );
  const [failedTrailerKeys, setFailedTrailerKeys] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    if (activeViewerIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveViewerIndex(null);
      } else if (e.key === "ArrowRight") {
        setActiveViewerIndex((prev) =>
          prev === null ? null : (prev + 1) % backdrops.length
        );
      } else if (e.key === "ArrowLeft") {
        setActiveViewerIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + backdrops.length) % backdrops.length
        );
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeViewerIndex, backdrops.length]);

  const handleLoadMoreBackdrops = async () => {
    if (loadedExtraBackdrops || loadingBackdrops || tmdbId === null) return;
    setLoadingBackdrops(true);
    try {
      const res = await fetch(`/api/movies/${movieId}/media`);
      if (res.ok) {
        const data = (await res.json()) as {
          backdrops: TmdbBackdropImage[];
        };
        if (Array.isArray(data.backdrops) && data.backdrops.length > 0) {
          const merged: TmdbBackdropImage[] = [];
          const seen = new Set<string>();
          for (const item of [...initialBackdrops, ...data.backdrops]) {
            if (!item.filePath || seen.has(item.filePath)) continue;
            seen.add(item.filePath);
            merged.push(item);
          }
          setBackdrops(merged);
        }
      }
    } catch {
      // keep existing backdrops on transient failure
    } finally {
      setLoadedExtraBackdrops(true);
      setLoadingBackdrops(false);
    }
  };

  if (trailers.length === 0 && backdrops.length === 0) {
    return null;
  }

  const activeBackdrop =
    activeViewerIndex !== null ? backdrops[activeViewerIndex] ?? null : null;

  return (
    <section aria-labelledby="media-gallery-heading" className="space-y-8">
      <h2
        id="media-gallery-heading"
        className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
      >
        Trailers &amp; Media
      </h2>

      {/* Videos & Trailers */}
      {trailers.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            <Film className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
            <span>Videos ({trailers.length})</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {trailers.slice(0, 6).map((trailer) => (
              <button
                key={trailer.id}
                type="button"
                onClick={() => onPlayTrailer(trailer)}
                aria-label={`Play ${trailer.name}`}
                className="group relative overflow-hidden rounded-xl bg-[#101117] text-left ring-1 ring-white/10 transition hover:ring-[#8B5CF6]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#171820]">
                  {failedTrailerKeys[trailer.key] ? (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#171820] to-[#08090D]">
                      <Film className="h-8 w-8 text-[#A1A1AA]/40" aria-hidden="true" />
                    </div>
                  ) : (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${trailer.key}/hqdefault.jpg`}
                        alt={`${movieTitle} — ${trailer.name}`}
                        loading="lazy"
                        onError={() =>
                          setFailedTrailerKeys((prev) => ({
                            ...prev,
                            [trailer.key]: true,
                          }))
                        }
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    </>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#08090D] via-[#08090D]/25 to-transparent" />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#8B5CF6]/90 text-white shadow-lg transition group-hover:scale-110 group-hover:bg-[#7C3AED]">
                      <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
                    </span>
                  </span>
                </div>
                <div className="p-3.5">
                  <p className="line-clamp-1 text-sm font-medium text-[#F8FAFC] group-hover:text-[#22D3EE]">
                    {trailer.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    {trailer.official ? "Official " : ""}
                    {trailer.type} · YouTube
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Backdrops Gallery */}
      {backdrops.length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              <Images className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
              <span>Backdrops ({backdrops.length})</span>
            </div>

            {tmdbId !== null && !loadedExtraBackdrops ? (
              <button
                type="button"
                onClick={handleLoadMoreBackdrops}
                disabled={loadingBackdrops}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#171820] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                {loadingBackdrops ? "Loading backdrops..." : "Load More Backdrops"}
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {backdrops.slice(0, 9).map((backdrop, idx) => (
              <button
                key={backdrop.filePath}
                type="button"
                onClick={() => setActiveViewerIndex(idx)}
                aria-label={`View ${movieTitle} backdrop ${idx + 1} full screen`}
                className="group relative overflow-hidden rounded-xl bg-[#101117] ring-1 ring-white/10 transition hover:ring-[#22D3EE]/50 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <MovieBackdrop
                  title={`${movieTitle} still ${idx + 1}`}
                  backdropPath={backdrop.filePath}
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="transition duration-300 group-hover:scale-105"
                />
                <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-black/60 p-1.5 text-[#F8FAFC] opacity-0 backdrop-blur-md transition group-hover:opacity-100 group-focus-visible:opacity-100">
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Fullscreen Lightbox Viewer */}
      {activeBackdrop ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${movieTitle} backdrop viewer`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4 backdrop-blur-md"
          onClick={() => setActiveViewerIndex(null)}
        >
          <div
            className="relative w-full max-w-6xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span>
                {movieTitle} — Backdrop {(activeViewerIndex ?? 0) + 1} of{" "}
                {backdrops.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveViewerIndex(null)}
                aria-label="Close backdrop viewer"
                className="rounded-lg bg-white/10 p-2 text-[#F8FAFC] transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="relative overflow-hidden rounded-2xl bg-[#101117] ring-1 ring-white/15">
              <MovieBackdrop
                title={`${movieTitle} backdrop ${(activeViewerIndex ?? 0) + 1}`}
                backdropPath={activeBackdrop.filePath}
                eager
                sizes="95vw"
              />

              {backdrops.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveViewerIndex((prev) =>
                        prev === null
                          ? 0
                          : (prev - 1 + backdrops.length) % backdrops.length
                      )
                    }
                    aria-label="Previous backdrop"
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/70 p-2.5 text-[#F8FAFC] backdrop-blur-md transition hover:bg-black/90 focus:outline-none focus:ring-2 focus:ring-white"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveViewerIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % backdrops.length
                      )
                    }
                    aria-label="Next backdrop"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/70 p-2.5 text-[#F8FAFC] backdrop-blur-md transition hover:bg-black/90 focus:outline-none focus:ring-2 focus:ring-white"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
