import { z } from "zod";

/**
 * Common Identifier Schema (CUID / UUID / standard ID string)
 */
export const idSchema = z
  .string()
  .trim()
  .min(1, "ID cannot be empty")
  .max(128, "ID is too long");

/**
 * Paper Query Schema (POST /api/papers/query)
 */
export const claimQuerySchema = z.object({
  paperId: idSchema,
  claim: z
    .string()
    .trim()
    .min(1, "Claim cannot be empty")
    .max(2000, "Claim exceeds maximum length of 2000 characters"),
  mode: z.enum(["fact_check", "learn"]).default("fact_check"),
});

export type ClaimQueryInput = z.infer<typeof claimQuerySchema>;

/**
 * Claim Creation Schema (POST /api/sentinel/claims)
 */
export const createClaimSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Text cannot be empty")
    .max(4000, "Text exceeds maximum length of 4000 characters"),
  verdict: z.enum(["SUPPORTS", "REFUTES", "UNRELATED", "ANSWERED", "NOT_FOUND"]),
  exactSentence: z.string().max(4000).nullable().optional(),
  pageNumber: z.number().int().positive().max(50000).nullable().optional(),
  context: z.string().max(4000).nullable().optional(),
  paperId: idSchema,
  parentId: idSchema.nullable().optional(),
});

export type CreateClaimInput = z.infer<typeof createClaimSchema>;

/**
 * Upload Start Schema (POST /api/papers/upload/start)
 */
export const uploadStartSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title cannot be empty")
    .max(255, "Title is too long"),
  size: z
    .number()
    .int()
    .positive("Size must be positive")
    .max(50 * 1024 * 1024, "File size exceeds 50MB limit"),
  mimeType: z.literal("application/pdf"),
});

export type UploadStartInput = z.infer<typeof uploadStartSchema>;

/**
 * Upload Finish Schema (POST /api/papers/upload/finish)
 */
export const uploadFinishSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title cannot be empty")
    .max(255, "Title is too long"),
  uniqueTitle: z
    .string()
    .trim()
    .min(1, "Unique title cannot be empty")
    .max(255, "Unique title is too long"),
  supabaseUrl: z
    .string()
    .url("Invalid Supabase URL")
    .max(2048, "URL is too long")
    .nullable()
    .optional(),
});

export type UploadFinishInput = z.infer<typeof uploadFinishSchema>;

/**
 * Academic Event Schema (POST /api/intelligence/events)
 */
export const academicEventSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title cannot be empty")
    .max(255, "Title is too long"),
  eventType: z.enum(["exam", "mock", "test", "deadline", "other"]),
  subject: z.string().trim().max(255).nullable().optional(),
  date: z
    .string()
    .refine((d) => !isNaN(Date.parse(d)), "Invalid ISO date string"),
  source: z.string().trim().max(255).nullable().optional(),
});

export type AcademicEventInput = z.infer<typeof academicEventSchema>;

/**
 * Generate Plan Schema (POST /api/intelligence/generate-plan)
 */
export const generatePlanSchema = z.object({
  eventId: idSchema,
  uncoveredTopics: z
    .string()
    .trim()
    .min(1, "Uncovered topics cannot be empty")
    .max(4000, "Uncovered topics exceed maximum length of 4000 characters"),
});

export type GeneratePlanInput = z.infer<typeof generatePlanSchema>;

/**
 * Progress Patch Schema (PATCH /api/intelligence/progress)
 */
export const progressPatchSchema = z.object({
  planId: idSchema,
  dayIndex: z.number().int().min(0, "dayIndex must be non-negative").max(365, "dayIndex out of range"),
  completed: z.boolean(),
});

export type ProgressPatchInput = z.infer<typeof progressPatchSchema>;

/**
 * Rosetta Parse Schema (POST /api/rosetta/parse)
 */
export const rosettaParseSchema = z.object({
  equation: z
    .string()
    .trim()
    .min(1, "Equation cannot be empty")
    .max(1000, "Equation exceeds maximum length of 1000 characters"),
});

export type RosettaParseInput = z.infer<typeof rosettaParseSchema>;
