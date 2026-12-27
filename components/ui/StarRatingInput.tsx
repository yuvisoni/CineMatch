"use client";

import { Star, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

interface StarRatingInputProps {
  movieTitle: string;
  value: number | undefined;
  onRate: (rating: number) => void;
  onRemove?: () => void;
  compact?: boolean;
  hideClearButton?: boolean;
}

export function StarRatingInput({
  movieTitle,
  value,
  onRate,
  onRemove,
  compact = false,
  hideClearButton = false,
}: StarRatingInputProps) {
  const [hoverStar, setHoverStar] = useState<number | null>(null);
  const effectiveValue = hoverStar ?? value ?? 0;

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.min(5, Math.max(0.5, (value ?? 0) + 0.5));
      onRate(next);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      if (value && value <= 0.5 && onRemove) {
        onRemove();
      } else {
        const next = Math.max(0.5, (value ?? 1) - 0.5);
        onRate(next);
      }
    } else if ((e.key === "Delete" || e.key === "Backspace") && value && onRemove) {
      e.preventDefault();
      onRemove();
    }
  };

  const handleSelectValue = (candidate: number) => {
    if (value === candidate && onRemove) {
      onRemove();
    } else {
      onRate(candidate);
    }
  };

  const iconSize = compact ? "h-4 w-4" : "h-5 w-5";
  const slotSize = compact ? "h-6 w-5" : "h-8 w-7";

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      onMouseLeave={() => setHoverStar(null)}
    >
      <div
        role="group"
        aria-label={`Your rating for ${movieTitle}`}
        onKeyDown={handleKeyDown}
        className="flex items-center gap-0.5"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const halfVal = star - 0.5;
          const fullFilled = effectiveValue >= star;
          const halfFilled = !fullFilled && effectiveValue >= halfVal;
          const isHovering = hoverStar !== null;
          const fillClass = isHovering
            ? "fill-[#FBBF24]/85 text-[#FBBF24]"
            : "fill-[#FBBF24] text-[#FBBF24]";

          return (
            <div
              key={star}
              className={`relative inline-flex items-center justify-center ${slotSize}`}
            >
              {/* Visual star (full outline + full/half fill overlay) */}
              <Star
                className={`${iconSize} pointer-events-none text-[#A1A1AA]/45 transition-colors`}
                aria-hidden="true"
              />
              {fullFilled ? (
                <Star
                  className={`${iconSize} pointer-events-none absolute ${fillClass} transition-colors`}
                  aria-hidden="true"
                />
              ) : halfFilled ? (
                <Star
                  className={`${iconSize} pointer-events-none absolute ${fillClass} transition-colors`}
                  style={{ clipPath: "inset(0 50% 0 0)" }}
                  aria-hidden="true"
                />
              ) : null}

              {/* Accessible Left Half (x.5) hit zone */}
              <button
                type="button"
                onMouseEnter={() => setHoverStar(halfVal)}
                onFocus={() => setHoverStar(halfVal)}
                onBlur={() => setHoverStar(null)}
                onClick={() => handleSelectValue(halfVal)}
                aria-label={`Rate ${halfVal.toFixed(1)} out of 5 stars${
                  value === halfVal ? " (click to remove)" : ""
                }`}
                aria-pressed={value === halfVal}
                className="absolute inset-y-0 left-0 w-1/2 rounded-l focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />

              {/* Accessible Right Half (x.0) hit zone */}
              <button
                type="button"
                onMouseEnter={() => setHoverStar(star)}
                onFocus={() => setHoverStar(star)}
                onBlur={() => setHoverStar(null)}
                onClick={() => handleSelectValue(star)}
                aria-label={`Rate ${star} out of 5 star${star > 1 ? "s" : ""}${
                  value === star ? " (click to remove)" : ""
                }`}
                aria-pressed={value === star}
                className="absolute inset-y-0 right-0 w-1/2 rounded-r focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
          );
        })}
      </div>

      <span className="min-w-[3.75rem] text-xs font-medium text-[#A1A1AA]">
        {hoverStar !== null && hoverStar !== value
          ? `${hoverStar.toFixed(1)} / 5`
          : value
            ? `Rated ${value.toFixed(1)}`
            : compact
              ? "Unrated"
              : "Rate (0.5–5.0)"}
      </span>

      {value && onRemove && !hideClearButton ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove your rating for ${movieTitle}`}
          className="inline-flex items-center gap-1 rounded-md bg-white/8 px-2 py-1 text-[11px] font-medium text-[#A1A1AA] transition hover:bg-white/14 hover:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
        >
          <X className="h-3 w-3" aria-hidden="true" />
          <span>Clear</span>
        </button>
      ) : null}
    </div>
  );
}
