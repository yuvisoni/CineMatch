"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";

export default function DiscoverError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#08090D] px-6 text-center text-[#F8FAFC]">
      <div className="max-w-md space-y-4">
        <h1 className="text-2xl font-bold">Unable to load Discover</h1>
        <p className="text-sm text-[#A1A1AA]">
          Something went wrong while loading the catalogue filters. Please retry
          or return home.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#7C3AED]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
          <Link
            href="/"
            className="rounded-lg bg-[#171820] px-4 py-2 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/10 hover:bg-white/10"
          >
            Return Home
          </Link>
        </div>
      </div>
    </main>
  );
}
