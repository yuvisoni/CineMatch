"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordField } from "@/components/auth/PasswordField";
import {
  mapAuthErrorMessage,
  validateNewPassword,
} from "@/lib/auth/validation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function ResetPasswordClient() {
  const router = useRouter();
  const { refreshAuth } = useAuth();

  const [checkingSession, setCheckingSession] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      queueMicrotask(() => {
        if (active) {
          setCheckingSession(false);
          setHasValidSession(false);
        }
      });
      return;
    }

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active) return;
        setHasValidSession(!error && Boolean(data.user));
        setCheckingSession(false);
      })
      .catch(() => {
        if (!active) return;
        setHasValidSession(false);
        setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const pErr = validateNewPassword(password);
    const cErr =
      confirmPassword !== password ? "Passwords do not match." : null;
    setPasswordError(pErr);
    setConfirmError(cErr);
    setFormError(null);

    if (pErr || cErr) return;

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setFormError(mapAuthErrorMessage("not configured", "reset"));
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setFormError(mapAuthErrorMessage(error.message, "reset"));
        setSubmitting(false);
        return;
      }

      await refreshAuth();
      router.push("/login?message=password_updated");
      router.refresh();
    } catch {
      setFormError(mapAuthErrorMessage("network", "reset"));
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Set new password"
      subtitle="Choose a strong new password for your CineMatch account"
      guestHref="/"
    >
      {checkingSession ? (
        <div className="flex flex-col items-center gap-3 py-8 text-xs text-[#A1A1AA]">
          <Loader2 className="h-6 w-6 animate-spin text-[#8B5CF6]" aria-hidden="true" />
          <span>Verifying recovery session...</span>
        </div>
      ) : !hasValidSession ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 p-4 text-xs leading-relaxed text-rose-300 ring-1 ring-rose-500/30"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              This recovery link has expired or no active reset session was found.
              Please request a fresh password recovery email.
            </p>
          </div>
          <Link
            href="/forgot-password"
            className="flex w-full items-center justify-center rounded-xl bg-[#8B5CF6] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#7C3AED]"
          >
            Request New Reset Link
          </Link>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 p-3.5 text-xs text-rose-300 ring-1 ring-rose-500/30"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{formError}</p>
            </div>
          ) : null}

          <PasswordField
            id="reset-password"
            label="New Password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            placeholder="Enter a strong new password"
            error={passwordError}
            showStrength
            disabled={submitting}
          />

          <PasswordField
            id="reset-confirm"
            label="Confirm New Password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            error={confirmError}
            disabled={submitting}
          />

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:bg-[#7C3AED] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Updating password...</span>
              </>
            ) : (
              <span>Update Password</span>
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
