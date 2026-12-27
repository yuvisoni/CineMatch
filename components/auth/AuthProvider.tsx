"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { GuestMigrationModal } from "@/components/auth/GuestMigrationModal";
import { SyncStatusToast } from "@/components/ui/SyncStatusToast";
import type { ProfileRecord } from "@/lib/auth/profile";
import {
  refreshCloudPreferences,
  syncPreferencesWithAuth,
} from "@/lib/state/user-preferences-store";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface AuthUserSummary {
  id: string;
  email: string | null;
  provider: string;
  createdAt: string | null;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  status: AuthStatus;
  configured: boolean;
  user: AuthUserSummary | null;
  profile: ProfileRecord | null;
  refreshAuth: () => Promise<void>;
  signOut: (redirectTo?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  status: "loading",
  configured: true,
  user: null,
  profile: null,
  refreshAuth: async () => {},
  signOut: async () => {},
});

const AUTH_CHANNEL_NAME = "cinematch.auth.sync.v1";

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [configured, setConfigured] = useState(true);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const mountedRef = useRef(true);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/profile", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok || !mountedRef.current) return;

      const data = (await res.json()) as {
        configured: boolean;
        authenticated: boolean;
        user: AuthUserSummary | null;
        profile: ProfileRecord | null;
      };
      if (!mountedRef.current) return;

      setConfigured(data.configured);
      if (data.authenticated && data.user) {
        setStatus("authenticated");
        setUser(data.user);
        setProfile(data.profile);
        await syncPreferencesWithAuth("authenticated", data.user.id);
      } else {
        setStatus("unauthenticated");
        setUser(null);
        setProfile(null);
        await syncPreferencesWithAuth("unauthenticated", null);
      }
    } catch {
      if (mountedRef.current) {
        setStatus((prev) => {
          if (prev === "loading") {
            void syncPreferencesWithAuth("unauthenticated", null);
            return "unauthenticated";
          }
          return prev;
        });
      }
    }
  }, []);

  const broadcastAuthEvent = useCallback((type: "refresh" | "signed-out") => {
    try {
      channelRef.current?.postMessage({ type });
    } catch {
      // ignore unsupported BroadcastChannel errors
    }
  }, []);

  const signOut = useCallback(
    async (redirectTo = "/") => {
      try {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          await supabase.auth.signOut();
        }
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {
        // proceed with local state reset
      } finally {
        setStatus("unauthenticated");
        setUser(null);
        setProfile(null);
        await syncPreferencesWithAuth("unauthenticated", null);
        broadcastAuthEvent("signed-out");
        router.push(redirectTo);
        router.refresh();
      }
    },
    [broadcastAuthEvent, router]
  );

  useEffect(() => {
    mountedRef.current = true;
    queueMicrotask(() => {
      void syncPreferencesWithAuth("loading", null);
      void refreshAuth();
    });

    const supabase = getSupabaseBrowserClient();
    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (
        event === "SIGNED_IN" ||
        event === "SIGNED_OUT" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED"
      ) {
        void refreshAuth();
        broadcastAuthEvent(event === "SIGNED_OUT" ? "signed-out" : "refresh");
      }
    }).data.subscription;

    if (typeof BroadcastChannel !== "undefined") {
      try {
        const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channelRef.current = channel;
        channel.onmessage = (ev: MessageEvent<{ type?: string }>) => {
          if (ev.data?.type === "signed-out") {
            setStatus("unauthenticated");
            setUser(null);
            setProfile(null);
            void syncPreferencesWithAuth("unauthenticated", null);
            router.refresh();
          } else if (ev.data?.type === "refresh") {
            void refreshAuth();
          }
        };
      } catch {
        // ignore
      }
    }

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        void refreshAuth();
        void refreshCloudPreferences();
      }
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      mountedRef.current = false;
      subscription?.unsubscribe();
      channelRef.current?.close();
      channelRef.current = null;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [broadcastAuthEvent, refreshAuth, router]);

  return (
    <AuthContext.Provider
      value={{ status, configured, user, profile, refreshAuth, signOut }}
    >
      {children}
      <GuestMigrationModal />
      <SyncStatusToast />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
