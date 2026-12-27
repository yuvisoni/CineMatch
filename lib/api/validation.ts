import { NextResponse } from "next/server";

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export function jsonError(
  status: number,
  code: string,
  message: string
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    { status }
  );
}

export function parsePositiveIntParam(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
  fieldName: string
): { value: number } | { error: NextResponse<ApiErrorBody> } {
  if (raw === null || raw.trim() === "") {
    return { value: fallback };
  }
  if (!/^\d+$/.test(raw.trim())) {
    return {
      error: jsonError(
        400,
        "INVALID_PARAMETER",
        `Parameter '${fieldName}' must be a positive integer.`
      ),
    };
  }
  const num = Number(raw.trim());
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return {
      error: jsonError(
        400,
        "OUT_OF_RANGE",
        `Parameter '${fieldName}' must be between ${min} and ${max}.`
      ),
    };
  }
  return { value: num };
}

export function parseOptionalIntParam(
  raw: string | null,
  min: number,
  max: number,
  fieldName: string
): { value: number | undefined } | { error: NextResponse<ApiErrorBody> } {
  if (raw === null || raw.trim() === "") {
    return { value: undefined };
  }
  if (!/^-?\d+$/.test(raw.trim())) {
    return {
      error: jsonError(
        400,
        "INVALID_PARAMETER",
        `Parameter '${fieldName}' must be an integer.`
      ),
    };
  }
  const num = Number(raw.trim());
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return {
      error: jsonError(
        400,
        "OUT_OF_RANGE",
        `Parameter '${fieldName}' must be between ${min} and ${max}.`
      ),
    };
  }
  return { value: num };
}

export function parseOptionalFloatParam(
  raw: string | null,
  min: number,
  max: number,
  fieldName: string
): { value: number | undefined } | { error: NextResponse<ApiErrorBody> } {
  if (raw === null || raw.trim() === "") {
    return { value: undefined };
  }
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < min || num > max) {
    return {
      error: jsonError(
        400,
        "OUT_OF_RANGE",
        `Parameter '${fieldName}' must be a number between ${min} and ${max}.`
      ),
    };
  }
  return { value: num };
}

export async function readBoundedJsonBody(
  request: Request,
  maxBytes = 32_768
): Promise<
  { data: Record<string, unknown> } | { error: NextResponse<ApiErrorBody> }
> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return {
        error: jsonError(
          413,
          "PAYLOAD_TOO_LARGE",
          `Request body exceeds maximum size of ${maxBytes} bytes.`
        ),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      error: jsonError(400, "INVALID_BODY", "Unable to read request body."),
    };
  }

  if (Buffer.byteLength(rawText, "utf-8") > maxBytes) {
    return {
      error: jsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Request body exceeds maximum size of ${maxBytes} bytes.`
      ),
    };
  }

  if (!rawText.trim()) {
    return { data: {} };
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {
        error: jsonError(
          400,
          "INVALID_JSON",
          "Request body must be a JSON object."
        ),
      };
    }
    return { data: parsed as Record<string, unknown> };
  } catch {
    return {
      error: jsonError(400, "INVALID_JSON", "Malformed JSON request body."),
    };
  }
}
