import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { idSchema } from "@/lib/validation";

/**
 * GET /api/papers/[id]/pdf
 *
 * Authenticates user, verifies resource ownership, and securely proxies the PDF
 * from Supabase Storage to the PDF highlighter viewer on localhost.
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

    if (!paper.supabaseUrl) {
      return NextResponse.json(
        { error: "No PDF URL found for this paper", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    // Fetch the PDF from storage with timeout
    const pdfResponse = await fetch(paper.supabaseUrl, {
      signal: AbortSignal.timeout(20000),
    });

    if (!pdfResponse.ok) {
      return NextResponse.json(
        { error: "Failed to fetch PDF from storage", code: "STORAGE_ERROR" },
        { status: 502 }
      );
    }

    const pdfBuffer = await pdfResponse.arrayBuffer();

    return new NextResponse(pdfBuffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
      },
    });
  } catch (err: any) {
    console.error("[papers/pdf] Proxy error:", err);
    if (err.name === "TimeoutError") {
      return NextResponse.json(
        { error: "Storage fetch timed out", code: "TIMEOUT" },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: "Failed to fetch and proxy PDF", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
