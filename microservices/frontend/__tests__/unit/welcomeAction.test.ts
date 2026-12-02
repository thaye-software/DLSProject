/** @jest-environment node */
import { chooseUsername } from "@/app/welcome/actions";
import { GatewayError } from "@/lib/gateway";
import { createProfile } from "@/lib/profile";
import { redirect } from "next/navigation";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/profile", () => ({ createProfile: jest.fn() }));
jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  redirect: jest.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  jest.clearAllMocks();
  (createProfile as jest.Mock).mockResolvedValue({ ok: true });
});

describe("chooseUsername", () => {
  it.each([
    { row: "a local path", redirectTo: "/orders", expected: "/orders" },
    { row: "no redirect", redirectTo: "", expected: "/" },
    { row: "another site", redirectTo: "https://evil.example", expected: "/" },
    { row: "a protocol-relative URL", redirectTo: "//evil.example", expected: "/" },
  ])("creates the profile and goes on to $row", async ({ redirectTo, expected }) => {
    await expect(chooseUsername({}, form({ username: "mette_h", redirect: redirectTo }))).rejects.toThrow("NEXT_REDIRECT");

    expect(createProfile).toHaveBeenCalledWith("mette_h");
    expect(redirect).toHaveBeenCalledWith(expected);
  });

  it.each([
    { row: "2 characters, one short", username: "ab" },
    { row: "33 characters, one too long", username: "a".repeat(33) },
    { row: "a space", username: "mette h" },
  ])("rejects a username of $row", async ({ username }) => {
    const state = await chooseUsername({}, form({ username }));

    expect(state.fieldErrors?.username).toEqual(expect.any(String));
    expect(createProfile).not.toHaveBeenCalled();
  });

  it("asks for another username when it is taken", async () => {
    (createProfile as jest.Mock).mockResolvedValue({ ok: false, reason: "username_taken" });

    const state = await chooseUsername({}, form({ username: "mette_h" }));

    expect(state).toEqual({ fieldErrors: { username: expect.stringMatching(/taken/i) }, values: { username: "mette_h" } });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("shows the problem when Users fails", async () => {
    (createProfile as jest.Mock).mockRejectedValue(
      new GatewayError(503, { type: "https://limitedwatches.dk/problems/users_unavailable", title: "Service Unavailable", status: 503 }),
    );

    const state = await chooseUsername({}, form({ username: "mette_h" }));

    expect(state.formError).toMatch(/Service Unavailable/);
  });
});
