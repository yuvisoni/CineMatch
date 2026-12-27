import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupClient } from "@/components/auth/SignupClient";
import { NOINDEX_ROBOTS } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Register a CineMatch account using Google or email and password.",
  robots: NOINDEX_ROBOTS,
};

export default function SignupPage() {
  return (
    <Suspense>
      <SignupClient />
    </Suspense>
  );
}
