import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { uploadFinishSchema } from "@/lib/validation";
import { getFileManager, isGeminiConfigured } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireUser();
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

  const validation = uploadFinishSchema.safeParse(body);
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
    const { title, uniqueTitle, supabaseUrl } = validation.data;

    const fileManager = getFileManager();
    const files = await fileManager.listFiles();

    const uploadedFile = files.files?.find((f) => f.displayName === uniqueTitle);
    if (!uploadedFile) {
      return NextResponse.json(
        { error: "File upload verification failed", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    const paper = await prisma.paper.create({
      data: {
        title,
        geminiUri: uploadedFile.uri,
        geminiFileId: uploadedFile.name,
        supabaseUrl: supabaseUrl ?? null,
        userId: user!.id,
      },
    });

    return NextResponse.json({
      paperId: paper.id,
      title: paper.title,
      geminiUri: uploadedFile.uri,
      supabaseUrl: paper.supabaseUrl,
    });
  } catch (err: any) {
    console.error("[upload/finish] Error:", err?.message ?? err);
    return NextResponse.json(
      { error: "Failed to save paper metadata", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
