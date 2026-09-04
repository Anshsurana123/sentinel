import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { createClaimSchema } from "@/lib/validation";

/**
 * POST /api/sentinel/claims
 *
 * Authenticates user, validates input, verifies paper ownership and parent claim ownership,
 * then saves the new claim.
 */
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

  const validation = createClaimSchema.safeParse(body);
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

  const {
    text,
    verdict,
    exactSentence,
    pageNumber,
    context,
    paperId,
    parentId,
  } = validation.data;

  try {
    // 1. Verify paper ownership
    const paper = await prisma.paper.findFirst({
      where: { id: paperId, userId: user!.id },
    });

    if (!paper) {
      return NextResponse.json(
        { error: "Paper not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    // 2. If parentId is provided, verify it exists and belongs to the authenticated user
    if (parentId) {
      const parentClaim = await prisma.claim.findFirst({
        where: {
          id: parentId,
          paper: { userId: user!.id },
        },
      });

      if (!parentClaim) {
        return NextResponse.json(
          {
            error: "Parent claim not found or does not belong to user",
            code: "NOT_FOUND",
          },
          { status: 404 }
        );
      }
    }

    const claim = await prisma.claim.create({
      data: {
        text,
        verdict,
        exactSentence: exactSentence ?? null,
        pageNumber: pageNumber ?? null,
        context: context ?? null,
        paperId: paper.id,
        parentId: parentId ?? null,
      },
      include: { paper: true },
    });

    return NextResponse.json({ claim }, { status: 201 });
  } catch (err: any) {
    console.error("[sentinel/claims] Error:", err?.message ?? err);
    return NextResponse.json(
      { error: "Failed to create claim", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
