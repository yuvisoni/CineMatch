import Link from "next/link";
import { Film } from "lucide-react";

export default function MovieNotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#08090D] px-6 text-center text-[#F8FAFC]">
      <div className="max-w-md space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#171820] text-[#8B5CF6] ring-1 ring-white/10">
          <Film className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Movie not found
        </h1>
        <p className="text-sm text-[#A1A1AA]">
          The film ID you requested does not match any record in the CineMatch
          catalog.
        </p>
        <div className="flex justify-center pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-white"
          >
            Browse CineMatch Home
          </Link>
        </div>
      </div>
    </main>
  );
}
