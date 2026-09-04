export interface ChainClaimNode {
  id: string;
  text: string;
  verdict: string;
  parentId: string | null;
  paperId: string;
  paper: {
    id: string;
    title: string;
    userId: string | null;
  };
}

export interface ClaimQueryable {
  claim: {
    findFirst(args: {
      where: {
        id?: string;
        parentId?: string;
        paper?: { userId: string };
      };
      include?: { paper: true };
    }): Promise<ChainClaimNode | null>;

    findMany(args: {
      where: {
        parentId?: string;
        paper?: { userId: string };
      };
      include?: { paper: true };
      orderBy?: { createdAt: "asc" | "desc" };
    }): Promise<ChainClaimNode[]>;
  };
}

export const MAX_TRAVERSAL_DEPTH = 100;

/**
 * Traverses a citation claim chain up to root and down to descendants,
 * strictly enforcing user ownership boundaries and preventing infinite loops.
 */
export async function traverseClaimChain(
  db: ClaimQueryable,
  claimId: string,
  userId: string
): Promise<ChainClaimNode[] | null> {
  // 1. Fetch the starting claim ensuring it belongs to the user
  const startClaim = await db.claim.findFirst({
    where: {
      id: claimId,
      paper: { userId },
    },
    include: { paper: true },
  });

  if (!startClaim) {
    return null;
  }

  // 2. Walk UP to root
  const ancestors: ChainClaimNode[] = [];
  const visitedUp = new Set<string>([startClaim.id]);
  let current: ChainClaimNode | null = startClaim;
  let depth = 0;

  while (current && current.parentId && depth < MAX_TRAVERSAL_DEPTH) {
    depth++;
    if (visitedUp.has(current.parentId)) {
      // Detected a cycle in parent pointer; break immediately
      break;
    }

    const parent = await db.claim.findFirst({
      where: {
        id: current.parentId,
        paper: { userId },
      },
      include: { paper: true },
    });

    if (!parent) {
      // Parent missing, deleted, or owned by another user: terminate upward walk
      break;
    }

    visitedUp.add(parent.id);
    ancestors.unshift(parent);
    current = parent;
  }

  const chain: ChainClaimNode[] = [...ancestors, startClaim];

  // 3. Walk DOWN to descendants
  const visitedDown = new Set<string>(chain.map((c) => c.id));
  const queue: ChainClaimNode[] = [startClaim];
  let downDepth = 0;

  while (queue.length > 0 && downDepth < MAX_TRAVERSAL_DEPTH) {
    downDepth++;
    const parentNode = queue.shift()!;

    const children = await db.claim.findMany({
      where: {
        parentId: parentNode.id,
        paper: { userId },
      },
      include: { paper: true },
      orderBy: { createdAt: "asc" },
    });

    for (const child of children) {
      if (!visitedDown.has(child.id)) {
        visitedDown.add(child.id);
        chain.push(child);
        queue.push(child);
      }
    }
  }

  return chain;
}
