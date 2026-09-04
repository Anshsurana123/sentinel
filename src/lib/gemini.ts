import { GoogleGenerativeAI } from "@google/generative-ai";
import { GoogleAIFileManager } from "@google/generative-ai/server";

/**
 * Checks whether Google Gemini API is configured in the current environment.
 */
export function isGeminiConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_API_KEY && process.env.GOOGLE_API_KEY.trim().length > 0
  );
}

/**
 * Returns a Gemini client instance, throwing an explicit error if unconfigured.
 */
export function getGenAI(): GoogleGenerativeAI {
  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error("GOOGLE_API_KEY is not configured in the environment.");
  }
  return new GoogleGenerativeAI(apiKey);
}

/**
 * Returns a Gemini File Manager instance, throwing an explicit error if unconfigured.
 */
export function getFileManager(): GoogleAIFileManager {
  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error("GOOGLE_API_KEY is not configured in the environment.");
  }
  return new GoogleAIFileManager(apiKey);
}

/**
 * Lazy proxy exports for backward compatibility.
 * These will not crash module imports at build time if GOOGLE_API_KEY is absent,
 * and will cleanly throw if accessed when unconfigured.
 */
export const genAI: GoogleGenerativeAI = new Proxy({} as GoogleGenerativeAI, {
  get(_target, prop) {
    const client = getGenAI();
    const val = (client as any)[prop];
    return typeof val === "function" ? val.bind(client) : val;
  },
});

export const fileManager: GoogleAIFileManager = new Proxy(
  {} as GoogleAIFileManager,
  {
    get(_target, prop) {
      const mgr = getFileManager();
      const val = (mgr as any)[prop];
      return typeof val === "function" ? val.bind(mgr) : val;
    },
  }
);
