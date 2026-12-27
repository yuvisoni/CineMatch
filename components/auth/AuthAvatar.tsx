"use client";

import { useState } from "react";

interface AuthAvatarProps {
  name: string | null | undefined;
  email?: string | null | undefined;
  avatarUrl?: string | null | undefined;
  size?: "sm" | "lg";
}

function computeInitials(name: string | null | undefined, email?: string | null): string {
  const source = name?.trim() || email?.split("@")[0]?.trim() || "CM";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AuthAvatar({
  name,
  email,
  avatarUrl,
  size = "sm",
}: AuthAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initials = computeInitials(name, email);

  const safeUrl =
    avatarUrl &&
    avatarUrl.startsWith("https://") &&
    failedUrl !== avatarUrl
      ? avatarUrl
      : null;

  const dimensions =
    size === "lg" ? "h-20 w-20 text-xl" : "h-8 w-8 text-xs";

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#22D3EE] font-semibold text-white ring-1 ring-white/20 ${dimensions}`}
    >
      {safeUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeUrl}
          alt={name ? `${name} avatar` : "User avatar"}
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(safeUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
