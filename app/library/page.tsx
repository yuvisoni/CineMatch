import type { Metadata } from "next";
import { LibraryClient } from "@/components/library/LibraryClient";
import { getCatalogBounds } from "@/lib/ml";
import { NOINDEX_ROBOTS } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Library",
  description:
    "Browse, filter, sort, and rate your saved watchlist, favourites, and rated movies.",
  robots: NOINDEX_ROBOTS,
};

export default function LibraryPage() {
  const catalogBounds = getCatalogBounds();

  return (
    <LibraryClient
      catalogMinYear={catalogBounds.minYear}
      catalogMaxYear={catalogBounds.maxYear}
      catalogGenres={catalogBounds.genres}
    />
  );
}
