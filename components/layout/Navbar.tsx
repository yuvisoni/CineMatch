"use client";

import {
  Bookmark,
  ChevronDown,
  Heart,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  User as UserIcon,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthAvatar } from "@/components/auth/AuthAvatar";
import { useAuth } from "@/components/auth/AuthProvider";
import { CineMatchLogo } from "@/components/ui/CineMatchLogo";

interface NavbarProps {
  activeSection?:
    | "home"
    | "discover"
    | "for-you"
    | "library"
    | "insights"
    | "watchlist"
    | "settings";
  watchlistCount: number;
  hasPreferences?: boolean;
  onOpenSearch: () => void;
  onOpenWatchlist: () => void;
  onOpenFavorites?: () => void;
  onNavigateSection?: (section: "home" | "discover" | "for-you") => void;
}

export function Navbar({
  activeSection,
  watchlistCount,
  onOpenSearch,
  onOpenWatchlist,
  onOpenFavorites,
}: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { status, user, profile, signOut } = useAuth();

  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 32);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [accountMenuOpen]);

  const inferredActive =
    activeSection === "watchlist"
      ? "watchlist"
      : pathname === "/"
        ? activeSection ?? "home"
        : pathname === "/discover"
          ? "discover"
          : pathname === "/for-you"
            ? "for-you"
            : pathname === "/library"
              ? "library"
              : pathname === "/settings"
                ? "settings"
                : pathname === "/insights"
                  ? "insights"
                  : activeSection ?? "none";

  const navItems: Array<{
    id: "home" | "discover" | "for-you" | "library" | "insights";
    label: string;
    href: string;
  }> = [
    { id: "home", label: "Home", href: "/" },
    { id: "discover", label: "Discover", href: "/discover" },
    { id: "for-you", label: "For You", href: "/for-you" },
    { id: "library", label: "My Library", href: "/library" },
    { id: "insights", label: "Insights", href: "/insights" },
  ];

  const displayName =
    profile?.display_name || user?.email?.split("@")[0] || "Account";

  const handleOpenFavorites = () => {
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    if (onOpenFavorites) {
      onOpenFavorites();
    } else {
      onOpenWatchlist();
    }
  };

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-all duration-300 ${
        scrolled || mobileMenuOpen || pathname !== "/"
          ? "border-b border-white/10 bg-[#08090D]/90 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
          : "bg-gradient-to-b from-[#08090D]/85 via-[#08090D]/40 to-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-8 lg:px-12">
        {/* Left: Brand */}
        <Link
          href="/"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          aria-label="CineMatch Home"
        >
          <CineMatchLogo size="md" />
        </Link>

        {/* Center: Primary Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 lg:flex"
        >
          {navItems.map((item) => {
            const isActive = inferredActive === item.id;
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "text-[#F8FAFC]"
                    : "text-[#A1A1AA] hover:text-[#F8FAFC]"
                }`}
              >
                {item.label}
                {isActive ? (
                  <span className="absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-[#8B5CF6]" />
                ) : null}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={onOpenWatchlist}
            className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              inferredActive === "watchlist"
                ? "text-[#F8FAFC]"
                : "text-[#A1A1AA] hover:text-[#F8FAFC]"
            }`}
          >
            <span>Watchlist</span>
            {watchlistCount > 0 ? (
              <span className="rounded-full bg-[#8B5CF6]/25 px-1.5 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
                {watchlistCount}
              </span>
            ) : null}
          </button>
        </nav>

        {/* Right: Search & Auth Account Controls */}
        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search"
              title="Search movies (Ctrl+K)"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-3.5 text-sm text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] lg:pr-16"
            >
              <Search className="h-4 w-4 text-[#F8FAFC]" aria-hidden="true" />
              <span className="hidden text-xs text-[#E4E4E7] lg:inline">
                Search
              </span>
            </button>
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 hidden rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA] lg:inline"
            >
              Ctrl K
            </kbd>
          </div>

          <Link
            href="/settings"
            aria-label="Account Settings"
            title="Account Settings"
            aria-current={inferredActive === "settings" ? "page" : undefined}
            className={`hidden h-10 w-10 items-center justify-center rounded-full backdrop-blur-md transition focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] sm:inline-flex ${
              inferredActive === "settings"
                ? "bg-[#8B5CF6]/25 text-[#F8FAFC] ring-1 ring-[#8B5CF6]/60"
                : "bg-white/10 text-[#F8FAFC] hover:bg-white/15"
            }`}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>

          {status === "authenticated" && user ? (
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#171820] pl-1.5 pr-3 text-xs font-medium text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <AuthAvatar
                  name={displayName}
                  email={user.email}
                  avatarUrl={profile?.avatar_url}
                  size="sm"
                />
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {displayName}
                </span>
                <ChevronDown
                  className="h-3.5 w-3.5 text-[#A1A1AA]"
                  aria-hidden="true"
                />
              </button>

              {accountMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl bg-[#101117] p-1.5 shadow-2xl ring-1 ring-white/15 backdrop-blur-xl"
                >
                  <div className="border-b border-white/8 px-3 py-2">
                    <p className="truncate text-xs font-semibold text-[#F8FAFC]">
                      {displayName}
                    </p>
                    {user.email ? (
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        {user.email}
                      </p>
                    ) : null}
                  </div>

                  <div className="py-1">
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#E4E4E7] transition hover:bg-white/8 hover:text-white"
                    >
                      <UserIcon className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                      <span>My Profile</span>
                    </Link>

                    <Link
                      href="/library"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#E4E4E7] transition hover:bg-white/8 hover:text-white"
                    >
                      <Layers className="h-3.5 w-3.5 text-[#C4B5FD]" aria-hidden="true" />
                      <span>My Library</span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenWatchlist();
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E4E4E7] transition hover:bg-white/8 hover:text-white"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Bookmark className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                        <span>Watchlist</span>
                      </span>
                      <span className="text-[11px] text-[#A1A1AA]">
                        {watchlistCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleOpenFavorites}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E4E4E7] transition hover:bg-white/8 hover:text-white"
                    >
                      <Heart className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                      <span>Favourites</span>
                    </button>

                    <Link
                      href="/settings"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#E4E4E7] transition hover:bg-white/8 hover:text-white"
                    >
                      <Settings className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      <span>Account Settings</span>
                    </Link>
                  </div>

                  <div className="border-t border-white/8 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signOut("/");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-300 transition hover:bg-rose-500/15"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="hidden items-center gap-1.5 sm:flex">
              <Link
                href="/login"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-[#F8FAFC] transition hover:bg-white/18 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-10 items-center rounded-full bg-[#7C3AED] px-4 text-xs font-semibold text-white transition hover:bg-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-white"
              >
                Sign Up
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenWatchlist}
            aria-label={`Open watchlist (${watchlistCount} saved)`}
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-[#F8FAFC] transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] lg:hidden"
          >
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            {watchlistCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8B5CF6] px-1 text-[10px] font-bold text-white">
                {watchlistCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-[#F8FAFC] transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] lg:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Menu Drawer */}
      {mobileMenuOpen ? (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-white/10 bg-[#08090D]/95 px-4 py-3 lg:hidden"
        >
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  inferredActive === item.id
                    ? "bg-[#8B5CF6]/15 text-[#F8FAFC]"
                    : "text-[#A1A1AA] hover:bg-white/5 hover:text-[#F8FAFC]"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenWatchlist();
              }}
              className="flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#A1A1AA] transition hover:bg-white/5 hover:text-[#F8FAFC]"
            >
              <span>Watchlist</span>
              <span className="text-xs text-[#C4B5FD]">{watchlistCount}</span>
            </button>

            <div className="mt-2 border-t border-white/10 pt-2">
              {status === "authenticated" && user ? (
                <div className="flex flex-col gap-1">
                  <Link
                    href="/profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#F8FAFC] hover:bg-white/5"
                  >
                    My Profile ({displayName})
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#A1A1AA] hover:bg-white/5 hover:text-[#F8FAFC]"
                  >
                    Account Settings
                  </Link>
                  <button
                    type="button"
                    onClick={handleOpenFavorites}
                    className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#A1A1AA] hover:bg-white/5 hover:text-[#F8FAFC]"
                  >
                    Favourites
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void signOut("/");
                    }}
                    className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-rose-300 hover:bg-rose-500/10"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/settings"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm font-medium text-[#A1A1AA] hover:bg-white/5 hover:text-[#F8FAFC]"
                  >
                    Account Settings
                  </Link>
                  <div className="flex gap-2 px-1 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        router.push("/login");
                      }}
                      className="flex-1 rounded-lg bg-white/10 py-2.5 text-center text-xs font-semibold text-[#F8FAFC]"
                    >
                      Sign In
                    </button>
                    <Link
                      href="/signup"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex-1 rounded-lg bg-[#8B5CF6] py-2.5 text-center text-xs font-semibold text-white"
                    >
                      Create Account
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
