import type { Metadata } from "next";
import { SettingsClient } from "@/components/settings/SettingsClient";
import {
  buildProfileFallbackFromUser,
  ensureUserProfile,
  extractAuthProvider,
  type ProfileRecord,
} from "@/lib/auth/profile";
import { NOINDEX_ROBOTS } from "@/lib/seo";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account Settings",
  description:
    "Manage your CineMatch profile, cloud synchronisation status, and library overview.",
  robots: NOINDEX_ROBOTS,
};

export default async function SettingsPage() {
  const { configured, user } = await getAuthenticatedUser();
  let initialProfile: ProfileRecord | null = null;

  if (user) {
    const supabase = await createSupabaseServerClient();
    initialProfile = supabase
      ? (await ensureUserProfile(supabase, user)) ??
        buildProfileFallbackFromUser(user)
      : buildProfileFallbackFromUser(user);
  }

  return (
    <SettingsClient
      initialConfigured={configured}
      initialUser={
        user
          ? {
              id: user.id,
              email: user.email ?? null,
              provider: extractAuthProvider(user),
              createdAt: user.created_at ?? null,
            }
          : null
      }
      initialProfile={initialProfile}
    />
  );
}
