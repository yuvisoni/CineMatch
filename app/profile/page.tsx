import type { Metadata } from "next";
import { ProfileClient } from "@/components/auth/ProfileClient";
import {
  buildProfileFallbackFromUser,
  ensureUserProfile,
  extractAuthProvider,
} from "@/lib/auth/profile";
import { NOINDEX_ROBOTS } from "@/lib/seo";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Personal Taste Profile",
  description: "Explore your personal taste analytics, favourite genres, and recently rated films.",
  robots: NOINDEX_ROBOTS,
};

export default async function ProfilePage() {
  const user = await requireAuthenticatedUser("/profile");
  const supabase = await createSupabaseServerClient();

  const profile = supabase
    ? (await ensureUserProfile(supabase, user)) ??
      buildProfileFallbackFromUser(user)
    : buildProfileFallbackFromUser(user);

  return (
    <ProfileClient
      initialUser={{
        id: user.id,
        email: user.email ?? null,
        provider: extractAuthProvider(user),
        createdAt: user.created_at ?? null,
      }}
      initialProfile={profile}
    />
  );
}
