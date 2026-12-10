import { describe, expect, it } from "vitest";
import { ROUTES, matchRoute } from "../../src/routes.js";

describe("matchRoute", () => {
  it.each(ROUTES.map((r) => [r.prefix, r.service] as const))("%s -> %s", (prefix, service) => {
    expect(matchRoute(prefix)?.service).toBe(service);
    expect(matchRoute(`${prefix}/abc/cancel`)?.service).toBe(service);
  });

  it.each([
    { path: "/v1/users", auth: "required" },
    { path: "/v1/users/me", auth: "required" },
    { path: "/v1/users/me/avatar", auth: "required" },
    { path: "/v1/users/username-available", auth: "none" },
    { path: "/webhooks/supabase/email-confirmed", auth: "none" },
  ])("$path -> users with auth $auth", ({ path, auth }) => {
    expect(matchRoute(path)).toMatchObject({ service: "users", auth });
  });

  it("ignores the query string", () => {
    expect(matchRoute("/v1/search?q=x")?.service).toBe("search");
  });

  it.each(["/orders", "/v1/ordersx", "/v2/orders", "/", "/unknown"])("%s -> null", (path) => {
    expect(matchRoute(path)).toBeNull();
  });

  it.each([
    "/internal/reservations",
    "/Internal/reservations",
    "//internal/x",
    "/v1/orders/..%2Finternal/reservations",
    "/v1/orders/%E0%A4%A",
  ])("%s -> null", (path) => {
    expect(matchRoute(path)).toBeNull();
  });
});
