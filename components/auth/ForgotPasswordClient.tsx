"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { getBrowserOrigin } from "@/lib/auth/redirects";
import { mapAuthErrorMessage, validateEmail } from "@/lib/auth/validation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function ForgotPasswordClient() {
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error")?.trim();

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(
    urlError === "recovery_expired"
      ? mapAuthErrorMessage("expired", "recovery")
      : urlError === "auth_unavailable"
        ? mapAuthErrorMessage("not configured", "recovery")
        : null
  );
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const submitRecoveryRequest = async () => {
    const eErr = validateEmail(email);
    setEmailError(eErr);
    setFormError(null);
    if (eErr || submitting || cooldown > 0) return;

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setFormError(mapAuthErrorMessage("not configured", "recovery"));
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${getBrowserOrigin()}/auth/recovery`,
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("rate limit") || lower.includes("too many")) {
          setFormError(mapAuthErrorMessage(error.message, "recovery"));
        } else {
          // Non-enumerating confirmation response
          setSent(true);
          setCooldown(60);
        }
      } else {
        setSent(true);
        setCooldown(60);
      }
    } catch {
      setFormError(mapAuthErrorMessage("network", "recovery"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await submitRecoveryRequest();
  };

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your email to receive password recovery instructions"
      guestHref="/"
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

        {sent ? (
          <div className="space-y-4">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl bg-emerald-500/12 p-4 text-xs leading-relaxed text-emerald-300 ring-1 ring-emerald-500/30"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                If an account exists for that email address, we have sent password
                reset instructions. Open the link in your email to set a new
                password.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void submitRecoveryRequest()}
              disabled={cooldown > 0 || submitting}
              className="w-full rounded-xl bg-[#171820] px-4 py-3 text-sm font-medium text-[#F8FAFC] ring-1 ring-white/12 transition hover:bg-white/10 disabled:opacity-55"
            >
              {cooldown > 0
                ? `Resend recovery email in ${cooldown}s`
                : submitting
                  ? "Sending..."
                  : "Resend recovery email"}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
            <div className="space-y-2">
              <label
                htmlFor="forgot-email"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Email
              </label>
              <input
                id="forgot-email"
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

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:bg-[#7C3AED] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Sending instructions...</span>
                </>
              ) : (
                <span>Send Recovery Email</span>
              )}
            </button>
          </form>
        )}

        <p className="text-center text-xs text-[#A1A1AA]">
          Remembered your password?{" "}
          <Link href="/login" className="font-semibold text-[#C4B5FD] hover:text-white">
            Back to Sign In
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
