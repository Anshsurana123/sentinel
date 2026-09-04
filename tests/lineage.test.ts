import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  traverseClaimChain,
  ChainClaimNode,
  ClaimQueryable,
} from "../src/lib/sentinel/chain.js";

function createMockDb(nodes: ChainClaimNode[]): ClaimQueryable {
  return {
    claim: {
      async findFirst({ where }) {
        return (
          nodes.find((n) => {
            if (where.id && n.id !== where.id) return false;
            if (where.parentId && n.parentId !== where.parentId) return false;
            if (where.paper?.userId && n.paper.userId !== where.paper.userId)
              return false;
            return true;
          }) ?? null
        );
      },
      async findMany({ where }) {
        return nodes.filter((n) => {
          if (where.parentId && n.parentId !== where.parentId) return false;
          if (where.paper?.userId && n.paper.userId !== where.paper.userId)
            return false;
          return true;
        });
      },
    },
  };
}

describe("Claim Lineage Engine & Traversal", () => {
  const userA = "user-A";
  const userB = "user-B";

  test("Root claim with no ancestors or descendants returns single node", async () => {
    const root: ChainClaimNode = {
      id: "claim-root",
      text: "Root claim",
      verdict: "SUPPORTS",
      parentId: null,
      paperId: "paper-1",
      paper: { id: "paper-1", title: "Paper 1", userId: userA },
    };

    const db = createMockDb([root]);
    const result = await traverseClaimChain(db, "claim-root", userA);

    assert.ok(result);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].id, "claim-root");
  });

  test("One-level child traverses up to parent and returns root -> child", async () => {
    const root: ChainClaimNode = {
      id: "claim-root",
      text: "Root claim",
      verdict: "SUPPORTS",
      parentId: null,
      paperId: "paper-1",
      paper: { id: "paper-1", title: "Paper 1", userId: userA },
    };
    const child: ChainClaimNode = {
      id: "claim-child",
      text: "Child claim",
      verdict: "SUPPORTS",
      parentId: "claim-root",
      paperId: "paper-1",
      paper: { id: "paper-1", title: "Paper 1", userId: userA },
    };

    const db = createMockDb([root, child]);

    // Query from child
    const fromChild = await traverseClaimChain(db, "claim-child", userA);
    assert.ok(fromChild);
    assert.strictEqual(fromChild.length, 2);
    assert.strictEqual(fromChild[0].id, "claim-root");
    assert.strictEqual(fromChild[1].id, "claim-child");

    // Query from root
    const fromRoot = await traverseClaimChain(db, "claim-root", userA);
    assert.ok(fromRoot);
    assert.strictEqual(fromRoot.length, 2);
    assert.strictEqual(fromRoot[0].id, "claim-root");
    assert.strictEqual(fromRoot[1].id, "claim-child");
  });

  test("Multiple descendants traverses multi-level tree in topological order", async () => {
    const root: ChainClaimNode = {
      id: "node-1",
      text: "Level 1",
      verdict: "SUPPORTS",
      parentId: null,
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };
    const child1: ChainClaimNode = {
      id: "node-2",
      text: "Level 2",
      parentId: "node-1",
      verdict: "SUPPORTS",
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };
    const grandchild1: ChainClaimNode = {
      id: "node-3",
      text: "Level 3A",
      parentId: "node-2",
      verdict: "SUPPORTS",
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };
    const grandchild2: ChainClaimNode = {
      id: "node-4",
      text: "Level 3B",
      parentId: "node-2",
      verdict: "REFUTES",
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };

    const db = createMockDb([root, child1, grandchild1, grandchild2]);

    const result = await traverseClaimChain(db, "node-2", userA);
    assert.ok(result);
    assert.strictEqual(result.length, 4);
    assert.strictEqual(result[0].id, "node-1"); // ancestor
    assert.strictEqual(result[1].id, "node-2"); // start
    const remainingIds = [result[2].id, result[3].id];
    assert.ok(remainingIds.includes("node-3"));
    assert.ok(remainingIds.includes("node-4"));
  });

  test("Cycles in graph are detected and do not cause infinite loops", async () => {
    // node A -> node B -> node A (cyclic parent references)
    const nodeA: ChainClaimNode = {
      id: "node-A",
      text: "Node A",
      verdict: "SUPPORTS",
      parentId: "node-B",
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };
    const nodeB: ChainClaimNode = {
      id: "node-B",
      text: "Node B",
      verdict: "SUPPORTS",
      parentId: "node-A",
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };

    const db = createMockDb([nodeA, nodeB]);
    const result = await traverseClaimChain(db, "node-A", userA);

    assert.ok(result);
    assert.strictEqual(result.length, 2);
    // Cycle broke safely without crashing or timing out
  });

  test("Missing or deleted parent stops traversal gracefully without throwing", async () => {
    const child: ChainClaimNode = {
      id: "orphan-child",
      text: "Child with nonexistent parent",
      verdict: "SUPPORTS",
      parentId: "deleted-parent-id",
      paperId: "p1",
      paper: { id: "p1", title: "P1", userId: userA },
    };

    const db = createMockDb([child]);
    const result = await traverseClaimChain(db, "orphan-child", userA);

    assert.ok(result);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].id, "orphan-child");
  });

  test("Cross-user resource isolation: cannot start traversal with another user's claim", async () => {
    const userBClaim: ChainClaimNode = {
      id: "user-B-claim",
      text: "Private claim of User B",
      verdict: "SUPPORTS",
      parentId: null,
      paperId: "paper-B",
      paper: { id: "paper-B", title: "User B Paper", userId: userB },
    };

    const db = createMockDb([userBClaim]);
    // User A attempts to traverse User B's claim
    const result = await traverseClaimChain(db, "user-B-claim", userA);

    assert.strictEqual(result, null);
  });

  test("Cross-user resource isolation: parent belonging to another user is NOT traversed", async () => {
    const userBParent: ChainClaimNode = {
      id: "foreign-parent",
      text: "User B's secret parent",
      verdict: "SUPPORTS",
      parentId: null,
      paperId: "pB",
      paper: { id: "pB", title: "Secret Paper", userId: userB },
    };
    const userAChild: ChainClaimNode = {
      id: "user-A-claim",
      text: "User A claim incorrectly pointing to User B parent",
      verdict: "SUPPORTS",
      parentId: "foreign-parent",
      paperId: "pA",
      paper: { id: "pA", title: "User A Paper", userId: userA },
    };

    const db = createMockDb([userBParent, userAChild]);

    const result = await traverseClaimChain(db, "user-A-claim", userA);
    assert.ok(result);
    // Traversal must NOT escape to user B's parent!
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].id, "user-A-claim");
    assert.ok(!result.some((c) => c.id === "foreign-parent"));
  });

  test("Cross-user resource isolation: child belonging to another user is NOT traversed", async () => {
    const userAParent: ChainClaimNode = {
      id: "user-A-parent",
      text: "User A claim",
      verdict: "SUPPORTS",
      parentId: null,
      paperId: "pA",
      paper: { id: "pA", title: "User A Paper", userId: userA },
    };
    const userBChild: ChainClaimNode = {
      id: "foreign-child",
      text: "User B's child claim pointing to User A parent",
      verdict: "SUPPORTS",
      parentId: "user-A-parent",
      paperId: "pB",
      paper: { id: "pB", title: "Secret Paper", userId: userB },
    };

    const db = createMockDb([userAParent, userBChild]);

    const result = await traverseClaimChain(db, "user-A-parent", userA);
    assert.ok(result);
    // Traversal down must NOT include user B's child!
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].id, "user-A-parent");
    assert.ok(!result.some((c) => c.id === "foreign-child"));
  });
});
