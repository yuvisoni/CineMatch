import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/validation";
import { getHealthStatus } from "@/lib/ml";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const health = getHealthStatus();
    return NextResponse.json(health, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to initialize ML engine.";
    return jsonError(500, "HEALTH_CHECK_FAILED", message);
  }
}
