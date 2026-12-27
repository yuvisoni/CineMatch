import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  ensureUserProfile,
  extractAuthProvider,
  extractInitialDisplayName,
  sanitizeAvatarUrl,
} from "../../lib/auth/profile";
import { sanitizeRedirectPath } from "../../lib/auth/redirects";
import {
  evaluatePasswordStrength,
  mapAuthErrorMessage,
  validateDisplayName,
  validateEmail,
  validateNewPassword,
} from "../../lib/auth/validation";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3082;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function waitForServer(url: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Next.js server not ready at ${url}`);
}

describe("Auth Redirect & Validation Security Utilities", () => {
  it("prevents open redirects while permitting valid internal paths", () => {
    assert.equal(sanitizeRedirectPath("/profile"), "/profile");
    assert.equal(
      sanitizeRedirectPath("/discover?genre=Sci-Fi&sort=weighted"),
      "/discover?genre=Sci-Fi&sort=weighted"
    );

    assert.equal(sanitizeRedirectPath("https://evil.com"), "/");
    assert.equal(sanitizeRedirectPath("//evil.com"), "/");
    assert.equal(sanitizeRedirectPath("/\\evil.com"), "/");
    assert.equal(sanitizeRedirectPath("%2F%2Fevil.com"), "/");
    assert.equal(sanitizeRedirectPath("/login@evil.com"), "/");
    assert.equal(sanitizeRedirectPath("/auth/callback?code=1"), "/");
    assert.equal(sanitizeRedirectPath("/auth/recovery?code=1"), "/");
    assert.equal(sanitizeRedirectPath(null, "/discover"), "/discover");
  });

  it("validates email, display name, password strength, and friendly error mappings", () => {
    assert.equal(validateEmail("reader@cinematch.app"), null);
    assert.ok(validateEmail("bad-email") !== null);
    assert.equal(validateDisplayName("Alex Mercer"), null);
    assert.ok(validateDisplayName("A") !== null);
    assert.equal(validateNewPassword("Short1"), "Password must be at least 8 characters long.");
    assert.equal(validateNewPassword("AllLettersNoDigits"), "Password must contain at least one letter and one number.");
    assert.equal(validateNewPassword("Cinema2026!"), null);

    assert.equal(evaluatePasswordStrength("abc").label, "Weak");
    assert.equal(evaluatePasswordStrength("Cinema2026!").label, "Strong");

    assert.ok(mapAuthErrorMessage("Invalid login credentials", "login").includes("Incorrect email or password"));
    assert.ok(mapAuthErrorMessage("Email not confirmed", "login").includes("confirmed"));
    assert.ok(mapAuthErrorMessage("Email rate limit exceeded", "recovery").includes("Too many"));
    assert.ok(mapAuthErrorMessage("access_denied", "callback").includes("cancelled"));
    assert.ok(mapAuthErrorMessage("otp_expired", "recovery").includes("expired"));
  });
});

describe("Profile Provisioning & Metadata Extraction (Mocked Supabase)", () => {
  it("extracts Google metadata cleanly and preserves previously edited display names", async () => {
    const googleUser = {
      id: "00000000-0000-4000-8000-000000000042",
      email: "cinema.lover@gmail.com",
      app_metadata: { provider: "google" },
      user_metadata: {
        full_name: "Google Name",
        avatar_url: "https://lh3.googleusercontent.com/a/example",
      },
      created_at: "2026-01-01T00:00:00Z",
    } as unknown as User;

    assert.equal(extractAuthProvider(googleUser), "google");
    assert.equal(extractInitialDisplayName(googleUser), "Google Name");
    assert.equal(sanitizeAvatarUrl("http://insecure.example/a.jpg"), null);
    assert.equal(
      sanitizeAvatarUrl("https://lh3.googleusercontent.com/a/example"),
      "https://lh3.googleusercontent.com/a/example"
    );

    // Mock existing profile where user already edited their display name
    let updateCalled = false;
    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: googleUser.id,
                display_name: "Custom Edited Name",
                avatar_url: "https://lh3.googleusercontent.com/a/example",
                created_at: "2026-01-01T00:00:00Z",
                updated_at: "2026-01-02T00:00:00Z",
              },
              error: null,
            }),
          }),
        }),
        update: () => {
          updateCalled = true;
          return {
            eq: () => ({
              select: () => ({ maybeSingle: async () => ({ data: null }) }),
            }),
          };
        },
      }),
    } as unknown as SupabaseClient;

    const existing = await ensureUserProfile(mockSupabase, googleUser);
    assert.equal(existing?.display_name, "Custom Edited Name");
    assert.equal(updateCalled, false);

    // Mock first login when row does not yet exist
    let upsertedPayload: Record<string, unknown> | null = null;
    const mockNewUserSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: upsertedPayload
                ? {
                    ...upsertedPayload,
                    created_at: "2026-12-26T00:00:00Z",
                    updated_at: "2026-12-26T00:00:00Z",
                  }
                : null,
              error: null,
            }),
          }),
        }),
        upsert: async (payload: Record<string, unknown>) => {
          upsertedPayload = payload;
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;

    const created = await ensureUserProfile(mockNewUserSupabase, googleUser);
    assert.equal(created?.display_name, "Google Name");
    assert.equal(
      created?.avatar_url,
      "https://lh3.googleusercontent.com/a/example"
    );
  });
});

describe("Auth Routes, Protected Profile Redirect & Callbacks (Next.js Production Server)", () => {
  let port = 3082;
  let baseUrl = "";
  let serverProc: ReturnType<typeof spawn> | null = null;

  before(async () => {
    const workdir = process.cwd();
    const buildIdPath = path.join(workdir, ".next", "BUILD_ID");
    assert.ok(fs.existsSync(buildIdPath), "Run npm run build first");

    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(
      process.execPath,
      [path.join(workdir, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)],
      {
        cwd: workdir,
        stdio: "ignore",
        env: { ...process.env, NODE_ENV: "production" },
      }
    );
    await waitForServer(`${baseUrl}/api/health`);
  });

  after(() => {
    if (serverProc && serverProc.pid && !serverProc.killed) {
      if (process.platform === "win32") {
        try {
          execFileSync("taskkill", ["/PID", String(serverProc.pid), "/T", "/F"], {
            stdio: "ignore",
          });
        } catch {
          serverProc.kill("SIGTERM");
        }
      } else {
        serverProc.kill("SIGTERM");
      }
    }
  });

  it("renders /login, /signup, /forgot-password, /reset-password cleanly with no-store headers", async () => {
    for (const route of ["/login", "/signup", "/forgot-password", "/reset-password"]) {
      const res = await fetch(`${baseUrl}${route}`);
      assert.equal(res.status, 200, `${route} should return 200`);
      const cache = res.headers.get("cache-control") ?? "";
      assert.ok(cache.includes("no-store"), `${route} must set no-store Cache-Control`);
    }
  });

  it("redirects unauthenticated /profile requests to /login?next=%2Fprofile", async () => {
    const res = await fetch(`${baseUrl}/profile`, { redirect: "manual" });
    assert.equal(res.status, 307);
    const location = res.headers.get("location") ?? "";
    assert.ok(location.includes("/login?next=%2Fprofile"));
  });

  it("handles cancelled OAuth callbacks and invalid recovery/callback codes safely without open redirects", async () => {
    const cancelRes = await fetch(
      `${baseUrl}/auth/callback?error=access_denied&next=https://evil.com`,
      { redirect: "manual" }
    );
    assert.equal(cancelRes.status, 307);
    const cancelLoc = cancelRes.headers.get("location") ?? "";
    assert.ok(cancelLoc.includes("/login?error=oauth_cancelled"));
    assert.ok(!cancelLoc.includes("evil.com"));

    const invalidCodeRes = await fetch(`${baseUrl}/auth/callback?code=bad-code`, {
      redirect: "manual",
    });
    assert.equal(invalidCodeRes.status, 307);
    assert.ok(
      (invalidCodeRes.headers.get("location") ?? "").includes(
        "/login?error=callback_invalid"
      )
    );

    const expiredRecRes = await fetch(
      `${baseUrl}/auth/recovery?error=access_denied`,
      { redirect: "manual" }
    );
    assert.equal(expiredRecRes.status, 307);
    assert.ok(
      (expiredRecRes.headers.get("location") ?? "").includes(
        "/forgot-password?error=recovery_expired"
      )
    );
  });

  it("protects /api/auth/profile PATCH and keeps GET unauthenticated uncached", async () => {
    const getRes = await fetch(`${baseUrl}/api/auth/profile`);
    assert.equal(getRes.status, 200);
    assert.ok((getRes.headers.get("cache-control") ?? "").includes("no-store"));
    const getJson = (await getRes.json()) as { authenticated: boolean };
    assert.equal(getJson.authenticated, false);

    const patchRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Unauthorized Edit" }),
    });
    assert.equal(patchRes.status, 401);
  });
});
