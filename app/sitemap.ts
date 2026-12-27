import type { MetadataRoute } from "next";
import { getPopularMovies } from "@/lib/ml";
import { resolveConfiguredSiteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = resolveConfiguredSiteUrl();
  if (!origin) {
    return [];
  }

  const now = new Date();
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${origin}/`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/discover`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${origin}/for-you`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${origin}/insights`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
  ];

  const popular = getPopularMovies({ limit: 40 }).items;
  const movieRoutes: MetadataRoute.Sitemap = popular.map((m) => ({
    url: `${origin}/movie/${m.movieId}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...movieRoutes];
}
