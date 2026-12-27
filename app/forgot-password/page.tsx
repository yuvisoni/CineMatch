import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordClient } from "@/components/auth/ForgotPasswordClient";
import { NOINDEX_ROBOTS } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: "Request password reset instructions for your CineMatch account.",
  robots: NOINDEX_ROBOTS,
};

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotPasswordClient />
    </Suspense>
  );
}
