import Link from "next/link";
import { TmdbAttribution } from "@/components/tmdb/TmdbAttribution";
import { CineMatchLogo } from "@/components/ui/CineMatchLogo";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-white/8 bg-[#101117]/80">
      <div className="mx-auto max-w-[1440px] space-y-8 px-4 py-12 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-md space-y-2.5">
            <CineMatchLogo size="md" />
            <p className="text-sm leading-relaxed text-[#A1A1AA]">
              Personalized cinema discovery combining curated film collections
              with hybrid content and collaborative recommendation intelligence.
            </p>
          </div>

          <div className="flex flex-col gap-3 text-sm text-[#A1A1AA] sm:items-end">
            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap items-center gap-x-5 gap-y-2"
            >
              <Link href="/discover" className="transition hover:text-[#F8FAFC]">
                Discover Movies
              </Link>
              <Link href="/for-you" className="transition hover:text-[#F8FAFC]">
                For You
              </Link>
              <Link href="/library" className="transition hover:text-[#F8FAFC]">
                My Library
              </Link>
              <Link href="/settings" className="transition hover:text-[#F8FAFC]">
                Account Settings
              </Link>
              <Link href="/insights" className="transition hover:text-[#F8FAFC]">
                Model Insights
              </Link>
              <a
                href="https://github.com/yuvisoni/CineMatch"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#22D3EE] transition hover:text-[#F8FAFC]"
              >
                GitHub Repository
              </a>
            </nav>
            <p>
              Crafted by{" "}
              <span className="font-medium text-[#F8FAFC]">Yuvraj Soni</span>
            </p>
          </div>
        </div>

        <TmdbAttribution variant="credits" />
      </div>
    </footer>
  );
}
