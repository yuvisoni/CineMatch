"use client";

import { AlertCircle, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { PasswordField } from "@/components/auth/PasswordField";
import { getBrowserOrigin, sanitizeRedirectPath } from "@/lib/auth/redirects";
import {
  mapAuthErrorMessage,
  validateDisplayName,
  validateEmail,
  validateNewPassword,
} from "@/lib/auth/validation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function SignupClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshAuth } = useAuth();

  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmationSent, setConfirmationSent] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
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

    const nErr = validateDisplayName(fullName);
    const eErr = validateEmail(email);
    const pErr = validateNewPassword(password);
    const cErr =
      confirmPassword !== password ? "Passwords do not match." : null;

    setNameError(nErr);
    setEmailError(eErr);
    setPasswordError(pErr);
    setConfirmError(cErr);
    setFormError(null);

    if (nErr || eErr || pErr || cErr) return;

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setFormError(mapAuthErrorMessage("not configured", "signup"));
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
          },
          emailRedirectTo: `${getBrowserOrigin()}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });

      if (error) {
        setFormError(mapAuthErrorMessage(error.message, "signup"));
        setSubmitting(false);
        return;
      }

      if (data.session) {
        await refreshAuth();
        router.push(safeNext === "/" ? "/profile" : safeNext);
        router.refresh();
        return;
      }

      setConfirmationSent(true);
      setResendCooldown(60);
    } catch {
      setFormError(mapAuthErrorMessage("network", "signup"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || submitting) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setSubmitting(true);
    setResendMessage(null);
    setFormError(null);

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: `${getBrowserOrigin()}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });
      if (error) {
        setFormError(mapAuthErrorMessage(error.message, "signup"));
      } else {
        setResendMessage("Verification email sent. Please check your inbox.");
        setResendCooldown(60);
      }
    } catch {
      setFormError(mapAuthErrorMessage("network", "signup"));
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmationSent) {
    return (
      <AuthShell
        title="Check your email"
        subtitle="Verify your address to activate your account"
        guestHref={safeNext}
      >
        <div className="space-y-5">
          <div className="flex flex-col items-center space-y-3 rounded-xl bg-[#171820] p-6 text-center ring-1 ring-white/10">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#8B5CF6]/20 text-[#C4B5FD]">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-[#F8FAFC]">
              We sent verification instructions to{" "}
              <span className="text-[#22D3EE]">{email.trim()}</span>
            </p>
            <p className="text-xs leading-relaxed text-[#A1A1AA]">
              Open the confirmation link in your inbox to finish signing up. If you
              do not see it, check your spam folder or resend below.
            </p>
          </div>

          {resendMessage ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl bg-emerald-500/12 p-3 text-xs text-emerald-300 ring-1 ring-emerald-500/30"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{resendMessage}</span>
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl bg-rose-500/12 p-3 text-xs text-rose-300 ring-1 ring-rose-500/30"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={resendCooldown > 0 || submitting}
            className="w-full rounded-xl bg-[#171820] px-4 py-3 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10 disabled:opacity-55"
          >
            {resendCooldown > 0
              ? `Resend email in ${resendCooldown}s`
              : submitting
                ? "Sending..."
                : "Resend verification email"}
          </button>

          <p className="text-center text-xs text-[#A1A1AA]">
            Already verified?{" "}
            <Link href="/login" className="font-semibold text-[#C4B5FD] hover:text-white">
              Sign in
            </Link>
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create account"
      subtitle="Join CineMatch for personalized cinema discovery"
      guestHref={safeNext}
    >
      <div className="space-y-5">
        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 p-3.5 text-xs text-rose-300 ring-1 ring-rose-500/30"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{formError}</p>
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
            or sign up with email
          </span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="signup-name"
              className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
            >
              Full Name
            </label>
            <input
              id="signup-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Mercer"
              autoComplete="name"
              disabled={submitting}
              aria-invalid={Boolean(nameError)}
              className={`w-full rounded-xl bg-[#171820] px-4 py-3 text-sm text-[#F8FAFC] placeholder-[#A1A1AA]/60 ring-1 transition focus:outline-none focus:ring-2 ${
                nameError
                  ? "ring-rose-500/70 focus:ring-rose-400"
                  : "ring-white/12 focus:ring-[#8B5CF6]"
              }`}
            />
            {nameError ? (
              <p role="alert" className="text-xs text-rose-400">
                {nameError}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="signup-email"
              className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
            >
              Email
            </label>
            <input
              id="signup-email"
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
            id="signup-password"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            placeholder="Create a strong password"
            error={passwordError}
            showStrength
            disabled={submitting}
          />

          <PasswordField
            id="signup-confirm"
            label="Confirm Password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            placeholder="Re-enter your password"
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
                <span>Creating account...</span>
              </>
            ) : (
              <span>Create Account</span>
            )}
          </button>
        </form>

        <p className="text-center text-xs text-[#A1A1AA]">
          Already have an account?{" "}
          <Link
            href={
              safeNext !== "/"
                ? `/login?next=${encodeURIComponent(safeNext)}`
                : "/login"
            }
            className="font-semibold text-[#C4B5FD] transition hover:text-white"
          >
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
