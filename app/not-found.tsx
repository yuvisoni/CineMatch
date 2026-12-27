import Link from "next/link";
import { CineMatchLogo } from "@/components/ui/CineMatchLogo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-[#08090D] px-6">
      <CineMatchLogo size="lg" />
      <div className="w-full max-w-md rounded-2xl bg-[#101117] p-7 text-center shadow-2xl ring-1 ring-white/10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
          404
        </p>
        <h1 className="mt-2 text-xl font-semibold text-[#F8FAFC]">
          Title or page not found
        </h1>
        <p className="mt-2 text-sm text-[#A1A1AA]">
          The page you requested could not be found in CineMatch.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-[#8B5CF6] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#7C3AED]"
        >
          Return Home
        </Link>
      </div>
    </div>
  );
}
