import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CachedUserDirectory, HttpUsersClient, type UserDirectory, type UserLookup } from "../../src/users.js";
import { INTERNAL_JWT_SECRET, startStubUsers, type StubUsers } from "../support/stub-users.js";

const USER_ID = "2b6f0c1e-4d53-4a8e-9a39-1f0f6b3c7a11";

let users: StubUsers;

beforeAll(async () => {
  users = await startStubUsers();
});

afterAll(async () => {
  await users?.close();
});

const client = (jwtSecret = INTERNAL_JWT_SECRET) => new HttpUsersClient({ baseUrl: users.url, jwtSecret });

describe("HttpUsersClient", () => {
  it("looks the user up with a service token Users accepts (iss gateway, aud users, 60 s)", async () => {
    users.answer(USER_ID, { status: 200, body: { user_id: USER_ID, role: "admin", deleted: false } });
    const rejectedBefore = users.rejectedTokens();

    expect(await client().lookup(USER_ID)).toEqual({ kind: "found", user: { role: "admin", deleted: false } });
    expect(users.rejectedTokens()).toBe(rejectedBefore);
  });

  it("accepts a base URL with a trailing slash", async () => {
    users.answer(USER_ID, { status: 200, body: { user_id: USER_ID, role: "customer", deleted: false } });
    const slashed = new HttpUsersClient({ baseUrl: `${users.url}/`, jwtSecret: INTERNAL_JWT_SECRET });

    expect(await slashed.lookup(USER_ID)).toEqual({ kind: "found", user: { role: "customer", deleted: false } });
  });

  it("maps 404 to no profile", async () => {
    expect(await client().lookup("7c9e6679-7425-40de-944b-e07fc1f90ae7")).toEqual({ kind: "no_profile" });
  });

  it.each([
    { name: "a 500", answer: { status: 500 } },
    { name: "a body outside the contract", answer: { status: 200, body: { user_id: USER_ID, role: "seller", deleted: false } } },
    { name: "another user's record", answer: { status: 200, body: { user_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", role: "admin", deleted: false } } },
  ])("answers unavailable for $name", async ({ answer }) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    users.answer(USER_ID, answer);

    expect(await client().lookup(USER_ID)).toEqual({ kind: "unavailable" });
  });

  it("answers unavailable when its token is rejected (secrets differ)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await client("a-different-secret-of-32-characters!!").lookup(USER_ID)).toEqual({ kind: "unavailable" });
  });

  it("answers unavailable when Users is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = new HttpUsersClient({ baseUrl: "http://127.0.0.1:9", jwtSecret: INTERNAL_JWT_SECRET });

    expect(await down.lookup(USER_ID)).toEqual({ kind: "unavailable" });
  });
});

const customer: UserLookup = { kind: "found", user: { role: "customer", deleted: false } };
const admin: UserLookup = { kind: "found", user: { role: "admin", deleted: false } };

function setup(answers: UserLookup[], options: { ttlMs?: number; maxStaleMs?: number; maxEntries?: number } = {}) {
  let clock = 0;
  const inner: UserDirectory = { lookup: vi.fn(async () => answers.shift() ?? customer) };
  const cache = new CachedUserDirectory(inner, { ttlMs: 30_000, ...options, now: () => clock });
  return { cache, inner, advance: (ms: number) => (clock += ms) };
}

describe("CachedUserDirectory", () => {
  it("asks Users once per user within the TTL", async () => {
    const { cache, inner, advance } = setup([customer]);

    await cache.lookup("a");
    advance(29_999);
    expect(await cache.lookup("a")).toEqual(customer);

    expect(inner.lookup).toHaveBeenCalledTimes(1);
  });

  it("asks again after the TTL, so a role change applies", async () => {
    const { cache, advance } = setup([customer, admin]);

    await cache.lookup("a");
    advance(30_000);

    expect(await cache.lookup("a")).toEqual(admin);
  });

  it("never caches a missing profile, so the request after POST /users sees the new one", async () => {
    const { cache, inner } = setup([{ kind: "no_profile" }, customer]);

    expect(await cache.lookup("a")).toEqual({ kind: "no_profile" });
    expect(await cache.lookup("a")).toEqual(customer);
    expect(inner.lookup).toHaveBeenCalledTimes(2);
  });

  it("serves the last known user while Users is down, up to maxStaleMs", async () => {
    const { cache, advance } = setup([customer, { kind: "unavailable" }, { kind: "unavailable" }], { maxStaleMs: 60_000 });

    await cache.lookup("a");
    advance(45_000);
    expect(await cache.lookup("a")).toEqual(customer);
    advance(20_000);
    expect(await cache.lookup("a")).toEqual({ kind: "unavailable" });
  });

  it("answers unavailable for an unknown user while Users is down", async () => {
    const { cache } = setup([{ kind: "unavailable" }]);

    expect(await cache.lookup("a")).toEqual({ kind: "unavailable" });
  });

  it("shares one call to Users between concurrent misses for the same user", async () => {
    const { cache, inner } = setup([customer]);

    await Promise.all([cache.lookup("a"), cache.lookup("a"), cache.lookup("a")]);

    expect(inner.lookup).toHaveBeenCalledTimes(1);
  });

  it("drops the least recently fetched user above maxEntries", async () => {
    const { cache, inner } = setup([], { maxEntries: 2 });

    await cache.lookup("a");
    await cache.lookup("b");
    await cache.lookup("c");
    await cache.lookup("b");
    await cache.lookup("a");

    expect(vi.mocked(inner.lookup).mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "a"]);
  });
});
