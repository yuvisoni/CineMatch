import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const OUTAGE_PORT = 3108;
const LIVE_PORT = 3109;

async function waitForServer(url: string, timeoutMs = 25_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function killServer(proc: ChildProcess | null): void {
  if (proc && proc.pid) {
    if (process.platform === "win32") {
      try {
        execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } catch {
        proc.kill("SIGKILL");
      }
    } else {
      proc.kill("SIGTERM");
    }
  }
}

describe("Homepage SSR & Graceful TMDB Outage Resilience", () => {
  let outageProc: ChildProcess | null = null;

  before(async () => {
    const nextBin = path.join(
      process.cwd(),
      "node_modules",
      "next",
      "dist",
      "bin",
      "next"
    );
    outageProc = spawn(
      process.execPath,
      [nextBin, "start", "-p", String(OUTAGE_PORT)],
      {
        cwd: process.cwd(),
        stdio: "ignore",
        env: { ...process.env, TMDB_READ_ACCESS_TOKEN: "" },
      }
    );
    await waitForServer(`http://127.0.0.1:${OUTAGE_PORT}`);
  });

  after(() => killServer(outageProc));

  it("renders homepage SSR cleanly during TMDB outage without Phase 02 placeholder text", async () => {
    const res = await fetch(`http://127.0.0.1:${OUTAGE_PORT}/`);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.ok(html.includes("CineMatch"));
    assert.ok(html.includes("Popular Picks"));
    assert.ok(html.includes("Top Rated Movies"));
    assert.ok(html.includes("Browse by Genre"));
    assert.ok(
      html.includes(
        "This product uses the TMDB API but is not endorsed or certified by TMDB."
      )
    );
    assert.ok(html.includes("Yuvraj Soni"));
    assert.ok(html.includes("https://github.com/yuvisoni/CineMatch"));
    assert.ok(!html.includes("Phase 02 Foundation"));
    assert.ok(!html.includes("Architecture Migration Complete"));
  });
});

describe("Homepage SSR with Live TMDB Enrichment", () => {
  let liveProc: ChildProcess | null = null;

  before(async () => {
    const envLocalPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(envLocalPath);
    }

    const nextBin = path.join(
      process.cwd(),
      "node_modules",
      "next",
      "dist",
      "bin",
      "next"
    );
    liveProc = spawn(
      process.execPath,
      [nextBin, "start", "-p", String(LIVE_PORT)],
      {
        cwd: process.cwd(),
        stdio: "ignore",
      }
    );
    await waitForServer(`http://127.0.0.1:${LIVE_PORT}`);
  });

  after(() => killServer(liveProc));

  it("renders live TMDB hero backdrop, Shawshank Redemption poster, and zero leaked token", async () => {
    const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim() ?? "";
    const res = await fetch(`http://127.0.0.1:${LIVE_PORT}/`);
    assert.equal(res.status, 200);
    const html = await res.text();

    if (token) {
      assert.ok(!html.includes(token));
    }
    assert.ok(html.includes("Inception"));
    assert.ok(html.includes("The Shawshank Redemption"));
    assert.ok(html.includes("9cqNxx0GxF0bflZmeSMuL5tnGzr"));
    assert.ok(html.includes("https://image.tmdb.org/t/p/"));
  });
});
