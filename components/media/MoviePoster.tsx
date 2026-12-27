"use client";

import { RotateCcw } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import type { ClientEnrichmentStatus } from "@/lib/tmdb/client-enrichment-store";
import {
  getPosterImageUrl,
  sanitizeImagePath,
  type PosterSize,
} from "@/lib/tmdb/image-urls";
import { ImageFallback } from "./ImageFallback";
import { ImageSkeleton } from "./ImageSkeleton";

interface MoviePosterProps {
  title: string;
  posterPath: string | null | undefined;
  year?: number | null;
  size?: PosterSize;
  priority?: boolean;
  sizes?: string;
  enrichmentStatus?: ClientEnrichmentStatus;
  onRetryEnrich?: () => void;
  className?: string;
}

const MAX_IMAGE_RETRIES = 2;

export function MoviePoster({
  title,
  posterPath,
  year,
  size = "w500",
  priority = false,
  sizes = "(max-width: 640px) 44vw, (max-width: 1024px) 24vw, 220px",
  enrichmentStatus,
  onRetryEnrich,
  className = "",
}: MoviePosterProps) {
  const safePath = sanitizeImagePath(posterPath);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [retryState, setRetryState] = useState<{ path: string; count: number }>(
    { path: "", count: 0 }
  );
  const [failedPath, setFailedPath] = useState<string | null>(null);

  const retryCount =
    safePath && retryState.path === safePath ? retryState.count : 0;
  const imageLoadFailed = Boolean(safePath && failedPath === safePath);
  const isLoaded = Boolean(safePath && loadedPath === safePath);

  const isMetadataPending =
    !safePath &&
    (enrichmentStatus === "idle" || enrichmentStatus === "loading");

  const isConfirmedMissing =
    !safePath &&
    !isMetadataPending &&
    enrichmentStatus !== "unavailable";

  const isTemporaryFailure =
    imageLoadFailed || (!safePath && enrichmentStatus === "unavailable");

  const handleImageError = () => {
    if (!safePath) return;
    if (retryCount < MAX_IMAGE_RETRIES) {
      const delayMs = 350 * 2 ** retryCount;
      setTimeout(() => {
        setRetryState({ path: safePath, count: retryCount + 1 });
      }, delayMs);
    } else {
      setFailedPath(safePath);
    }
  };

  const handleManualRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (safePath) {
      setFailedPath(null);
      setRetryState({ path: safePath, count: retryCount + 1 });
    } else if (onRetryEnrich) {
      onRetryEnrich();
    }
  };

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-elevated)] ${className}`}
    >
      {isMetadataPending ? (
        <ImageSkeleton
          className="h-full w-full"
          label={`Fetching metadata for ${title}`}
        />
      ) : isConfirmedMissing ? (
        <ImageFallback
          title={title}
          subtitle={year ? String(year) : undefined}
          variant="poster"
          className="h-full w-full"
        />
      ) : isTemporaryFailure ? (
        <div className="relative h-full w-full">
          <ImageFallback
            title={title}
            subtitle={year ? String(year) : undefined}
            variant="poster"
            className="h-full w-full"
          />
          {(safePath || onRetryEnrich) ? (
            <button
              type="button"
              onClick={handleManualRetry}
              aria-label={`Retry loading poster for ${title}`}
              className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-[#F8FAFC] ring-1 ring-white/20 backdrop-blur-md transition hover:bg-black/90"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {!isLoaded && !priority && (
            <ImageSkeleton
              className="absolute inset-0 h-full w-full"
              label={`Loading poster for ${title}`}
            />
          )}
          <Image
            key={`${safePath}-${retryCount}`}
            src={getPosterImageUrl(safePath, size)!}
            alt={`${title} poster`}
            fill
            sizes={sizes}
            quality={75}
            loading={priority ? "eager" : "lazy"}
            priority={priority}
            fetchPriority={priority ? "high" : undefined}
            onLoad={() => {
              setLoadedPath(safePath);
              if (failedPath === safePath) setFailedPath(null);
            }}
            onError={handleImageError}
            className={`object-cover transition-opacity duration-300 ${
              isLoaded || priority ? "opacity-100" : "opacity-0"
            }`}
          />
        </>
      )}
    </div>
  );
}
