import { test, describe } from "node:test";
import assert from "node:assert/strict";

describe("Authentication & Route Protection Logic", () => {
  const publicRoutes = [
    "/auth",
    "/auth/callback",
    "/rosetta",
    "/api/rosetta",
  ];

  function checkRouteAccess(pathname: string, hasUser: boolean) {
    const isPublic = publicRoutes.some((route) => pathname.startsWith(route));

    if (!hasUser && !isPublic) {
      if (pathname.startsWith("/api/")) {
        return { status: 401, error: "Unauthorized", code: "UNAUTHORIZED" };
      }
      return { status: 307, redirect: `/auth?redirectTo=${encodeURIComponent(pathname)}` };
    }

    return { status: 200, allowed: true };
  }

  test("Public routes allow anonymous requests", () => {
    assert.strictEqual(checkRouteAccess("/auth", false).status, 200);
    assert.strictEqual(checkRouteAccess("/auth/callback?code=xyz", false).status, 200);
    assert.strictEqual(checkRouteAccess("/rosetta", false).status, 200);
    assert.strictEqual(checkRouteAccess("/api/rosetta/parse", false).status, 200);
  });

  test("Protected API routes reject anonymous requests with 401", () => {
    const protectedApiRoutes = [
      "/api/papers",
      "/api/papers/cuid123",
      "/api/papers/cuid123/pdf",
      "/api/papers/cuid123/refresh",
      "/api/papers/query",
      "/api/papers/upload/start",
      "/api/papers/upload/finish",
      "/api/sentinel/claims",
      "/api/sentinel/chain",
      "/api/sentinel/stats",
      "/api/intelligence/events",
      "/api/intelligence/generate-plan",
      "/api/intelligence/progress",
      "/api/intelligence/quota",
    ];

    for (const route of protectedApiRoutes) {
      const res = checkRouteAccess(route, false);
      assert.strictEqual(
        res.status,
        401,
        `Expected ${route} to be rejected with 401 for unauthenticated user`
      );
    }
  });

  test("Protected UI pages redirect anonymous requests to /auth with redirectTo param", () => {
    const res = checkRouteAccess("/lineage", false);
    assert.strictEqual(res.status, 307);
    assert.strictEqual(res.redirect, "/auth?redirectTo=%2Flineage");

    const res2 = checkRouteAccess("/intelligence", false);
    assert.strictEqual(res2.status, 307);
    assert.strictEqual(res2.redirect, "/auth?redirectTo=%2Fintelligence");
  });

  test("Authenticated requests are permitted on all routes", () => {
    assert.strictEqual(checkRouteAccess("/api/papers", true).status, 200);
    assert.strictEqual(checkRouteAccess("/api/papers/query", true).status, 200);
    assert.strictEqual(checkRouteAccess("/lineage", true).status, 200);
  });
});
