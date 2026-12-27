import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { resolveConfiguredSiteUrl } from "@/lib/seo";
import "./globals.css";

const siteUrl = resolveConfiguredSiteUrl();

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: {
    default: "CineMatch — Personalised Cinema Discovery",
    template: "%s | CineMatch",
  },
  description:
    "Discover films tailored to your taste through hybrid machine learning recommendations, curated collections, and rich cinema metadata.",
  openGraph: {
    type: "website",
    siteName: "CineMatch",
    title: "CineMatch — Personalised Cinema Discovery",
    description:
      "Discover classic and contemporary films tailored to your taste.",
  },
  twitter: {
    card: "summary_large_image",
    title: "CineMatch — Personalised Cinema Discovery",
    description:
      "Discover classic and contemporary films tailored to your taste.",
  },
  icons: {
    icon: [
      { url: "/cinematch-mark.svg", type: "image/svg+xml" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${GeistSans.variable}`}>
      <head>
        <link
          rel="preconnect"
          href="https://image.tmdb.org"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://image.tmdb.org" />
      </head>
      <body className="min-h-screen bg-[#08090D] text-[#F8FAFC] selection:bg-[#8B5CF6]/30 selection:text-[#F8FAFC]">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
