import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { idSchema } from "@/lib/validation";
import { getFileManager, isGeminiConfigured } from "@/lib/gemini";

/**
 * GET /api/papers/[id]
 *
 * Authenticates user, verifies ownership, and redirects to the Supabase Storage
 * URL for the paper's PDF. Never proxies through Vercel.
 */
export async function GET(
  _req: NextRequest,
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

    if (paper.supabaseUrl) {
      return NextResponse.redirect(paper.supabaseUrl);
    }

    return NextResponse.json(
      { error: "No PDF URL found for this paper", code: "NOT_FOUND" },
      { status: 404 }
    );
  } catch (err) {
    console.error("[papers/get] Error:", err);
    return NextResponse.json(
      { error: "Failed to fetch paper", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/papers/[id]
 *
 * Authenticates user, verifies resource ownership, cleans up claims and paper,
 * and frees up Gemini file storage if applicable.
 */
export async function DELETE(
  _req: NextRequest,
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

    // Attempt to delete from Gemini File API if configured
    if (paper.geminiFileId && isGeminiConfigured()) {
      try {
        const fileManager = getFileManager();
        await fileManager.deleteFile(paper.geminiFileId);
      } catch (err) {
        console.error("[papers/delete] Failed to delete file from Gemini:", err);
      }
    }

    // Delete related claims first, then the paper
    await prisma.claim.deleteMany({
      where: { paperId: paper.id },
    });

    await prisma.paper.delete({
      where: { id: paper.id },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[papers/delete] Error deleting paper:", err);
    return NextResponse.json(
      { error: "Failed to delete paper", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
