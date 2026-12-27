"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CineMatchLogo } from "@/components/ui/CineMatchLogo";

interface AuthShellProps {
  title: string;
  subtitle: string;
  guestHref?: string;
  children: ReactNode;
}

export function AuthShell({
  title,
  subtitle,
  guestHref = "/",
  children,
}: AuthShellProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-[#08090D] text-[#F8FAFC]">
      {/* Atmospheric Cinema Backdrop Layers */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.20),transparent_50%),radial-gradient(ellipse_at_bottom_left,rgba(34,211,238,0.12),transparent_50%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[linear-gradient(to_bottom,rgba(8,9,13,0.4),#08090D_85%)]"
      />

      {/* Minimal Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between px-4 py-5 sm:px-8 lg:px-12">
        <Link
          href="/"
          className="rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          aria-label="CineMatch Home"
        >
          <CineMatchLogo size="md" />
        </Link>

        <Link
          href={guestHref}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-medium text-[#F8FAFC] backdrop-blur-md transition hover:bg-white/16 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Continue as Guest</span>
        </Link>
      </header>

      {/* Main Panel */}
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: "easeOut" }}
          className="rounded-2xl bg-[#101117]/92 p-6 shadow-2xl ring-1 ring-white/12 backdrop-blur-xl sm:p-8"
        >
          <div className="mb-6 space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
              {title}
            </h1>
            <p className="text-sm text-[#A1A1AA]">{subtitle}</p>
          </div>

          {children}

          <div className="mt-6 border-t border-white/8 pt-4 text-center">
            <Link
              href={guestHref}
              className="text-xs font-medium text-[#A1A1AA] transition hover:text-[#F8FAFC]"
            >
              Continue as Guest
            </Link>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#A1A1AA]/80">
              You can browse, rate, and generate recommendations locally as a guest.
              Signing in synchronizes your watchlist, favourites, and ratings
              across all your devices.
            </p>
          </div>
        </motion.div>
      </main>

      <footer className="relative z-10 py-5 text-center text-xs text-[#A1A1AA]/75">
        CineMatch — Personalized Cinema Discovery
      </footer>
    </div>
  );
}
