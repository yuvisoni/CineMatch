"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { PasswordField } from "@/components/auth/PasswordField";
import { getBrowserOrigin, sanitizeRedirectPath } from "@/lib/auth/redirects";
import { mapAuthErrorMessage, validateEmail } from "@/lib/auth/validation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const URL_ERROR_MAP: Record<string, string> = {
  oauth_cancelled:
    "Google sign-in was cancelled. You can try again or continue browsing as guest.",
  callback_invalid:
    "Your sign-in link was invalid or expired. Please try signing in again.",
  auth_unavailable:
    "Authentication service is currently unavailable. Please try again later.",
  session_expired:
    "Your session expired. Please sign in again to continue.",
};

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshAuth } = useAuth();

  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/");
  const urlErrorKey = searchParams.get("error")?.trim() ?? "";
  const urlNotice = searchParams.get("message")?.trim() ?? "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(
    urlErrorKey
      ? (URL_ERROR_MAP[urlErrorKey] ?? URL_ERROR_MAP.callback_invalid ?? null)
      : null
  );
  const [formNotice, setFormNotice] = useState<string | null>(
    urlNotice === "password_updated"
      ? "Your password has been updated. Please sign in with your new password."
      : urlNotice === "signed_out"
        ? "You have been signed out cleanly."
        : null
  );

  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const eErr = validateEmail(email);
    const pErr = password ? null : "Please enter your password.";
    setEmailError(eErr);
    setPasswordError(pErr);
    setFormError(null);
    setNeedsConfirmation(false);

    if (eErr || pErr) return;

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setFormError(mapAuthErrorMessage("not configured", "login"));
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("email not confirmed")) {
          setNeedsConfirmation(true);
        }
        setFormError(mapAuthErrorMessage(error.message, "login"));
        setSubmitting(false);
        return;
      }

      await refreshAuth();
      router.push(safeNext);
      router.refresh();
    } catch {
      setFormError(mapAuthErrorMessage("network", "login"));
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (resending || resendCooldown > 0) return;
    const eErr = validateEmail(email);
    if (eErr) {
      setEmailError(eErr);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: `${getBrowserOrigin()}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });
      if (error) {
        setFormError(mapAuthErrorMessage(error.message, "login"));
      } else {
        setFormError(null);
        setFormNotice(
          "A new confirmation email has been sent. Please check your inbox."
        );
        setResendCooldown(60);
      }
    } catch {
      setFormError(mapAuthErrorMessage("network", "login"));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to your CineMatch account"
      guestHref={safeNext}
    >
      <div className="space-y-5">
        {formNotice ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl bg-emerald-500/12 p-3.5 text-xs text-emerald-300 ring-1 ring-emerald-500/30"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{formNotice}</p>
          </div>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="space-y-2 rounded-xl bg-rose-500/12 p-3.5 text-xs text-rose-300 ring-1 ring-rose-500/30"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{formError}</p>
            </div>
            {needsConfirmation ? (
              <button
                type="button"
                onClick={() => void handleResendConfirmation()}
                disabled={resending || resendCooldown > 0}
                className="ml-6 font-semibold text-[#22D3EE] underline underline-offset-2 disabled:opacity-60"
              >
                {resendCooldown > 0
                  ? `Resend confirmation email (${resendCooldown}s)`
                  : resending
                    ? "Sending..."
                    : "Resend verification email"}
              </button>
            ) : null}
          </div>
        ) : null}

        <GoogleSignInButton
          nextPath={safeNext}
          disabled={submitting}
          onError={(msg) => setFormError(msg)}
        />

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 text-[11px] uppercase tracking-wider text-[#A1A1AA]">
            or sign in with email
          </span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="login-email"
              className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              disabled={submitting}
              aria-invalid={Boolean(emailError)}
              className={`w-full rounded-xl bg-[#171820] px-4 py-3 text-sm text-[#F8FAFC] placeholder-[#A1A1AA]/60 ring-1 transition focus:outline-none focus:ring-2 ${
                emailError
                  ? "ring-rose-500/70 focus:ring-rose-400"
                  : "ring-white/12 focus:ring-[#8B5CF6]"
              }`}
            />
            {emailError ? (
              <p role="alert" className="text-xs text-rose-400">
                {emailError}
              </p>
            ) : null}
          </div>

          <PasswordField
            id="login-password"
            label="Password"
            value={password}
            onChange={setPassword}
            error={passwordError}
            disabled={submitting}
          />

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-[#22D3EE] transition hover:text-[#F8FAFC]"
            >
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:bg-[#7C3AED] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign In</span>
            )}
          </button>
        </form>

        <p className="text-center text-xs text-[#A1A1AA]">
          New to CineMatch?{" "}
          <Link
            href={
              safeNext !== "/"
                ? `/signup?next=${encodeURIComponent(safeNext)}`
                : "/signup"
            }
            className="font-semibold text-[#C4B5FD] transition hover:text-white"
          >
            Create an account
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
