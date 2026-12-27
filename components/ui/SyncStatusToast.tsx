"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useEffect } from "react";
import {
  clearPreferencesNotice,
  useUserPreferences,
} from "@/lib/state/user-preferences-store";

export function SyncStatusToast() {
  const { lastActionNotice } = useUserPreferences();

  useEffect(() => {
    if (!lastActionNotice) return;
    const timer = window.setTimeout(() => {
      clearPreferencesNotice();
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [lastActionNotice]);

  if (!lastActionNotice) return null;

  const isError = lastActionNotice.type === "error";

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="sync-status-toast"
      className={`fixed bottom-5 left-5 z-50 flex max-w-sm items-center gap-2 rounded-xl px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-md ring-1 sm:text-sm ${
        isError
          ? "bg-[#171820]/95 text-rose-300 ring-rose-500/40"
          : "bg-[#171820]/95 text-[#F8FAFC] ring-[#8B5CF6]/40"
      }`}
    >
      {isError ? (
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
      ) : (
        <CheckCircle2
          className="h-4 w-4 shrink-0 text-emerald-400"
          aria-hidden="true"
        />
      )}
      <span>{lastActionNotice.message}</span>
    </div>
  );
}
