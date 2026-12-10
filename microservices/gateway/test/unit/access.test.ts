import { describe, expect, it, vi } from "vitest";
import { decideAccess, type Access, type AccessRequest } from "../../src/access.js";
import type { UserDirectory, UserLookup } from "../../src/users.js";

const USER_ID = "2b6f0c1e-4d53-4a8e-9a39-1f0f6b3c7a11";
const customer: UserLookup = { kind: "found", user: { role: "customer", deleted: false } };
const admin: UserLookup = { kind: "found", user: { role: "admin", deleted: false } };
const deleted: UserLookup = { kind: "found", user: { role: "customer", deleted: true } };
const noProfile: UserLookup = { kind: "no_profile" };
const unavailable: UserLookup = { kind: "unavailable" };

function directory(lookup: UserLookup): UserDirectory {
  return { lookup: vi.fn(async () => lookup) };
}

describe("decideAccess", () => {
  it.each<{ row: string; lookup: UserLookup; request: Partial<AccessRequest>; expected: Access }>([
    { row: "existing customer", lookup: customer, request: {}, expected: { kind: "allowed", role: "customer" } },
    { row: "existing admin", lookup: admin, request: {}, expected: { kind: "allowed", role: "admin" } },
    { row: "deleted account on a required route", lookup: deleted, request: {}, expected: { kind: "account_deleted" } },
    {
      row: "deleted account on an optional route",
      lookup: deleted,
      request: { auth: "optional", path: "/v1/products" },
      expected: { kind: "account_deleted" },
    },
    {
      row: "no profile, POST /v1/users creates it",
      lookup: noProfile,
      request: { method: "POST", path: "/v1/users" },
      expected: { kind: "allowed", role: "customer" },
    },
    {
      row: "no profile, POST /v1/users/ with a trailing slash",
      lookup: noProfile,
      request: { method: "POST", path: "/v1/users/" },
      expected: { kind: "allowed", role: "customer" },
    },
    {
      row: "no profile, lowercase method post /V1/USERS",
      lookup: noProfile,
      request: { method: "post", path: "/V1/USERS" },
      expected: { kind: "allowed", role: "customer" },
    },
    {
      row: "no profile, GET /v1/users is not creating it",
      lookup: noProfile,
      request: { method: "GET", path: "/v1/users" },
      expected: { kind: "profile_required" },
    },
    {
      row: "no profile, POST to another users path",
      lookup: noProfile,
      request: { method: "POST", path: "/v1/users/me/address" },
      expected: { kind: "profile_required" },
    },
    {
      row: "no profile on a required route",
      lookup: noProfile,
      request: { method: "GET", path: "/v1/orders" },
      expected: { kind: "profile_required" },
    },
    {
      row: "no profile on an optional route browses anonymously",
      lookup: noProfile,
      request: { auth: "optional", method: "GET", path: "/v1/products" },
      expected: { kind: "anonymous" },
    },
    { row: "Users unavailable on a required route", lookup: unavailable, request: {}, expected: { kind: "users_unavailable" } },
    {
      row: "Users unavailable on an optional route",
      lookup: unavailable,
      request: { auth: "optional", path: "/v1/products" },
      expected: { kind: "users_unavailable" },
    },
  ])("$row", async ({ lookup, request, expected }) => {
    const users = directory(lookup);

    const access = await decideAccess({ userId: USER_ID, method: "GET", path: "/v1/orders", auth: "required", ...request }, users);

    expect(access).toEqual(expected);
    expect(users.lookup).toHaveBeenCalledWith(USER_ID);
  });
});
