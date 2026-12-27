import type { SupabaseClient, User } from "@supabase/supabase-js";

export interface ProfileRecord {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export function extractAuthProvider(user: User): "google" | "email" | string {
  const provider = user.app_metadata?.provider;
  if (typeof provider === "string" && provider.trim().length > 0) {
    return provider.trim();
  }
  const firstIdentity = user.identities?.[0]?.provider;
  if (typeof firstIdentity === "string" && firstIdentity.trim().length > 0) {
    return firstIdentity.trim();
  }
  return "email";
}

export function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function extractInitialDisplayName(user: User): string {
  const meta = user.user_metadata ?? {};
  const candidate =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.display_name === "string" && meta.display_name.trim()) ||
    "";

  if (candidate) {
    return candidate.slice(0, 80);
  }

  if (user.email) {
    const prefix = user.email.split("@")[0]?.trim();
    if (prefix) return prefix.slice(0, 80);
  }

  return "CineMatch Member";
}

export function extractProviderAvatar(user: User): string | null {
  const meta = user.user_metadata ?? {};
  return (
    sanitizeAvatarUrl(meta.avatar_url) ?? sanitizeAvatarUrl(meta.picture) ?? null
  );
}

/**
 * Ensures a row exists in `public.profiles` for the verified user.
 * - Uses atomic `upsert(..., { onConflict: "id", ignoreDuplicates: true })`
 *   when inserting for first login so concurrent callbacks never fail.
 * - Preserves existing user-edited display names without overwriting them.
 */
export async function ensureUserProfile(
  supabase: SupabaseClient,
  user: User
): Promise<ProfileRecord | null> {
  try {
    const { data: existing, error: selectErr } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url, created_at, updated_at")
      .eq("id", user.id)
      .maybeSingle<ProfileRecord>();

    if (!selectErr && existing) {
      const providerAvatar = extractProviderAvatar(user);
      const initialName = extractInitialDisplayName(user);
      const needsNameBackfill = !existing.display_name?.trim();
      const needsAvatarBackfill = !existing.avatar_url && Boolean(providerAvatar);

      if (needsNameBackfill || needsAvatarBackfill) {
        const patch: {
          display_name?: string;
          avatar_url?: string | null;
          updated_at: string;
        } = {
          updated_at: new Date().toISOString(),
        };
        if (needsNameBackfill) patch.display_name = initialName;
        if (needsAvatarBackfill) patch.avatar_url = providerAvatar;

        const { data: updated } = await supabase
          .from("profiles")
          .update(patch)
          .eq("id", user.id)
          .select("id, display_name, avatar_url, created_at, updated_at")
          .maybeSingle<ProfileRecord>();

        if (updated) return updated;
      }

      return existing;
    }

    const displayName = extractInitialDisplayName(user);
    const avatarUrl = extractProviderAvatar(user);

    await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          display_name: displayName,
          avatar_url: avatarUrl,
        },
        { onConflict: "id", ignoreDuplicates: true }
      );

    const { data: created } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url, created_at, updated_at")
      .eq("id", user.id)
      .maybeSingle<ProfileRecord>();

    return created ?? null;
  } catch {
    return null;
  }
}

export function buildProfileFallbackFromUser(user: User): ProfileRecord {
  return {
    id: user.id,
    display_name: extractInitialDisplayName(user),
    avatar_url: extractProviderAvatar(user),
    created_at: user.created_at ?? new Date().toISOString(),
    updated_at: user.updated_at ?? user.created_at ?? new Date().toISOString(),
  };
}
