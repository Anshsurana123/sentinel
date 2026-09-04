import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  claimQuerySchema,
  createClaimSchema,
  uploadStartSchema,
  uploadFinishSchema,
  academicEventSchema,
  progressPatchSchema,
  rosettaParseSchema,
  idSchema,
} from "../src/lib/validation.js";

describe("Validation Schemas", () => {
  describe("idSchema", () => {
    test("accepts valid IDs", () => {
      assert.ok(idSchema.safeParse("cuid1234567890").success);
      assert.ok(idSchema.safeParse("123e4567-e89b-12d3-a456-426614174000").success);
    });

    test("rejects empty ID", () => {
      assert.strictEqual(idSchema.safeParse("").success, false);
      assert.strictEqual(idSchema.safeParse("   ").success, false);
    });

    test("rejects oversized ID", () => {
      assert.strictEqual(idSchema.safeParse("a".repeat(129)).success, false);
    });
  });

  describe("claimQuerySchema", () => {
    test("accepts valid fact_check query", () => {
      const result = claimQuerySchema.safeParse({
        paperId: "paper-123",
        claim: "Quantum entanglement demonstrates non-locality.",
        mode: "fact_check",
      });
      assert.ok(result.success);
      if (result.success) {
        assert.strictEqual(result.data.mode, "fact_check");
      }
    });

    test("accepts valid learn mode query", () => {
      const result = claimQuerySchema.safeParse({
        paperId: "paper-123",
        claim: "What is the main finding regarding non-locality?",
        mode: "learn",
      });
      assert.ok(result.success);
      if (result.success) {
        assert.strictEqual(result.data.mode, "learn");
      }
    });

    test("defaults mode to fact_check when omitted", () => {
      const result = claimQuerySchema.safeParse({
        paperId: "paper-123",
        claim: "A valid claim statement.",
      });
      assert.ok(result.success);
      if (result.success) {
        assert.strictEqual(result.data.mode, "fact_check");
      }
    });

    test("rejects oversized claim (>2000 chars)", () => {
      const result = claimQuerySchema.safeParse({
        paperId: "paper-123",
        claim: "x".repeat(2001),
      });
      assert.strictEqual(result.success, false);
    });

    test("rejects empty claim", () => {
      const result = claimQuerySchema.safeParse({
        paperId: "paper-123",
        claim: "   ",
      });
      assert.strictEqual(result.success, false);
    });

    test("rejects invalid mode", () => {
      const result = claimQuerySchema.safeParse({
        paperId: "paper-123",
        claim: "Valid claim",
        mode: "unknown_mode",
      });
      assert.strictEqual(result.success, false);
    });
  });

  describe("createClaimSchema", () => {
    test("accepts valid complete claim payload", () => {
      const result = createClaimSchema.safeParse({
        text: "The speed of light is constant in all inertial frames.",
        verdict: "SUPPORTS",
        exactSentence: "The velocity of light c is independent of the motion of the source.",
        pageNumber: 3,
        context: "Electrodynamics of moving bodies section 2.",
        paperId: "paper-456",
        parentId: "claim-root",
      });
      assert.ok(result.success);
    });

    test("accepts valid claim without optional parent and metadata", () => {
      const result = createClaimSchema.safeParse({
        text: "Special relativity holds.",
        verdict: "SUPPORTS",
        paperId: "paper-456",
      });
      assert.ok(result.success);
    });

    test("rejects invalid verdict", () => {
      const result = createClaimSchema.safeParse({
        text: "Valid text",
        verdict: "INVALID_VERDICT",
        paperId: "paper-456",
      });
      assert.strictEqual(result.success, false);
    });

    test("rejects oversized claim text (>4000 chars)", () => {
      const result = createClaimSchema.safeParse({
        text: "a".repeat(4001),
        verdict: "SUPPORTS",
        paperId: "paper-456",
      });
      assert.strictEqual(result.success, false);
    });
  });

  describe("uploadStartSchema", () => {
    test("accepts valid PDF upload parameters", () => {
      const result = uploadStartSchema.safeParse({
        title: "Einstein 1905 Paper",
        size: 1024 * 1024 * 5, // 5MB
        mimeType: "application/pdf",
      });
      assert.ok(result.success);
    });

    test("rejects non-PDF mime types", () => {
      const result = uploadStartSchema.safeParse({
        title: "Malicious Script",
        size: 1024,
        mimeType: "application/x-sh",
      });
      assert.strictEqual(result.success, false);
    });

    test("rejects oversized files (>50MB)", () => {
      const result = uploadStartSchema.safeParse({
        title: "Giant File",
        size: 51 * 1024 * 1024,
        mimeType: "application/pdf",
      });
      assert.strictEqual(result.success, false);
    });
  });

  describe("rosettaParseSchema", () => {
    test("accepts valid physics equation", () => {
      const result = rosettaParseSchema.safeParse({
        equation: "F = m * a",
      });
      assert.ok(result.success);
    });

    test("rejects oversized equation string (>1000 chars)", () => {
      const result = rosettaParseSchema.safeParse({
        equation: "e".repeat(1001),
      });
      assert.strictEqual(result.success, false);
    });

    test("rejects empty equation", () => {
      const result = rosettaParseSchema.safeParse({
        equation: "   ",
      });
      assert.strictEqual(result.success, false);
    });
  });

  describe("academicEventSchema & progressPatchSchema", () => {
    test("accepts valid event", () => {
      const result = academicEventSchema.safeParse({
        title: "Physics Final",
        eventType: "exam",
        subject: "Physics",
        date: "2026-06-15T09:00:00.000Z",
      });
      assert.ok(result.success);
    });

    test("rejects invalid date string", () => {
      const result = academicEventSchema.safeParse({
        title: "Physics Final",
        eventType: "exam",
        date: "not-a-date",
      });
      assert.strictEqual(result.success, false);
    });

    test("accepts valid progress patch", () => {
      const result = progressPatchSchema.safeParse({
        planId: "plan-123",
        dayIndex: 2,
        completed: true,
      });
      assert.ok(result.success);
    });
  });
});
