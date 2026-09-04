import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { claimQuerySchema } from "@/lib/validation";
import { getGenAI, getFileManager, isGeminiConfigured } from "@/lib/gemini";

// Allow this route to run up to 60 seconds on Vercel to handle large Gemini queries
export const maxDuration = 60;

const EXTRACTION_SYSTEM_PROMPT = `You are a strict, exact-match academic extraction tool.
Your ONLY job is to find text in the provided document that supports or refutes a given claim.
You must return ONLY a valid JSON object. No preamble. No markdown. No explanation.
The JSON must have this exact shape:
{
  "found": boolean,
  "exact_sentence": "the verbatim sentence from the document, copied character-for-character",
  "page_number": number or null,
  "context": "one sentence of surrounding context to help locate it",
  "verdict": "SUPPORTS" | "REFUTES" | "UNRELATED"
}
If you cannot find relevant text, set found to false and exact_sentence to null.`;

const LEARNING_SYSTEM_PROMPT = `You are a strict, helpful academic tutor.
Your ONLY job is to answer the user's question using ONLY information found in the provided document.
You must return ONLY a valid JSON object. No preamble. No markdown. No explanation.
The JSON must have this exact shape:
{
  "found": boolean,
  "answer": "your direct, helpful answer to the question based on the text",
  "exact_sentence": "a verbatim quote from the document that backs up your answer",
  "page_number": number or null,
  "context": "one sentence of surrounding context",
  "verdict": "ANSWERED" | "NOT_FOUND"
}
If you cannot find relevant text to answer the question, set found to false, answer to null, and verdict to "NOT_FOUND".`;

/**
 * POST /api/papers/query
 *
 * Authenticates user, validates claim input, verifies paper ownership,
 * and securely queries Gemini against the paper's Gemini File URI.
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

  const validation = claimQuerySchema.safeParse(body);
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

  const { paperId, claim, mode } = validation.data;

  // --- Verify Paper Ownership directly in Prisma ---
  const paper = await prisma.paper.findFirst({
    where: { id: paperId, userId: user!.id },
  });

  if (!paper) {
    return NextResponse.json(
      { error: "Paper not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  if (!paper.geminiUri || !paper.geminiFileId) {
    return NextResponse.json(
      {
        error: "Paper not found or not yet uploaded to Gemini",
        code: "NOT_INDEXED",
      },
      { status: 422 }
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

  // --- Check File State in Gemini ---
  try {
    const fileManager = getFileManager();
    const geminiFile = await fileManager.getFile(paper.geminiFileId);

    if (geminiFile.state === "PROCESSING") {
      return NextResponse.json(
        {
          error: "Gemini is still indexing this PDF. Please wait a minute and try again.",
          code: "FILE_PROCESSING",
        },
        { status: 422 }
      );
    } else if (geminiFile.state === "FAILED") {
      return NextResponse.json(
        {
          error: "Gemini failed to index this PDF. It might be corrupt or unreadable.",
          code: "FILE_FAILED",
        },
        { status: 422 }
      );
    }
  } catch (err: any) {
    console.error("[papers/query] Failed to check file state:", err?.message ?? err);
  }

  // --- Query Gemini with the file URI + claim ---
  try {
    const genAI = getGenAI();
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction:
        mode === "learn" ? LEARNING_SYSTEM_PROMPT : EXTRACTION_SYSTEM_PROMPT,
    });

    const result = await model.generateContent([
      {
        fileData: {
          mimeType: "application/pdf",
          fileUri: paper.geminiUri,
        },
      },
      {
        text:
          mode === "learn"
            ? `Answer this question using the document: "${claim}"`
            : `Find text in this document relevant to the following claim: "${claim}"`,
      },
    ]);

    const raw = result.response.text();
    const clean = raw.replace(/```json|```/g, "").trim();

    const parsed = JSON.parse(clean);
    return NextResponse.json({
      ...parsed,
      paperTitle: paper.title,
      paperId: paper.id,
      supabaseUrl: paper.supabaseUrl ?? null,
    });
  } catch (err: any) {
    console.error("[papers/query] Gemini Generation Error:", err?.message ?? err);

    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("429") || msg.includes("Quota") || msg.includes("RESOURCE_EXHAUSTED")) {
      return NextResponse.json(
        {
          error: "Gemini API quota exceeded. Please try again later.",
          code: "QUOTA_EXCEEDED",
        },
        { status: 429 }
      );
    }

    if (err instanceof SyntaxError) {
      return NextResponse.json(
        {
          error: "Gemini returned malformed output.",
          code: "MALFORMED_OUTPUT",
        },
        { status: 422 }
      );
    }

    return NextResponse.json(
      { error: "Failed to extract lineage from document.", code: "EXTRACTION_FAILED" },
      { status: 500 }
    );
  }
}
