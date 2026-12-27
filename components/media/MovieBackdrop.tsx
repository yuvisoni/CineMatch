"use client";

import Image from "next/image";
import { useState } from "react";
import {
  getBackdropImageUrl,
  sanitizeImagePath,
} from "@/lib/tmdb/image-urls";
import { ImageFallback } from "./ImageFallback";
import { ImageSkeleton } from "./ImageSkeleton";

interface MovieBackdropProps {
  title: string;
  backdropPath: string | null | undefined;
  priority?: boolean;
  eager?: boolean;
  sizes?: string;
  className?: string;
}

export function MovieBackdrop({
  title,
  backdropPath,
  priority = false,
  eager = false,
  sizes = "100vw",
  className = "",
}: MovieBackdropProps) {
  const safePath = sanitizeImagePath(backdropPath);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [retryState, setRetryState] = useState<{ path: string; count: number }>(
    { path: "", count: 0 }
  );
  const [failedPath, setFailedPath] = useState<string | null>(null);

  const retryCount =
    safePath && retryState.path === safePath ? retryState.count : 0;
  const isError = !safePath || failedPath === safePath;
  const isLoaded = Boolean(safePath && loadedPath === safePath);

  const handleImageError = () => {
    if (!safePath) return;
    if (retryCount < 1) {
      setTimeout(() => {
        setRetryState({ path: safePath, count: retryCount + 1 });
      }, 350);
    } else {
      setFailedPath(safePath);
    }
  };

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden bg-[var(--bg-secondary)] ${className}`}
    >
      {isError ? (
        <ImageFallback
          title={title}
          variant="backdrop"
          className="h-full w-full"
        />
      ) : (
        <>
          {!isLoaded && !priority && (
            <ImageSkeleton
              className="absolute inset-0 h-full w-full"
              label={`Loading backdrop for ${title}`}
            />
          )}
          <Image
            key={`${safePath}-${retryCount}`}
            src={getBackdropImageUrl(safePath, "w1280")!}
            alt={`${title} backdrop`}
            fill
            sizes={sizes}
            quality={75}
            loading={priority || eager ? "eager" : "lazy"}
            priority={priority}
            fetchPriority={priority ? "high" : undefined}
            onLoad={() => setLoadedPath(safePath)}
            onError={handleImageError}
            className={`object-cover object-center transition-opacity duration-500 ${
              isLoaded || priority ? "opacity-100" : "opacity-0"
            }`}
          />
        </>
      )}
    </div>
  );
}
