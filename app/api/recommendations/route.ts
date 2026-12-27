import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, readBoundedJsonBody } from "@/lib/api/validation";
import {
  getUserRatingsInternal,
  isKnownUser,
  recommendCollaborative,
} from "@/lib/ml";
import { recommendPersonalizedWithModernRatings } from "@/lib/ml/modern-content";
import type { RecommendationMode } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_MODES = new Set<RecommendationMode>([
  "hybrid",
  "content",
  "collaborative",
]);

function parseUserRatings(
  raw: unknown
): { ratings: Record<number, number> } | { errorMessage: string } {
  if (raw === undefined || raw === null) {
    return { ratings: {} };
  }

  const parsed: Record<number, number> = {};

  if (Array.isArray(raw)) {
    if (raw.length > 200) {
      return { errorMessage: "At most 200 movie ratings are allowed per request." };
    }
    for (const item of raw) {
      if (typeof item !== "object" || item === null) {
        return { errorMessage: "Each rating entry must be an object with movieId and rating." };
      }
      const entry = item as Record<string, unknown>;
      const mid = Number(entry.movieId);
      const rating = Number(entry.rating);
      if (!Number.isInteger(mid) || mid <= 0) {
        return { errorMessage: "Each rating entry must specify a positive integer movieId." };
      }
      if (!Number.isFinite(rating) || rating < 0.5 || rating > 5.0) {
        return { errorMessage: "Each rating value must be between 0.5 and 5.0." };
      }
      parsed[mid] = rating;
    }
    return { ratings: parsed };
  }

  if (typeof raw === "object") {
    const entries = Object.entries(raw as Record<string, unknown>);
    if (entries.length > 200) {
      return { errorMessage: "At most 200 movie ratings are allowed per request." };
    }
    for (const [midKey, val] of entries) {
      if (!/^\d+$/.test(midKey)) {
        return { errorMessage: `Invalid movieId key '${midKey}' in ratings.` };
      }
      const mid = Number(midKey);
      const rating = Number(val);
      if (!Number.isInteger(mid) || mid <= 0) {
        return { errorMessage: `Invalid movieId '${midKey}' in ratings.` };
      }
      if (!Number.isFinite(rating) || rating < 0.5 || rating > 5.0) {
        return { errorMessage: "Each rating value must be between 0.5 and 5.0." };
      }
      parsed[mid] = rating;
    }
    return { ratings: parsed };
  }

  return { errorMessage: "Field 'ratings' must be an object map or array." };
}

export async function POST(request: NextRequest) {
  try {
    const bodyRes = await readBoundedJsonBody(request, 32_768);
    if ("error" in bodyRes) return bodyRes.error;
    const body = bodyRes.data;

    const modeRaw = body.mode ?? "hybrid";
    if (
      typeof modeRaw !== "string" ||
      !VALID_MODES.has(modeRaw as RecommendationMode)
    ) {
      return jsonError(
        400,
        "INVALID_MODE",
        "Field 'mode' must be one of: hybrid, content, collaborative."
      );
    }
    const mode = modeRaw as RecommendationMode;

    let userId: number | null = null;
    if (body.userId !== undefined && body.userId !== null) {
      const parsedUid = Number(body.userId);
      if (!Number.isInteger(parsedUid) || parsedUid <= 0) {
        return jsonError(
          400,
          "INVALID_USER_ID",
          "Field 'userId' must be a positive integer."
        );
      }
      userId = parsedUid;
    }

    const topNRaw = body.topN ?? 10;
    const topN = Number(topNRaw);
    if (!Number.isInteger(topN) || topN < 1 || topN > 50) {
      return jsonError(
        400,
        "INVALID_TOP_N",
        "Field 'topN' must be an integer between 1 and 50."
      );
    }

    const contentWeightRaw = body.contentWeight ?? 0.5;
    const contentWeight = Number(contentWeightRaw);
    if (
      !Number.isFinite(contentWeight) ||
      contentWeight < 0 ||
      contentWeight > 1
    ) {
      return jsonError(
        400,
        "INVALID_WEIGHT",
        "Field 'contentWeight' must be a number between 0 and 1."
      );
    }

    let excludeIds: Set<number> | undefined;
    if (body.excludeIds !== undefined && body.excludeIds !== null) {
      if (!Array.isArray(body.excludeIds)) {
        return jsonError(
          400,
          "INVALID_EXCLUDE_IDS",
          "Field 'excludeIds' must be an array of movie IDs."
        );
      }
      if (body.excludeIds.length > 500) {
        return jsonError(
          400,
          "TOO_MANY_EXCLUSIONS",
          "Field 'excludeIds' cannot contain more than 500 entries."
        );
      }
      excludeIds = new Set<number>();
      for (const rawId of body.excludeIds) {
        const mid = Number(rawId);
        if (!Number.isInteger(mid) || mid <= 0) {
          return jsonError(
            400,
            "INVALID_EXCLUDE_IDS",
            "Every entry in 'excludeIds' must be a positive integer."
          );
        }
        excludeIds.add(mid);
      }
    }

    const ratingsRes = parseUserRatings(body.ratings ?? body.userRatings);
    if ("errorMessage" in ratingsRes) {
      return jsonError(400, "INVALID_RATINGS", ratingsRes.errorMessage);
    }
    let userRatings = ratingsRes.ratings;

    if (mode === "collaborative") {
      if (userId === null) {
        return jsonError(
          400,
          "USER_ID_REQUIRED",
          "Field 'userId' is required for collaborative recommendations."
        );
      }
      if (!isKnownUser(userId)) {
        return jsonError(
          404,
          "USER_NOT_FOUND",
          `Historical user ${userId} was not found.`
        );
      }
      const items = recommendCollaborative({ userId, topN, excludeIds });
      return NextResponse.json(
        {
          mode,
          count: items.length,
          meta: { knownUser: true, coldStart: false },
          items,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const knownUser = userId !== null && isKnownUser(userId);
    if (knownUser && userId !== null) {
      const historical = getUserRatingsInternal(userId);
      if (historical) {
        if (Object.keys(userRatings).length === 0) {
          userRatings = historical;
        } else {
          // Always exclude historical seen movies for known users even when custom ratings are passed
          const mergedExcludes = new Set<number>(excludeIds ?? []);
          for (const seenId of Object.keys(historical)) {
            mergedExcludes.add(Number(seenId));
          }
          excludeIds = mergedExcludes;
        }
      }
    }

    if (Object.keys(userRatings).length === 0) {
      return NextResponse.json(
        {
          mode,
          count: 0,
          meta: { knownUser, coldStart: !knownUser },
          items: [],
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (mode === "content") {
      const items = await recommendPersonalizedWithModernRatings({
        mode: "content",
        userRatings,
        userId,
        topN,
        excludeIds,
      });
      return NextResponse.json(
        {
          mode,
          count: items.length,
          meta: { knownUser, coldStart: !knownUser },
          items,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const items = await recommendPersonalizedWithModernRatings({
      mode: "hybrid",
      userRatings,
      userId,
      contentWeight,
      topN,
      excludeIds,
    });

    return NextResponse.json(
      {
        mode,
        count: items.length,
        meta: {
          knownUser,
          coldStart: !knownUser,
          contentWeight,
          collaborativeWeight: Number((1 - contentWeight).toFixed(4)),
        },
        items,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate recommendations.";
    return jsonError(500, "RECOMMENDATION_ERROR", message);
  }
}
