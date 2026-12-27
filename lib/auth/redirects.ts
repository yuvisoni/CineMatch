export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  fallback = "/"
): string {
  if (!rawNext || typeof rawNext !== "string") {
    return fallback;
  }

  let decoded = rawNext.trim();
  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch {
    return fallback;
  }

  if (!decoded.startsWith("/")) {
    return fallback;
  }

  // Block protocol-relative URLs, backslash tricks, control characters, and credential-style URLs
  if (
    decoded.startsWith("//") ||
    decoded.startsWith("/\\") ||
    decoded.includes("\\") ||
    decoded.includes("@") ||
    /[\u0000-\u001f\u007f]/.test(decoded)
  ) {
    return fallback;
  }

  // Prevent redirect loops back into auth callback/recovery endpoints
  if (
    decoded.startsWith("/auth/callback") ||
    decoded.startsWith("/auth/recovery")
  ) {
    return fallback;
  }

  return decoded;
}

export function getOriginFromRequest(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.trim() || "https";

  if (forwardedHost && !/[\\/\s@]/.test(forwardedHost)) {
    return `${forwardedProto === "http" ? "http" : "https"}://${forwardedHost}`;
  }

  try {
    const parsed = new URL(request.url);
    return parsed.origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function getBrowserOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "http://localhost:3000";
}
