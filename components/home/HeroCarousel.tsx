"use client";

import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Pause,
  Play,
  Star,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import type { HeroSlideMovie } from "@/components/home/types";
import { MovieBackdrop } from "@/components/media/MovieBackdrop";
import { getBackdropImageUrl } from "@/lib/tmdb/image-urls";
import type { TmdbTrailer } from "@/types";

interface HeroCarouselProps {
  slides: HeroSlideMovie[];
  isOverlayOpen?: boolean;
  isInWatchlist: (movieId: number) => boolean;
  onToggleWatchlist: (movie: HeroSlideMovie) => void;
  onQuickView: (movie: HeroSlideMovie) => void;
  onWatchTrailer: (title: string, trailer: TmdbTrailer) => void;
}

const ROTATION_INTERVAL_MS = 6000;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    queueMicrotask(update);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return reduced;
}

export function HeroCarousel({
  slides,
  isOverlayOpen = false,
  isInWatchlist,
  onToggleWatchlist,
  onQuickView,
  onWatchTrailer,
}: HeroCarouselProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [slideState, setSlideState] = useState<{
    active: number;
    prev: number | null;
  }>({ active: 0, prev: null });
  const [cycleId, setCycleId] = useState(0);
  const [isPausedManual, setIsPausedManual] = useState(false);
  const [isKeyboardPaused, setIsKeyboardPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [allowReducedMotionPlay, setAllowReducedMotionPlay] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastModalityRef = useRef<"pointer" | "keyboard">("pointer");
  const elapsedMsRef = useRef(0);
  const lastCycleRef = useRef(0);
  const progressFillRef = useRef<HTMLSpanElement | null>(null);

  const slideCount = slides.length;
  const safeIndex = slideCount > 0 ? slideState.active % slideCount : 0;
  const safePrevIndex =
    slideCount > 0 && slideState.prev !== null
      ? slideState.prev % slideCount
      : null;
  const current = slides[safeIndex];

  const isReducedMotionPaused =
    Boolean(prefersReducedMotion) && !allowReducedMotionPlay;
  const isPaused =
    slideCount <= 1 ||
    isPausedManual ||
    isKeyboardPaused ||
    isOverlayOpen ||
    isTabHidden ||
    isReducedMotionPaused;

  // Track global input modality so pointer clicks never get misclassified as keyboard focus
  useEffect(() => {
    const handlePointerDown = () => {
      lastModalityRef.current = "pointer";
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === "Tab" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "Enter" ||
        e.key === " "
      ) {
        lastModalityRef.current = "keyboard";
      }
    };
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, []);

  // Pause autoplay when tab/page is hidden and resume when visible
  useEffect(() => {
    const handleVisibility = () => {
      setIsTabHidden(document.hidden);
    };
    queueMicrotask(handleVisibility);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Defer preloading ONLY the upcoming slide cleanly right before rotation when active
  useEffect(() => {
    if (isPaused || slideCount <= 1 || typeof window === "undefined") return;
    const nextIdx = (safeIndex + 1) % slideCount;
    const url = getBackdropImageUrl(slides[nextIdx]?.backdropPath, "w1280");
    if (!url) return;

    const preloadTimer = window.setTimeout(() => {
      const img = new window.Image();
      img.decoding = "async";
      img.src = url;
    }, 5200);

    return () => window.clearTimeout(preloadTimer);
  }, [isPaused, safeIndex, slideCount, slides]);

  const goToSlide = useCallback(
    (targetIndex: number) => {
      if (slideCount <= 1) return;
      const normalized =
        ((targetIndex % slideCount) + slideCount) % slideCount;
      elapsedMsRef.current = 0;
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = "scaleX(0)";
      }
      setSlideState((prev) => ({
        active: normalized,
        prev: prev.active % slideCount,
      }));
      setCycleId((c) => c + 1);
    },
    [slideCount]
  );

  const goNext = useCallback(() => {
    goToSlide(safeIndex + 1);
  }, [goToSlide, safeIndex]);

  const goPrev = useCallback(() => {
    goToSlide(safeIndex - 1);
  }, [goToSlide, safeIndex]);

  // Synchronized 6-second autoplay timer and GPU-composited progress indicator
  useEffect(() => {
    if (lastCycleRef.current !== cycleId) {
      lastCycleRef.current = cycleId;
      elapsedMsRef.current = 0;
    }

    const applyProgress = (elapsed: number) => {
      const ratio = Math.min(1, Math.max(0, elapsed / ROTATION_INTERVAL_MS));
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${ratio})`;
      }
    };

    if (isPaused || slideCount <= 1) {
      applyProgress(elapsedMsRef.current);
      return;
    }

    const initialElapsed =
      elapsedMsRef.current >= ROTATION_INTERVAL_MS ? 0 : elapsedMsRef.current;
    const remainingMs = Math.max(16, ROTATION_INTERVAL_MS - initialElapsed);
    const startedAt = performance.now();

    applyProgress(initialElapsed);

    let rafId = 0;
    const tick = (now: number) => {
      const currentElapsed = initialElapsed + Math.max(0, now - startedAt);
      applyProgress(currentElapsed);
      if (currentElapsed < ROTATION_INTERVAL_MS) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    const timeoutId = window.setTimeout(() => {
      elapsedMsRef.current = 0;
      setSlideState((prev) => ({
        active: (prev.active + 1) % slideCount,
        prev: prev.active % slideCount,
      }));
      setCycleId((c) => c + 1);
    }, remainingMs);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      const delta = performance.now() - startedAt;
      elapsedMsRef.current = Math.min(
        ROTATION_INTERVAL_MS,
        initialElapsed + Math.max(0, delta)
      );
    };
  }, [cycleId, isPaused, slideCount]);

  const handleTogglePlayPause = useCallback(() => {
    if (isPaused) {
      setIsPausedManual(false);
      setIsKeyboardPaused(false);
      if (prefersReducedMotion) {
        setAllowReducedMotionPlay(true);
      }
    } else {
      setIsPausedManual(true);
    }
  }, [isPaused, prefersReducedMotion]);

  const handleResumeFromKeyboard = useCallback(() => {
    setIsPausedManual(false);
    setIsKeyboardPaused(false);
    if (prefersReducedMotion) {
      setAllowReducedMotionPlay(true);
    }
  }, [prefersReducedMotion]);

  const handleFocusCapture = useCallback((e: FocusEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.dataset.heroControl === "resume") return;
    const isFocusVisible = (() => {
      try {
        return target.matches(":focus-visible");
      } catch {
        return false;
      }
    })();
    if (lastModalityRef.current === "keyboard" || isFocusVisible) {
      setIsKeyboardPaused(true);
    }
  }, []);

  const handleBlurCapture = useCallback((e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsKeyboardPaused(false);
    }
  }, []);

  const handleTabListKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      }
    },
    [goNext, goPrev]
  );

  if (!current) {
    return null;
  }

  const inWatchlist = isInWatchlist(current.movieId);
  const displayRating =
    current.tmdbRating !== null
      ? `${current.tmdbRating.toFixed(1)}`
      : current.voteAverage.toFixed(1);

  return (
    <section
      id="hero"
      aria-roledescription="carousel"
      aria-label="Featured films"
      data-active-index={safeIndex}
      data-active-movie-id={current.movieId}
      data-autoplay-paused={isPaused ? "true" : "false"}
      onPointerDownCapture={() => {
        lastModalityRef.current = "pointer";
      }}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      onTouchStart={(e) => {
        lastModalityRef.current = "pointer";
        const t = e.touches[0];
        if (t) {
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }
      }}
      onTouchEnd={(e) => {
        if (!touchStartRef.current) return;
        const t = e.changedTouches[0];
        if (t) {
          const deltaX = t.clientX - touchStartRef.current.x;
          const deltaY = t.clientY - touchStartRef.current.y;
          if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY)) {
            if (deltaX > 0) goPrev();
            else goNext();
          }
        }
        touchStartRef.current = null;
      }}
      className="relative h-[74vh] min-h-[540px] max-h-[860px] w-full overflow-hidden bg-[#08090D]"
    >
      {/* Crossfading Full-Width Backdrop Stack (mounts ONLY active & exiting slide to protect initial LCP bandwidth) */}
      <div className="absolute inset-0">
        {slides.map((slide, idx) => {
          const isCurrent = idx === safeIndex;
          const isPrevious = safePrevIndex !== null && idx === safePrevIndex;
          if (!isCurrent && !isPrevious) return null;
          return (
            <div
              key={slide.movieId}
              aria-hidden={!isCurrent}
              className={`absolute inset-0 ${
                prefersReducedMotion
                  ? ""
                  : "transition-opacity duration-[850ms] ease-out"
              } ${
                isCurrent ? "z-[1] opacity-100" : "z-0 pointer-events-none opacity-0"
              }`}
            >
              <div
                className={`h-full w-full ${
                  prefersReducedMotion
                    ? ""
                    : "transition-transform duration-[6500ms] ease-linear"
                }`}
                style={{
                  transform:
                    prefersReducedMotion || !isCurrent
                      ? "scale(1)"
                      : isPaused
                        ? "scale(1.015)"
                        : "scale(1.055)",
                }}
              >
                <MovieBackdrop
                  title={slide.cleanTitle}
                  backdropPath={slide.backdropPath}
                  priority={idx === 0}
                  eager
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 1080px, 1200px"
                  className="h-full w-full rounded-none"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Cinematic Left + Bottom Readability Gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-r from-[#08090D] via-[#08090D]/75 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-[#08090D] via-[#08090D]/35 to-transparent"
      />

      {/* Foreground Movie Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1440px] flex-col justify-end px-4 pb-16 pt-24 sm:px-8 sm:pb-20 lg:px-12">
        <div
          key={`meta-${current.movieId}`}
          className="max-w-2xl space-y-4 transition-opacity duration-300"
        >
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#22D3EE]">
              Featured Movie
            </p>

            <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl lg:text-6xl">
              {current.cleanTitle}
            </h1>

            {/* Metadata Strip */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#F8FAFC]">
                <Star
                  className="h-4 w-4 fill-[#FBBF24] text-[#FBBF24]"
                  aria-hidden="true"
                />
                {displayRating}
              </span>
              {current.year ? <span>{current.year}</span> : null}
              {current.runtime ? <span>{current.runtime} min</span> : null}
              {current.genres.length > 0 ? (
                <span className="text-[#F8FAFC]/85">
                  {current.genres.slice(0, 3).join(" · ")}
                </span>
              ) : null}
            </div>

            {current.overview ? (
              <p className="line-clamp-3 max-w-xl text-sm leading-relaxed text-[#E4E4E7] sm:text-base">
                {current.overview}
              </p>
            ) : null}

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {current.trailer ? (
                <button
                  type="button"
                  onClick={() =>
                    onWatchTrailer(current.cleanTitle, current.trailer!)
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:bg-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Watch Trailer
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => onQuickView(current)}
                className="inline-flex items-center gap-2 rounded-lg bg-white/12 px-5 py-2.5 text-sm font-semibold text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
              >
                <Info className="h-4 w-4" aria-hidden="true" />
                More Info
              </button>

              <button
                type="button"
                onClick={() => onToggleWatchlist(current)}
                aria-label={
                  inWatchlist
                    ? `In Watchlist — remove ${current.cleanTitle}`
                    : `Add to Watchlist — ${current.cleanTitle}`
                }
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium backdrop-blur-md transition focus:outline-none focus:ring-2 focus:ring-white ${
                  inWatchlist
                    ? "bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40"
                    : "bg-white/10 text-[#F8FAFC] hover:bg-white/18"
                }`}
              >
                {inWatchlist ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{inWatchlist ? "In Watchlist" : "Add to Watchlist"}</span>
              </button>
            </div>
          </div>

        {/* Bottom Controls: Indicators + Prev/Next + Play/Pause */}
        {slideCount > 1 ? (
          <div className="mt-8 flex items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Select featured movie"
              onKeyDown={handleTabListKeyDown}
              className="flex items-center gap-1"
            >
              {slides.map((slide, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <button
                    key={slide.movieId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Show ${slide.cleanTitle}`}
                    onClick={() => {
                      if (lastModalityRef.current === "pointer") {
                        setIsKeyboardPaused(false);
                      }
                      goToSlide(idx);
                    }}
                    className="group relative flex h-7 min-w-[24px] items-center justify-center rounded-full px-1 transition-all focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  >
                    <span
                      className={`relative block h-2 overflow-hidden rounded-full transition-all ${
                        isActive ? "bg-white/25" : "bg-white/20 group-hover:bg-white/35"
                      }`}
                      style={{ width: isActive ? "2.75rem" : "0.75rem" }}
                    >
                      {isActive ? (
                        <span
                          ref={progressFillRef}
                          data-hero-progress="active"
                          style={{
                            transform: "scaleX(0)",
                            transformOrigin: "left center",
                            willChange: "transform",
                          }}
                          className="absolute inset-0 rounded-full bg-[#8B5CF6]"
                        />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {isKeyboardPaused && !isOverlayOpen ? (
                <button
                  type="button"
                  data-hero-control="resume"
                  onClick={handleResumeFromKeyboard}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#7C3AED] px-3 text-xs font-semibold text-white shadow-md backdrop-blur-md transition hover:bg-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </button>
              ) : null}

              <button
                type="button"
                data-hero-control="play-pause"
                onClick={handleTogglePlayPause}
                aria-pressed={isPaused}
                aria-label={isPaused ? "Resume slideshow" : "Pause slideshow"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                {isPaused ? (
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                ) : (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (lastModalityRef.current === "pointer") {
                    setIsKeyboardPaused(false);
                  }
                  goPrev();
                }}
                aria-label="Previous featured movie"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (lastModalityRef.current === "pointer") {
                    setIsKeyboardPaused(false);
                  }
                  goNext();
                }}
                aria-label="Next featured movie"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
