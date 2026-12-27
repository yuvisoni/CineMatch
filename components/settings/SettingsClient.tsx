"use client";

import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Cloud,
  Edit3,
  HardDrive,
  Heart,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Star,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AuthAvatar } from "@/components/auth/AuthAvatar";
import { useAuth, type AuthUserSummary } from "@/components/auth/AuthProvider";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { WatchlistDrawer } from "@/components/movies/WatchlistDrawer";
import { SearchOverlay } from "@/components/search/SearchOverlay";
import type { ProfileRecord } from "@/lib/auth/profile";
import { validateDisplayName } from "@/lib/auth/validation";
import { computeLibraryCounts } from "@/lib/library/library-utils";
import {
  refreshCloudPreferences,
  useUserPreferences,
} from "@/lib/state/user-preferences-store";

interface SettingsClientProps {
  initialConfigured: boolean;
  initialUser: AuthUserSummary | null;
  initialProfile: ProfileRecord | null;
}

function formatProviderLabel(provider: string): string {
  if (provider === "google") return "Google OAuth";
  if (provider === "email") return "Email & Password";
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

function formatTimestamp(ms: number | null): string {
  if (!ms) return "Not yet synced this session";
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(ms));
}

export function SettingsClient({
  initialConfigured,
  initialUser,
  initialProfile,
}: SettingsClientProps) {
  const router = useRouter();
  const { status, configured, user, profile, refreshAuth, signOut } = useAuth();
  const {
    hydrated,
    mode,
    cloudSyncing,
    lastSyncedAt,
    syncError,
    pendingMigrationPrompt,
    watchlist,
    favorites,
    ratings,
    toggleWatchlist,
    clearWatchlist,
  } = useUserPreferences();

  const resolvedConfigured = status === "loading" ? initialConfigured : configured;
  const resolvedUser = status === "loading" ? initialUser : user;
  const resolvedProfile =
    status === "loading" ? initialProfile : profile ?? initialProfile;
  const isAuthenticated =
    status === "authenticated"
      ? Boolean(resolvedUser)
      : status === "loading" && Boolean(initialUser);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(
    initialProfile?.display_name ?? ""
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"watchlist" | "favorites">(
    "watchlist"
  );

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 3000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const counts = useMemo(
    () => computeLibraryCounts({ watchlist, favorites, ratings }),
    [favorites, ratings, watchlist]
  );

  const avgRating = useMemo(() => {
    const vals = Object.values(ratings);
    if (vals.length === 0) return null;
    const sum = vals.reduce((acc, n) => acc + n, 0);
    return (sum / vals.length).toFixed(2);
  }, [ratings]);

  const displayName =
    resolvedProfile?.display_name ||
    resolvedUser?.email?.split("@")[0] ||
    "Guest Explorer";

  const handleSaveDisplayName = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingName) return;

    const err = validateDisplayName(nameDraft);
    setNameError(err);
    if (err) return;

    setSavingName(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: nameDraft.trim() }),
      });
      const payload = (await res.json()) as {
        profile?: ProfileRecord;
        error?: { message?: string };
      };
      if (!res.ok || !payload.profile) {
        setNameError(
          payload.error?.message ?? "Unable to update display name right now."
        );
        return;
      }

      setEditingName(false);
      setFeedback("Display name updated");
      await refreshAuth();
    } catch {
      setNameError("Network error while saving your display name.");
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <Navbar
        activeSection="settings"
        watchlistCount={watchlist.length}
        hasPreferences={Object.keys(ratings).length >= 3}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenWatchlist={() => {
          setDrawerTab("watchlist");
          setWatchlistOpen(true);
        }}
        onOpenFavorites={() => {
          setDrawerTab("favorites");
          setWatchlistOpen(true);
        }}
      />

      <main className="mx-auto max-w-4xl space-y-6 px-4 pb-16 pt-28 sm:px-8">
        <header className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
            Preferences & Identity
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC]">
            Account Settings
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Manage your profile identity, cloud synchronization state, and
            saved cinema library statistics.
          </p>
        </header>

        {/* Identity Section */}
        {isAuthenticated && resolvedUser ? (
          <section
            aria-label="Account profile"
            className="space-y-5 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10 sm:p-7"
          >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <AuthAvatar
                  name={displayName}
                  email={resolvedUser.email}
                  avatarUrl={resolvedProfile?.avatar_url}
                  size="lg"
                />
                <div className="min-w-0 space-y-1">
                  <h2 className="truncate text-xl font-bold text-[#F8FAFC]">
                    {displayName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A1A1AA]">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                      {resolvedUser.email ?? "Verified Member"}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck
                        className="h-3.5 w-3.5 text-[#22D3EE]"
                        aria-hidden="true"
                      />
                      {formatProviderLabel(resolvedUser.provider)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(resolvedProfile?.display_name ?? displayName);
                    setNameError(null);
                    setEditingName((v) => !v);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{editingName ? "Cancel" : "Edit Display Name"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (signingOut) return;
                    setSigningOut(true);
                    void signOut("/login?message=signed_out");
                  }}
                  disabled={signingOut}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-400/30 transition hover:bg-rose-500/25 disabled:opacity-60"
                >
                  {signingOut ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            {editingName ? (
              <form
                onSubmit={(e) => void handleSaveDisplayName(e)}
                className="space-y-3 border-t border-white/10 pt-5"
              >
                <label
                  htmlFor="settings-display-name"
                  className="block text-xs font-semibold text-[#F8FAFC]"
                >
                  Display Name
                </label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="flex-1 space-y-1.5">
                    <input
                      id="settings-display-name"
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      disabled={savingName}
                      className="w-full rounded-xl bg-[#171820] px-4 py-2.5 text-sm text-[#F8FAFC] ring-1 ring-white/12 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                    />
                    {nameError ? (
                      <p role="alert" className="text-xs text-rose-400">
                        {nameError}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="submit"
                    disabled={savingName}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7C3AED] disabled:opacity-60"
                  >
                    {savingName ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>{savingName ? "Saving..." : "Save Name"}</span>
                  </button>
                </div>
              </form>
            ) : null}
          </section>
        ) : (
          <section
            aria-label="Guest mode account overview"
            data-testid="settings-guest-banner"
            className="space-y-4 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10 sm:p-7"
          >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#171820] text-[#22D3EE] ring-1 ring-white/12">
                  <HardDrive className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    Browsing in Guest Mode
                  </h2>
                  <p className="max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                    Your watchlist, favourites, and ratings are safely stored in
                    this browser. Sign in to synchronize your library across
                    devices and preserve it to your CineMatch account.
                  </p>
                  {!resolvedConfigured ? (
                    <p className="text-xs text-amber-300">
                      Authentication service is not configured in this
                      environment.
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Link
                  href="/login?next=%2Fsettings"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] transition hover:bg-white/18"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign In</span>
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#7C3AED]"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create Account</span>
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Cloud Synchronization Status */}
        <section
          aria-label="Cloud synchronization status"
          className="rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                {mode === "authenticated" ? (
                  cloudSyncing ? (
                    <Loader2
                      className="h-4 w-4 animate-spin text-[#22D3EE]"
                      aria-hidden="true"
                    />
                  ) : syncError ? (
                    <AlertCircle
                      className="h-4 w-4 text-rose-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <Cloud className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  )
                ) : (
                  <HardDrive className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
                )}
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Cloud Synchronisation
                </h2>
              </div>

              {mode === "authenticated" ? (
                <div className="space-y-1 text-xs text-[#A1A1AA]">
                  <p>
                    Status:{" "}
                    <strong className="font-semibold text-[#F8FAFC]">
                      {cloudSyncing
                        ? "Synchronising..."
                        : syncError
                          ? "Sync Attention Needed"
                          : "Connected & Synchronised"}
                    </strong>{" "}
                    · Last updated: {formatTimestamp(lastSyncedAt)}
                  </p>
                  {syncError ? (
                    <p role="alert" className="text-rose-400">
                      {syncError}
                    </p>
                  ) : null}
                  {pendingMigrationPrompt ? (
                    <p className="text-[#C4B5FD]">
                      Unmerged browser items detected (
                      {pendingMigrationPrompt.guestWatchlistCount} watchlist,{" "}
                      {pendingMigrationPrompt.guestFavoritesCount} favourites,{" "}
                      {pendingMigrationPrompt.guestRatingsCount} rated).
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-[#A1A1AA]">
                  Active Storage: <strong className="text-[#F8FAFC]">Local Browser Storage</strong>{" "}
                  — Sign in with Google or email to enable cross-device sync.
                </p>
              )}
            </div>

            {mode === "authenticated" ? (
              <button
                type="button"
                onClick={() => void refreshCloudPreferences(undefined, true)}
                disabled={cloudSyncing}
                className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-[#171820] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10 disabled:opacity-60 sm:self-auto"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${cloudSyncing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Sync Now</span>
              </button>
            ) : null}
          </div>
        </section>

        {/* Library Statistics Summary (non-destructive) */}
        <section
          aria-label="Library statistics"
          className="space-y-4 rounded-2xl bg-[#101117] p-6 ring-1 ring-white/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Library Statistics
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Live totals across your saved movies and personal ratings.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/profile"
                className="rounded-lg bg-[#171820] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/10 hover:bg-white/10"
              >
                Taste Profile
              </Link>
              <Link
                href="/library"
                className="rounded-lg bg-[#8B5CF6]/15 px-3.5 py-2 text-xs font-semibold text-[#C4B5FD] ring-1 ring-[#8B5CF6]/35 hover:bg-[#8B5CF6]/25"
              >
                Open My Library
              </Link>
              <Link
                href="/for-you"
                className="rounded-lg bg-[#171820] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] ring-1 ring-white/10 hover:bg-white/10"
              >
                For You Studio
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[#171820] p-4">
              <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                <Layers className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                <span>All Saved</span>
              </div>
              {hydrated ? (
                <p
                  data-testid="settings-stat-all"
                  className="mt-1.5 text-xl font-bold text-[#F8FAFC]"
                >
                  {counts.all}
                </p>
              ) : (
                <div className="mt-2 h-6 w-10 animate-pulse rounded bg-white/10" />
              )}
            </div>

            <div className="rounded-xl bg-[#171820] p-4">
              <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                <Bookmark className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                <span>Watchlist</span>
              </div>
              {hydrated ? (
                <p
                  data-testid="settings-stat-watchlist"
                  className="mt-1.5 text-xl font-bold text-[#F8FAFC]"
                >
                  {counts.watchlist}
                </p>
              ) : (
                <div className="mt-2 h-6 w-10 animate-pulse rounded bg-white/10" />
              )}
            </div>

            <div className="rounded-xl bg-[#171820] p-4">
              <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                <Heart className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                <span>Favourites</span>
              </div>
              {hydrated ? (
                <p
                  data-testid="settings-stat-favorites"
                  className="mt-1.5 text-xl font-bold text-[#F8FAFC]"
                >
                  {counts.favorites}
                </p>
              ) : (
                <div className="mt-2 h-6 w-10 animate-pulse rounded bg-white/10" />
              )}
            </div>

            <div className="rounded-xl bg-[#171820] p-4">
              <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                <Star className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                <span>Rated Movies</span>
              </div>
              {hydrated ? (
                <p
                  data-testid="settings-stat-rated"
                  className="mt-1.5 text-xl font-bold text-[#F8FAFC]"
                >
                  {counts.rated}
                  {avgRating ? (
                    <span className="ml-2 text-xs font-normal text-[#A1A1AA]">
                      (avg {avgRating})
                    </span>
                  ) : null}
                </p>
              ) : (
                <div className="mt-2 h-6 w-10 animate-pulse rounded bg-white/10" />
              )}
            </div>
          </div>
        </section>
      </main>

      {feedback ? (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#171820] px-4 py-3 text-xs font-medium text-[#F8FAFC] shadow-2xl ring-1 ring-[#8B5CF6]/40"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      ) : null}

      <Footer />

      <SearchOverlay
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectMovie={(m) => {
          setSearchOpen(false);
          router.push(`/movie/${m.movieId}`);
        }}
      />

      <WatchlistDrawer
        isOpen={watchlistOpen}
        initialTab={drawerTab}
        onClose={() => setWatchlistOpen(false)}
        movies={watchlist}
        onRemove={(m) => toggleWatchlist(m)}
        onClearAll={clearWatchlist}
      />
    </div>
  );
}
