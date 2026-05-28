import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/papers/[id]/pdf
 *
 * Proxies the PDF from Supabase Storage.
 * Server-to-server fetches bypass browser CORS security policies,
 * allowing the PDF Highligher component to render the PDF properly on localhost.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const paper = await prisma.paper.findUnique({
      where: { id },
    });

    if (!paper) {
      return NextResponse.json({ error: "Paper not found" }, { status: 404 });
    }

    if (!paper.supabaseUrl) {
      return NextResponse.json(
        { error: "No PDF URL found for this paper" },
        { status: 404 }
      );
    }

    // Fetch the PDF from Supabase on the server side (not restricted by browser CORS)
    const pdfResponse = await fetch(paper.supabaseUrl);
    if (!pdfResponse.ok) {
      return NextResponse.json(
        { error: "Failed to fetch PDF from storage" },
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
  } catch (err) {
    console.error("[papers/pdf] Proxy error:", err);
    return NextResponse.json(
      { error: "Failed to fetch and proxy PDF" },
      { status: 500 }
    );
  }
}
