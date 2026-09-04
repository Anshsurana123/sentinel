import { NextRequest, NextResponse } from "next/server";
import { rosettaParseSchema } from "@/lib/validation";
import { getGenAI, isGeminiConfigured } from "@/lib/gemini";

const systemInstruction = `You are a physics-to-calculus translation engine. When given a physics equation, return ONLY a valid JSON object with no markdown, no preamble, no explanation outside the JSON.
Return this exact shape:
{
  "physics_form": "the original equation in LaTeX",
  "calculus_form": "the full calculus/derivative form in LaTeX",
  "components": [
    {
      "symbol": "F",
      "meaning": "Net Force",
      "unit": "Newtons (N)",
      "calculus_role": "The result of mass times the second derivative of position"
    }
  ],
  "graph_config": {
    "type": "position_time" | "velocity_time" | "force_displacement" | "oscillation",
    "x_label": "Time (s)",
    "y_label": "Position (m)",
    "equation_js": "Math.sin(t) * amplitude"
  },
  "simulation_type": "pendulum" | "spring" | "projectile" | "none",
  "plain_english": "One sentence explanation of what this equation physically means"
}`;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const validation = rosettaParseSchema.safeParse(body);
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

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error: "Gemini API is not configured in this environment",
        code: "SERVICE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  try {
    const { equation } = validation.data;
    const genAI = getGenAI();
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: systemInstruction,
    });

    const result = await model.generateContent(equation);
    const text = result.response.text();

    // Strip out Markdown fences if the model included them
    let jsonStr = text.trim();
    if (jsonStr.startsWith("```json")) {
      jsonStr = jsonStr.replace(/^```json/, "");
      jsonStr = jsonStr.replace(/```$/, "");
    } else if (jsonStr.startsWith("```")) {
      jsonStr = jsonStr.replace(/^```/, "");
      jsonStr = jsonStr.replace(/```$/, "");
    }

    jsonStr = jsonStr.trim();

    try {
      const parsed = JSON.parse(jsonStr);
      return NextResponse.json(parsed);
    } catch {
      console.error("[rosetta/parse] Failed to parse Gemini response as JSON:", jsonStr);
      return NextResponse.json(
        {
          error: "Failed to parse API response. Invalid format returned.",
          code: "MALFORMED_OUTPUT",
        },
        { status: 422 }
      );
    }
  } catch (error: any) {
    console.error("[rosetta/parse] Error:", error?.message ?? error);
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes("429") || msg.includes("Quota") || msg.includes("RESOURCE_EXHAUSTED")) {
      return NextResponse.json(
        {
          error: "Gemini API quota exceeded. Please try again later.",
          code: "QUOTA_EXCEEDED",
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: "Translation processing failed", code: "PROCESSING_FAILED" },
      { status: 500 }
    );
  }
}
