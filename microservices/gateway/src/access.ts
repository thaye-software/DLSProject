import type { Role, UserDirectory } from "./users.js";

export type AccessRequest = { userId: string; method: string; path: string; auth: "required" | "optional" };

export type Access =
  | { kind: "allowed"; role: Role }
  | { kind: "anonymous" }
  | { kind: "account_deleted" }
  | { kind: "profile_required" }
  | { kind: "users_unavailable" };

export async function decideAccess(request: AccessRequest, users: UserDirectory): Promise<Access> {
  const lookup = await users.lookup(request.userId);
  switch (lookup.kind) {
    case "found":
      return lookup.user.deleted ? { kind: "account_deleted" } : { kind: "allowed", role: lookup.user.role };
    case "no_profile":
      if (isCreateProfile(request)) return { kind: "allowed", role: "customer" };
      return request.auth === "optional" ? { kind: "anonymous" } : { kind: "profile_required" };
    case "unavailable":
      return { kind: "users_unavailable" };
  }
}

function isCreateProfile({ method, path }: AccessRequest): boolean {
  return method.toUpperCase() === "POST" && ["/v1/users", "/v1/users/"].includes(path.toLowerCase());
}
