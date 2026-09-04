import { NextResponse } from "next/server";
import { getTavilyCallCount } from "@/lib/tavilyQuota";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  return NextResponse.json({ calls: getTavilyCallCount() });
}
