/** @jest-environment node */
import { createProfile, ensureProfile, getMyProfile, type ProfileStatus } from "@/lib/profile";
import { GatewayError, gatewayFetch } from "@/lib/gateway";
import { createClient } from "@/lib/supabase/server";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/gateway", () => {
  const actual = jest.requireActual("@/lib/gateway");
  return { ...actual, gatewayFetch: jest.fn() };
});

const problem = (code: string, status: number) =>
  new GatewayError(status, { type: `https://limitedwatches.dk/problems/${code}`, title: code, status });
const profile = { user_id: "u1", username: "mette", role: "customer", email: "m@x.dk" };

function signedIn(metadata: Record<string, unknown> | null) {
  (createClient as jest.Mock).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: metadata === null ? null : { id: "u1", user_metadata: metadata } } }) },
  });
}

function gateway(answers: { me: unknown; create?: unknown }) {
  (gatewayFetch as jest.Mock).mockImplementation(async (path: string, init?: { method?: string }) => {
    const answer = path === "/v1/users/me" ? answers.me : init?.method === "POST" && path === "/v1/users" ? answers.create : undefined;
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

beforeEach(() => jest.clearAllMocks());

describe("ensureProfile", () => {
  it.each<{ row: string; metadata: Record<string, unknown> | null; me: unknown; create?: unknown; expected: ProfileStatus; posts: boolean }>([
    { row: "signed out", metadata: null, me: profile, expected: { kind: "signed_out" }, posts: false },
    {
      row: "profile exists",
      metadata: { username: "mette" },
      me: profile,
      expected: { kind: "ready", profile: { username: "mette", role: "customer" } },
      posts: false,
    },
    {
      row: "no profile, username from signup creates it",
      metadata: { username: "mette" },
      me: problem("profile_required", 403),
      create: { ...profile, role: "customer" },
      expected: { kind: "ready", profile: { username: "mette", role: "customer" } },
      posts: true,
    },
    {
      row: "no profile, username from signup was taken meanwhile",
      metadata: { username: "mette" },
      me: problem("profile_required", 403),
      create: problem("username_taken", 409),
      expected: { kind: "needs_username" },
      posts: true,
    },
    {
      row: "no profile, account from before signup existed",
      metadata: {},
      me: problem("profile_required", 403),
      expected: { kind: "needs_username" },
      posts: false,
    },
    {
      row: "no profile, username metadata is not text",
      metadata: { username: 42 },
      me: problem("profile_required", 403),
      expected: { kind: "needs_username" },
      posts: false,
    },
  ])("$row", async ({ metadata, me, create, expected, posts }) => {
    signedIn(metadata);
    gateway({ me, create });

    expect(await ensureProfile()).toEqual(expected);
    const posted = (gatewayFetch as jest.Mock).mock.calls.some(([path, init]) => path === "/v1/users" && init?.method === "POST");
    expect(posted).toBe(posts);
  });

  it("posts the signup username", async () => {
    signedIn({ username: "mette" });
    gateway({ me: problem("profile_required", 403), create: profile });

    await ensureProfile();

    expect(gatewayFetch).toHaveBeenCalledWith("/v1/users", { method: "POST", body: { username: "mette" } });
  });

  it.each([
    { row: "Users unavailable while reading the profile", me: problem("users_unavailable", 503), create: undefined },
    { row: "a 403 that is not profile_required", me: problem("forbidden", 403), create: undefined },
    { row: "creating the profile fails with a server error", me: problem("profile_required", 403), create: problem("internal_error", 500) },
  ])("rethrows when $row", async ({ me, create }) => {
    signedIn({ username: "mette" });
    gateway({ me, create });

    await expect(ensureProfile()).rejects.toBeInstanceOf(GatewayError);
  });
});

describe("getMyProfile", () => {
  it("returns username and role from Users", async () => {
    gateway({ me: { ...profile, role: "admin" } });

    expect(await getMyProfile()).toEqual({ username: "mette", role: "admin" });
  });

  it("returns null when there is no profile to read", async () => {
    gateway({ me: problem("profile_required", 403) });

    expect(await getMyProfile()).toBeNull();
  });
});

describe("createProfile", () => {
  it("creates the profile with the chosen username", async () => {
    gateway({ me: undefined, create: profile });

    expect(await createProfile("mette")).toEqual({ ok: true });
    expect(gatewayFetch).toHaveBeenCalledWith("/v1/users", { method: "POST", body: { username: "mette" } });
  });

  it("reports a taken username", async () => {
    gateway({ me: undefined, create: problem("username_taken", 409) });

    expect(await createProfile("mette")).toEqual({ ok: false, reason: "username_taken" });
  });

  it("rethrows any other failure", async () => {
    gateway({ me: undefined, create: problem("users_unavailable", 503) });

    await expect(createProfile("mette")).rejects.toBeInstanceOf(GatewayError);
  });
});
