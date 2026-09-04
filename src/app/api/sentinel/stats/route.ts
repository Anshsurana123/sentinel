import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

/**
 * GET /api/sentinel/stats
 *
 * Returns aggregate verdict counts, recent claims, and top papers by claim count,
 * strictly scoped to the authenticated user's data.
 */
export async function GET() {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const userId = user!.id;

  try {
    const [total, supports, refutes, unrelated, answered, recentClaims, topPapers] =
      await Promise.all([
        prisma.claim.count({
          where: { paper: { userId } },
        }),
        prisma.claim.count({
          where: { verdict: "SUPPORTS", paper: { userId } },
        }),
        prisma.claim.count({
          where: { verdict: "REFUTES", paper: { userId } },
        }),
        prisma.claim.count({
          where: { verdict: "UNRELATED", paper: { userId } },
        }),
        prisma.claim.count({
          where: { verdict: "ANSWERED", paper: { userId } },
        }),
        prisma.claim.findMany({
          where: { paper: { userId } },
          orderBy: { createdAt: "desc" },
          take: 5,
          include: { paper: true },
        }),
        prisma.paper.findMany({
          where: { userId },
          take: 5,
          include: {
            _count: { select: { claims: true } },
          },
          orderBy: { claims: { _count: "desc" } },
        }),
      ]);

    return NextResponse.json({
      total,
      supports,
      refutes,
      unrelated,
      answered,
      recentClaims: recentClaims.map((c) => ({
        text: c.text,
        verdict: c.verdict,
        paperTitle: c.paper.title,
        createdAt: c.createdAt.toISOString(),
      })),
      topPapers: topPapers.map((p) => ({
        title: p.title,
        claimCount: p._count.claims,
      })),
    });
  } catch (err: any) {
    console.error("[sentinel/stats] Error:", err?.message ?? err);
    return NextResponse.json(
      { error: "Failed to fetch stats", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
