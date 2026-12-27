import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, parsePositiveIntParam } from "@/lib/api/validation";
import { getHistoricalUserSummary } from "@/lib/ml";

export const runtime = "nodejs";

const CURATED_HISTORICAL_USERS = [1, 42, 100, 414, 599];

export async function GET(request: NextRequest) {
  try {
    const rawUserId = request.nextUrl.searchParams.get("userId");
    const uidRes = parsePositiveIntParam(rawUserId, 1, 1, 10_000, "userId");
    if ("error" in uidRes) return uidRes.error;

    const summary = getHistoricalUserSummary(uidRes.value);
    if (!summary.exists) {
      return jsonError(
        404,
        "USER_NOT_FOUND",
        `Historical MovieLens user ${uidRes.value} was not found.`
      );
    }

    return NextResponse.json(
      {
        curatedUserIds: CURATED_HISTORICAL_USERS,
        summary,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load historical user profile.";
    return jsonError(500, "HISTORICAL_USER_ERROR", message);
  }
}
