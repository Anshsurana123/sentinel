import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { uploadStartSchema } from "@/lib/validation";
import { isGeminiConfigured } from "@/lib/gemini";

/**
 * POST /api/papers/upload/start
 *
 * Starts a resumable upload session with the Gemini File API.
 * Returns an upload URL that the client can safely POST to directly, bypassing Vercel limits.
 */
export async function POST(req: NextRequest) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const validation = uploadStartSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        code: "INVALID_INPUT",
        details: validation.error.format(),
      },
      { status: 400 }
    );
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error: "Gemini API is not configured in this environment",
        code: "SERVICE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  try {
    const { title, size, mimeType } = validation.data;
    const apiKey = process.env.GOOGLE_API_KEY!;

    const startRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`,
      {
        method: "POST",
        headers: {
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": size.toString(),
          "X-Goog-Upload-Header-Content-Type": mimeType,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ file: { displayName: title } }),
      }
    );

    if (!startRes.ok) {
      console.error("[upload/start] Gemini Error status:", startRes.status);
      return NextResponse.json(
        { error: "Failed to start Gemini upload session", code: "PROVIDER_ERROR" },
        { status: 502 }
      );
    }

    const uploadUrlStr = startRes.headers.get("x-goog-upload-url");
    if (!uploadUrlStr) {
      return NextResponse.json(
        { error: "No upload URL returned from provider", code: "PROVIDER_ERROR" },
        { status: 502 }
      );
    }

    // Strip the API Key from the URL so the client doesn't see it
    const urlObj = new URL(uploadUrlStr);
    urlObj.searchParams.delete("key");

    return NextResponse.json({ uploadUrl: urlObj.toString() });
  } catch (err: any) {
    console.error("[upload/start] Error:", err?.message ?? err);
    return NextResponse.json(
      { error: "Failed to initiate file upload", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
