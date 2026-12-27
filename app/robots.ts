import type { MetadataRoute } from "next";
import { resolveConfiguredSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const origin = resolveConfiguredSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/discover", "/for-you", "/insights", "/movie/"],
        disallow: [
          "/api/",
          "/auth/",
          "/preview/",
          "/profile",
          "/settings",
          "/library",
          "/login",
          "/signup",
          "/forgot-password",
          "/reset-password",
        ],
      },
    ],
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
