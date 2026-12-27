"use client";

import { Play, VideoOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { TmdbTrailer } from "@/types";

interface TrailerModalProps {
  isOpen: boolean;
  onClose: () => void;
  movieTitle: string;
  trailer: TmdbTrailer | null;
}

export function TrailerModal({
  isOpen,
  onClose,
  movieTitle,
  trailer,
}: TrailerModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !trailer) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${movieTitle} — ${trailer.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl overflow-hidden rounded-2xl bg-[#101117] shadow-2xl ring-1 ring-white/15"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0 pr-4">
            <h2 className="truncate text-sm font-semibold text-[#F8FAFC]">
              {movieTitle}
            </h2>
            <p className="truncate text-xs text-[#A1A1AA]">
              {trailer.name} ({trailer.official ? "Official" : "Video"}{" "}
              {trailer.type})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trailer modal"
            className="rounded-lg bg-[#171820] p-2 text-[#A1A1AA] transition hover:bg-white/10 hover:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative aspect-video w-full bg-black">
          <iframe
            src={trailer.embedUrl}
            title={`${movieTitle} — ${trailer.name}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}

interface TrailerPlayerButtonProps {
  movieTitle: string;
  trailer: TmdbTrailer | null;
  className?: string;
}

export function TrailerPlayerButton({
  movieTitle,
  trailer,
  className = "",
}: TrailerPlayerButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!trailer) {
    return (
      <span
        className={`inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#171820] px-3.5 py-2 text-xs font-medium text-[#A1A1AA] ${className}`}
      >
        <VideoOff className="h-4 w-4" aria-hidden="true" />
        Trailer unavailable
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${className}`}
      >
        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
        Watch {trailer.type}
      </button>
      <TrailerModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        movieTitle={movieTitle}
        trailer={trailer}
      />
    </>
  );
}
