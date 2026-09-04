import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

/**
 * GET /api/papers
 *
 * Returns uploaded papers belonging to the authenticated user.
 * Used by the Lineage Engine UI to populate the paper selector.
 */
export async function GET() {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  try {
    const papers = await prisma.paper.findMany({
      where: { userId: user!.id },
      orderBy: { uploadedAt: "desc" },
      select: {
        id: true,
        title: true,
        geminiUri: true,
        supabaseUrl: true,
        uploadedAt: true,
      },
    });

    return NextResponse.json(
      papers.map((p) => ({
        id: p.id,
        title: p.title,
        ready: !!p.geminiUri,
        supabaseUrl: p.supabaseUrl ?? null,
        uploadedAt: p.uploadedAt,
      }))
    );
  } catch (err) {
    console.error("[papers/get] Error:", err);
    return NextResponse.json(
      { error: "Failed to fetch papers", code: "DATABASE_ERROR" },
      { status: 500 }
    );
  }
}
