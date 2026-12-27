import type { Metadata } from "next";
import { ResetPasswordClient } from "@/components/auth/ResetPasswordClient";
import { NOINDEX_ROBOTS } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reset Password",
  description: "Choose a new password for your CineMatch account.",
  robots: NOINDEX_ROBOTS,
};

export default function ResetPasswordPage() {
  return <ResetPasswordClient />;
}
