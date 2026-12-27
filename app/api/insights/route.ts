import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/validation";
import { getInsightsData } from "@/lib/ml";

export const runtime = "nodejs";

export async function GET() {
  try {
    const insights = getInsightsData();
    return NextResponse.json(insights, {
      status: 200,
      headers: {
        "Cache-Control":
          "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load model insights.";
    return jsonError(500, "INSIGHTS_ERROR", message);
  }
}
