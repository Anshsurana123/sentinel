import { test, describe } from "node:test";
import assert from "node:assert/strict";

interface MockPaper {
  id: string;
  title: string;
  userId: string;
  geminiUri: string | null;
  geminiFileId: string | null;
  supabaseUrl: string | null;
}

interface MockClaim {
  id: string;
  text: string;
  verdict: string;
  paperId: string;
  parentId: string | null;
}

describe("Authorization & Cross-Tenant Resource Isolation", () => {
  const userA = "user-alice-111";
  const userB = "user-bob-222";

  // Mock DB store
  let papers: MockPaper[] = [];
  let claims: MockClaim[] = [];

  function resetDb() {
    papers = [
      {
        id: "paper-alice-1",
        title: "Alice Research",
        userId: userA,
        geminiUri: "files/alice-doc",
        geminiFileId: "files/alice-doc",
        supabaseUrl: "https://supabase.co/storage/v1/object/public/papers/user-alice-111/doc.pdf",
      },
      {
        id: "paper-bob-secret",
        title: "Bob Confidential Findings",
        userId: userB,
        geminiUri: "files/bob-doc",
        geminiFileId: "files/bob-doc",
        supabaseUrl: "https://supabase.co/storage/v1/object/public/papers/user-bob-222/secret.pdf",
      },
    ];

    claims = [
      {
        id: "claim-bob-secret-1",
        text: "Proprietary discovery by Bob",
        verdict: "SUPPORTS",
        paperId: "paper-bob-secret",
        parentId: null,
      },
    ];
  }

  // Implementation logic mirroring route handlers
  async function getPaper(paperId: string, currentUserId: string) {
    const paper = papers.find((p) => p.id === paperId && p.userId === currentUserId);
    if (!paper) {
      return { status: 404, error: "Paper not found", code: "NOT_FOUND" };
    }
    return { status: 200, paper };
  }

  async function listPapers(currentUserId: string) {
    const userPapers = papers.filter((p) => p.userId === currentUserId);
    return { status: 200, papers: userPapers };
  }

  async function deletePaper(paperId: string, currentUserId: string) {
    const index = papers.findIndex((p) => p.id === paperId && p.userId === currentUserId);
    if (index === -1) {
      return { status: 404, error: "Paper not found", code: "NOT_FOUND" };
    }
    const [deleted] = papers.splice(index, 1);
    claims = claims.filter((c) => c.paperId !== deleted.id);
    return { status: 200, success: true };
  }

  async function queryPaper(paperId: string, claim: string, currentUserId: string) {
    const paper = papers.find((p) => p.id === paperId && p.userId === currentUserId);
    if (!paper) {
      return { status: 404, error: "Paper not found", code: "NOT_FOUND" };
    }
    // Gemini would be queried here
    return { status: 200, result: { found: true, exact_sentence: "mock" } };
  }

  async function createClaim(
    paperId: string,
    parentId: string | null,
    text: string,
    currentUserId: string
  ) {
    const paper = papers.find((p) => p.id === paperId && p.userId === currentUserId);
    if (!paper) {
      return { status: 404, error: "Paper not found", code: "NOT_FOUND" };
    }

    if (parentId) {
      const parentClaim = claims.find((c) => c.id === parentId);
      const parentPaper = parentClaim
        ? papers.find((p) => p.id === parentClaim.paperId && p.userId === currentUserId)
        : null;

      if (!parentPaper) {
        return {
          status: 404,
          error: "Parent claim not found or does not belong to user",
          code: "NOT_FOUND",
        };
      }
    }

    const newClaim: MockClaim = {
      id: `claim-${Date.now()}`,
      text,
      verdict: "SUPPORTS",
      paperId,
      parentId,
    };
    claims.push(newClaim);
    return { status: 201, claim: newClaim };
  }

  test("User A cannot view User B's paper by ID", async () => {
    resetDb();
    const res = await getPaper("paper-bob-secret", userA);
    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.code, "NOT_FOUND");
  });

  test("User A listing papers does not leak User B's papers", async () => {
    resetDb();
    const res = await listPapers(userA);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.papers.length, 1);
    assert.strictEqual(res.papers[0].id, "paper-alice-1");
    assert.ok(!res.papers.some((p) => p.id === "paper-bob-secret"));
  });

  test("User A cannot delete User B's paper", async () => {
    resetDb();
    const res = await deletePaper("paper-bob-secret", userA);
    assert.strictEqual(res.status, 404);

    // Verify Bob's paper was not deleted
    const bobPaper = papers.find((p) => p.id === "paper-bob-secret");
    assert.ok(bobPaper, "Bob's paper must remain intact");
  });

  test("User A cannot query Gemini with User B's paper ID", async () => {
    resetDb();
    const res = await queryPaper("paper-bob-secret", "Some extracted claim", userA);
    assert.strictEqual(res.status, 404);
  });

  test("User A cannot create a claim referencing User B's paper", async () => {
    resetDb();
    const res = await createClaim(
      "paper-bob-secret",
      null,
      "Unauthorized claim attempt",
      userA
    );
    assert.strictEqual(res.status, 404);
  });

  test("User A cannot attach a claim to User B's claim as parentId", async () => {
    resetDb();
    const res = await createClaim(
      "paper-alice-1",
      "claim-bob-secret-1",
      "Attempting cross-user lineage attachment",
      userA
    );
    assert.strictEqual(res.status, 404);
  });

  test("Guessed non-existent IDs return 404 without distinguishing from unauthorized", async () => {
    resetDb();
    const resGuessed = await getPaper("completely-made-up-id", userA);
    const resForbidden = await getPaper("paper-bob-secret", userA);

    assert.strictEqual(resGuessed.status, 404);
    assert.strictEqual(resForbidden.status, 404);
    assert.strictEqual(resGuessed.error, resForbidden.error);
  });
});
