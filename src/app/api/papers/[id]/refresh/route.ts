import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { idSchema } from "@/lib/validation";
import { getFileManager, isGeminiConfigured } from "@/lib/gemini";

/**
 * POST /api/papers/[id]/refresh
 *
 * Authenticates user, verifies resource ownership, and re-uploads a PDF
 * to the Gemini File API when the previous URI has expired.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      return NextResponse.json(
        { error: "Invalid paper ID format", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const paper = await prisma.paper.findFirst({
      where: { id: parsedId.data, userId: user!.id },
    });

    if (!paper) {
      return NextResponse.json(
        { error: "Paper not found", code: "NOT_FOUND" },
        { status: 404 }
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

    const formData = await req.formData();
    const file = formData.get("pdf") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const fileManager = getFileManager();
    const uploadResult = await fileManager.uploadFile(
      Buffer.from(await file.arrayBuffer()),
      {
        mimeType: "application/pdf",
        displayName: paper.title,
      }
    );

    await prisma.paper.update({
      where: { id: paper.id },
      data: {
        geminiUri: uploadResult.file.uri,
        geminiFileId: uploadResult.file.name,
      },
    });

    return NextResponse.json({ success: true, paperId: paper.id });
  } catch (err) {
    console.error("[papers/refresh] Error:", err);
    return NextResponse.json(
      { error: "Failed to refresh paper", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
