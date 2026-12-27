import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
    ],
  },
  outputFileTracingIncludes: {
    "/": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/movie/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/discover/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/for-you/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/insights/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/library/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/settings/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/profile/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
    "/api/**": ["./ml-artifacts/**/*", "./models/evaluation_results.json"],
  },
  outputFileTracingExcludes: {
    "/*": [
      "./.venv/**/*",
      "./data/**/*",
      "./src/**/*",
      "./scripts/**/*",
      "./tests/**/*",
      "./app.py",
    ],
    "next-server": [
      "./.venv/**/*",
      "./data/**/*",
      "./src/**/*",
      "./scripts/**/*",
      "./tests/**/*",
      "./app.py",
    ],
  },
};

export default nextConfig;
