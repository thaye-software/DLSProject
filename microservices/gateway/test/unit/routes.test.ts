import { describe, expect, it } from "vitest";
import { ROUTES, matchRoute } from "../../src/routes.js";

describe("matchRoute", () => {
  it.each(ROUTES.map((r) => [r.prefix, r.service] as const))("%s -> %s", (prefix, service) => {
    expect(matchRoute(prefix)?.service).toBe(service);
    expect(matchRoute(`${prefix}/abc/cancel`)?.service).toBe(service);
  });

  it.each([
    { path: "/users", auth: "required" },
    { path: "/users/me", auth: "required" },
    { path: "/users/me/avatar", auth: "required" },
    { path: "/users/username-available", auth: "none" },
    { path: "/webhooks/supabase/email-confirmed", auth: "none" },
  ])("$path -> users with auth $auth", ({ path, auth }) => {
    expect(matchRoute(path)).toMatchObject({ service: "users", auth });
  });

  it("ignores the query string", () => {
    expect(matchRoute("/search?q=x")?.service).toBe("search");
  });

  it.each(["/ordersx", "/", "/unknown"])("%s -> null", (path) => {
    expect(matchRoute(path)).toBeNull();
  });

  it.each([
    "/internal/reservations",
    "/Internal/reservations",
    "//internal/x",
    "/orders/..%2Finternal/reservations",
    "/orders/%E0%A4%A",
  ])("%s -> null", (path) => {
    expect(matchRoute(path)).toBeNull();
  });
});
