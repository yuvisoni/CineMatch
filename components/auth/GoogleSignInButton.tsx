"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { getBrowserOrigin, sanitizeRedirectPath } from "@/lib/auth/redirects";
import { mapAuthErrorMessage } from "@/lib/auth/validation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

interface GoogleSignInButtonProps {
  nextPath?: string;
  disabled?: boolean;
  onError: (message: string) => void;
}

export function GoogleSignInButton({
  nextPath = "/",
  disabled = false,
  onError,
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    if (loading || disabled) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      onError(mapAuthErrorMessage("not configured", "login"));
      return;
    }

    setLoading(true);
    try {
      const safeNext = sanitizeRedirectPath(nextPath, "/");
      const redirectTo = `${getBrowserOrigin()}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });
      if (error) {
        onError(mapAuthErrorMessage(error.message, "login"));
        setLoading(false);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to initiate Google sign-in.";
      onError(mapAuthErrorMessage(message, "login"));
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleGoogleSignIn()}
      disabled={loading || disabled}
      className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-[#0F172A] shadow-sm transition hover:bg-white/92 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-[#0F172A]" aria-hidden="true" />
      ) : (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
      )}
      <span>{loading ? "Connecting to Google..." : "Continue with Google"}</span>
    </button>
  );
}
