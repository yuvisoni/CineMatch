"use client";

import {
  AlertCircle,
  Bookmark,
  CloudUpload,
  Heart,
  Loader2,
  Star,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  deferGuestMigrationLater,
  dismissGuestMigrationKeepCloud,
  executeGuestMigration,
  useUserPreferences,
} from "@/lib/state/user-preferences-store";

export function GuestMigrationModal() {
  const { pendingMigrationPrompt } = useUserPreferences();
  const [overwriteConflicts, setOverwriteConflicts] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!pendingMigrationPrompt) return null;

  const { guestWatchlistCount, guestFavoritesCount, guestRatingsCount } =
    pendingMigrationPrompt;

  const handleMerge = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    const result = await executeGuestMigration(overwriteConflicts);
    if (!result.ok) {
      setErrorMessage(result.message);
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-migration-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-[#101117] p-6 shadow-2xl ring-1 ring-white/15 sm:p-7">
        <button
          type="button"
          onClick={() => deferGuestMigrationLater()}
          disabled={submitting}
          aria-label="Decide later"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#A1A1AA] transition hover:bg-white/10 hover:text-white disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="space-y-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#8B5CF6]/20 text-[#C4B5FD] ring-1 ring-[#8B5CF6]/35">
            <CloudUpload className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <h2
              id="guest-migration-title"
              className="text-xl font-bold tracking-tight text-[#F8FAFC]"
            >
              Bring your saved movies with you
            </h2>
            <p className="text-sm leading-relaxed text-[#A1A1AA]">
              We found preferences saved locally in this browser before you signed
              in. Would you like to merge them into your CineMatch account?
            </p>
          </div>

          {/* Genuine Guest Item Counts */}
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl bg-[#171820] p-3 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] text-[#A1A1AA]">
                <Bookmark className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                <span>Watchlist</span>
              </div>
              <p className="mt-1 text-lg font-bold text-[#F8FAFC]">
                {guestWatchlistCount}
              </p>
            </div>

            <div className="rounded-xl bg-[#171820] p-3 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] text-[#A1A1AA]">
                <Heart className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                <span>Favourites</span>
              </div>
              <p className="mt-1 text-lg font-bold text-[#F8FAFC]">
                {guestFavoritesCount}
              </p>
            </div>

            <div className="rounded-xl bg-[#171820] p-3 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] text-[#A1A1AA]">
                <Star className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                <span>Rated</span>
              </div>
              <p className="mt-1 text-lg font-bold text-[#F8FAFC]">
                {guestRatingsCount}
              </p>
            </div>
          </div>

          {guestRatingsCount > 0 ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#171820] p-3 text-xs text-[#E4E4E7]">
              <input
                type="checkbox"
                checked={overwriteConflicts}
                onChange={(e) => setOverwriteConflicts(e.target.checked)}
                disabled={submitting}
                className="mt-0.5 h-4 w-4 rounded accent-[#8B5CF6]"
              />
              <span>
                Overwrite existing cloud ratings if both guest and account rated the
                same film (otherwise your existing account ratings are preserved).
              </span>
            </label>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-500/12 p-3 text-xs text-rose-300 ring-1 ring-rose-500/30"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void handleMerge()}
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#7C3AED] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Merging into your account...</span>
                </>
              ) : (
                <span>Merge with my account</span>
              )}
            </button>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => dismissGuestMigrationKeepCloud()}
                disabled={submitting}
                className="rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-medium text-[#E4E4E7] ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-50"
              >
                Keep account data only
              </button>

              <button
                type="button"
                onClick={() => deferGuestMigrationLater()}
                disabled={submitting}
                className="rounded-xl bg-transparent px-4 py-2.5 text-xs font-medium text-[#A1A1AA] ring-1 ring-white/10 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
              >
                Decide later
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
