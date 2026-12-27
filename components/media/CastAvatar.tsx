"use client";

import Image from "next/image";
import { useState } from "react";
import { sanitizeImagePath, tmdbProfileLoader } from "@/lib/tmdb/image-urls";
import { ImageFallback } from "./ImageFallback";
import { ImageSkeleton } from "./ImageSkeleton";

interface CastAvatarProps {
  name: string;
  character?: string;
  profilePath: string | null | undefined;
  sizes?: string;
  className?: string;
}

export function CastAvatar({
  name,
  character,
  profilePath,
  sizes = "96px",
  className = "",
}: CastAvatarProps) {
  const safePath = sanitizeImagePath(profilePath);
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
      className={`relative aspect-square w-20 overflow-hidden rounded-full border border-white/10 bg-[var(--bg-elevated)] ${className}`}
    >
      {isError ? (
        <ImageFallback
          title={name}
          variant="avatar"
          className="h-full w-full"
        />
      ) : (
        <>
          {!isLoaded && (
            <ImageSkeleton
              className="absolute inset-0 h-full w-full rounded-full"
              label={`Loading photograph for ${name}`}
            />
          )}
          <Image
            key={`${safePath}-${retryCount}`}
            loader={tmdbProfileLoader}
            src={safePath}
            alt={character ? `${name} as ${character}` : name}
            fill
            sizes={sizes}
            loading="lazy"
            onLoad={() => setLoadedPath(safePath)}
            onError={handleImageError}
            className={`object-cover object-top transition-opacity duration-300 ${
              isLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        </>
      )}
    </div>
  );
}
