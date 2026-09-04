import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { idSchema } from "@/lib/validation";
import { traverseClaimChain } from "@/lib/sentinel/chain";

/**
 * GET /api/sentinel/chain?claimId=xxx
 *
 * Returns the full citation chain starting from the given claim.
 * Recursively traverses parent claims up to the root, then child descendants down to leaves.
 * Scoped strictly to the authenticated user's papers and claims.
 */
export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const claimId = searchParams.get("claimId");

  const parsed = idSchema.safeParse(claimId);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid claimId query parameter is required", code: "INVALID_INPUT" },
      { status: 400 }
    );
  }

  try {
    const chain = await traverseClaimChain(prisma as any, parsed.data, user!.id);

    if (!chain) {
      return NextResponse.json(
        { error: "Claim not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json({ chain });
  } catch (err: any) {
    console.error("[sentinel/chain] Error:", err?.message ?? err);
    return NextResponse.json(
      { error: "Failed to fetch claim chain", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
