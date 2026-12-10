import { SignJWT } from "jose";
import { z } from "zod";
import { logger } from "./logger.js";

export type Role = "customer" | "admin";

export type DirectoryUser = { role: Role; deleted: boolean };

export type UserLookup =
  | { kind: "found"; user: DirectoryUser }
  // Signed up with Supabase, but POST /v1/users has not created the profile yet.
  | { kind: "no_profile" }
  | { kind: "unavailable" };

// Users' GET /v1/internal/users/{user_id}.
export type UserDirectory = {
  lookup(userId: string): Promise<UserLookup>;
};

export type HttpUsersClientOptions = {
  baseUrl: string;
  jwtSecret: string;
};

const SERVICE_NAME = "gateway";
const USERS_AUDIENCE = "users";
const SERVICE_JWT_LIFETIME = "60s";
// Every gateway request can wait on this, so it is short; a cached user is served when Users is slow.
const REQUEST_TIMEOUT_MS = 2000;

// InternalUser in docs/contracts/openapi.yaml.
const internalUserSchema = z.object({
  user_id: z.uuid(),
  role: z.enum(["customer", "admin"]),
  deleted: z.boolean(),
});

export class HttpUsersClient implements UserDirectory {
  private readonly baseUrl: URL;
  private readonly jwtKey: Uint8Array;

  constructor({ baseUrl, jwtSecret }: HttpUsersClientOptions) {
    this.baseUrl = new URL(baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
    this.jwtKey = new TextEncoder().encode(jwtSecret);
  }

  async lookup(userId: string): Promise<UserLookup> {
    let response: Response;
    try {
      response = await fetch(new URL(`v1/internal/users/${encodeURIComponent(userId)}`, this.baseUrl), {
        headers: { authorization: `Bearer ${await this.serviceJwt()}`, accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      logger.error({ err: error, userId }, "Users did not answer the role lookup");
      return { kind: "unavailable" };
    }

    if (response.status === 404) return { kind: "no_profile" };
    if (response.status !== 200) {
      logger.error({ userId, statusCode: response.status }, "Users answered the role lookup with an error");
      return { kind: "unavailable" };
    }
    const body = internalUserSchema.safeParse(await response.json().catch(() => null));
    if (!body.success || body.data.user_id !== userId) {
      logger.error({ userId }, "Users answered the role lookup with a body outside the contract");
      return { kind: "unavailable" };
    }
    return { kind: "found", user: { role: body.data.role, deleted: body.data.deleted } };
  }

  // docs/contracts/README.md §5: the caller signs its own short-lived HS256 token.
  private serviceJwt(): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(SERVICE_NAME)
      .setAudience(USERS_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(SERVICE_JWT_LIFETIME)
      .sign(this.jwtKey);
  }
}

export type CacheOptions = {
  // How long a found user is served without asking Users again: the delay before a role change or deletion applies.
  ttlMs: number;
  // While Users is down, a cached user this old is still served rather than failing the request.
  maxStaleMs?: number;
  maxEntries?: number;
  now?: () => number;
};

const DEFAULT_MAX_STALE_MS = 5 * 60_000;
const DEFAULT_MAX_ENTRIES = 10_000;

type Entry = { user: DirectoryUser; fetchedAt: number };

// Every authenticated request is a lookup, so Users is asked at most once per user per TTL. "No profile" is never
// cached: the request right after POST /v1/users must already see the new profile.
export class CachedUserDirectory implements UserDirectory {
  private readonly entries = new Map<string, Entry>();
  // Concurrent misses for one user share one call to Users.
  private readonly inFlight = new Map<string, Promise<UserLookup>>();
  private readonly ttlMs: number;
  private readonly maxStaleMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(
    private readonly inner: UserDirectory,
    { ttlMs, maxStaleMs = DEFAULT_MAX_STALE_MS, maxEntries = DEFAULT_MAX_ENTRIES, now = Date.now }: CacheOptions,
  ) {
    this.ttlMs = ttlMs;
    this.maxStaleMs = maxStaleMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  async lookup(userId: string): Promise<UserLookup> {
    const cached = this.entries.get(userId);
    if (cached && this.now() - cached.fetchedAt < this.ttlMs) return { kind: "found", user: cached.user };

    const pending = this.inFlight.get(userId);
    if (pending) return pending;
    const fresh = this.refresh(userId, cached).finally(() => this.inFlight.delete(userId));
    this.inFlight.set(userId, fresh);
    return fresh;
  }

  private async refresh(userId: string, cached: Entry | undefined): Promise<UserLookup> {
    const fresh = await this.inner.lookup(userId);
    switch (fresh.kind) {
      case "found":
        this.remember(userId, fresh.user);
        return fresh;
      case "no_profile":
        this.entries.delete(userId);
        return fresh;
      case "unavailable":
        if (cached && this.now() - cached.fetchedAt < this.maxStaleMs) return { kind: "found", user: cached.user };
        return fresh;
    }
  }

  private remember(userId: string, user: DirectoryUser): void {
    // Re-inserting moves the user to the end, so the first key is always the least recently fetched.
    this.entries.delete(userId);
    this.entries.set(userId, { user, fetchedAt: this.now() });
    if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
  }
}
