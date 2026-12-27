"use client";

import Link from "next/link";
import { RotateCcw } from "lucide-react";

export default function MovieDetailsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#08090D] px-6 text-center text-[#F8FAFC]">
      <div className="max-w-md space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
          CineMatch
        </p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Unable to load this film
        </h1>
        <p className="text-sm text-[#A1A1AA]">
          An unexpected error occurred while retrieving movie details. Please try
          again or return to the homepage.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-white"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Try Again</span>
          </button>
          <Link
            href="/"
            className="rounded-lg bg-[#171820] px-4 py-2.5 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/10 transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          >
            Return Home
          </Link>
        </div>
      </div>
    </main>
  );
}
