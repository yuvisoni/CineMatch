export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Weak" | "Fair" | "Good" | "Strong";
  checks: {
    minLength: boolean;
    hasLowerAndUpper: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return "Please enter your email address.";
  if (trimmed.length > 254 || !EMAIL_REGEX.test(trimmed)) {
    return "Please enter a valid email address.";
  }
  return null;
}

export function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Please enter a display name.";
  if (trimmed.length < 2) {
    return "Display name must be at least 2 characters.";
  }
  if (trimmed.length > 80) {
    return "Display name cannot exceed 80 characters.";
  }
  return null;
}

export function evaluatePasswordStrength(
  password: string
): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8,
    hasLowerAndUpper: /[a-z]/.test(password) && /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9\s]/.test(password),
  };

  let rawScore = 0;
  if (checks.minLength) rawScore += 1;
  if (checks.hasLowerAndUpper) rawScore += 1;
  if (checks.hasNumber) rawScore += 1;
  if (checks.hasSymbol) rawScore += 1;

  const score = rawScore as 0 | 1 | 2 | 3 | 4;
  const label: PasswordStrengthResult["label"] =
    score <= 1 ? "Weak" : score === 2 ? "Fair" : score === 3 ? "Good" : "Strong";

  return { score, label, checks };
}

export function validateNewPassword(password: string): string | null {
  if (!password) return "Please enter a password.";
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password cannot exceed 128 characters.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must contain at least one letter and one number.";
  }
  return null;
}

export function mapAuthErrorMessage(
  rawMessage: string | null | undefined,
  context: "login" | "signup" | "recovery" | "reset" | "callback" = "login"
): string {
  const msg = (rawMessage ?? "").trim().toLowerCase();
  if (!msg) {
    return "Authentication could not be completed. Please try again.";
  }

  if (msg.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check your credentials and try again.";
  }
  if (msg.includes("email not confirmed")) {
    return "Your email address has not been confirmed yet. Please check your inbox or resend the verification email.";
  }
  if (
    msg.includes("rate limit") ||
    msg.includes("too many requests") ||
    msg.includes("security purposes")
  ) {
    return "Too many authentication attempts. Please wait a minute before trying again.";
  }
  if (msg.includes("access_denied") || msg.includes("cancel")) {
    return "Sign-in was cancelled before completion. You can try again or continue as guest.";
  }
  if (
    msg.includes("expired") ||
    msg.includes("otp_expired") ||
    msg.includes("pkce") ||
    msg.includes("code verifier")
  ) {
    return context === "recovery" || context === "reset"
      ? "This password reset link is invalid or has expired. Please request a fresh recovery email."
      : "This verification link is invalid or has expired. Please sign in or request a new link.";
  }
  if (msg.includes("same password") || msg.includes("different from the old")) {
    return "Please choose a new password that differs from your current password.";
  }
  if (
    msg.includes("network") ||
    msg.includes("fetch failed") ||
    msg.includes("timeout")
  ) {
    return "Unable to reach the authentication service right now. Check your connection and try again.";
  }
  if (msg.includes("not configured")) {
    return "Authentication is not currently configured for this environment.";
  }

  if (context === "signup" && msg.includes("already registered")) {
    return "If an account is already registered with this email, try signing in or resetting your password.";
  }

  return "Unable to complete authentication request. Please verify your details and try again.";
}
