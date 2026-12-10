/** @jest-environment node */
import { login } from "@/app/login/actions";
import { ensureProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/profile", () => ({ ensureProfile: jest.fn() }));

const signInWithPassword = jest.fn();

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const credentials = { email: "mette@example.com", password: "correct horse" };

beforeEach(() => {
  jest.clearAllMocks();
  signInWithPassword.mockResolvedValue({ error: null });
  (createClient as jest.Mock).mockResolvedValue({ auth: { signInWithPassword } });
});

describe("login", () => {
  it.each([
    { row: "profile ready, to the requested page", status: { kind: "ready" }, redirect: "/orders", expected: "/orders" },
    { row: "profile ready, home by default", status: { kind: "ready" }, redirect: "", expected: "/" },
    { row: "no username yet", status: { kind: "needs_username" }, redirect: "/orders", expected: "/welcome?redirect=%2Forders" },
    { row: "no username yet, home by default", status: { kind: "needs_username" }, redirect: "", expected: "/welcome?redirect=%2F" },
  ])("$row", async ({ status, redirect, expected }) => {
    (ensureProfile as jest.Mock).mockResolvedValue(status);

    const state = await login({}, form({ ...credentials, redirectUrl: redirect }));

    expect(state).toMatchObject({ success: true, values: { redirectUrl: expected } });
  });

  // Security: open redirect after a password login.
  it.each(["https://evil.com", "//evil.com", "/\\evil.com"])("does not send the user on to %s", async (target) => {
    (ensureProfile as jest.Mock).mockResolvedValue({ kind: "ready" });

    const state = await login({}, form({ ...credentials, redirectUrl: target }));

    expect(state).toMatchObject({ success: true, values: { redirectUrl: "/" } });
  });

  it("still logs in when the profile cannot be checked", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    (ensureProfile as jest.Mock).mockRejectedValue(new Error("Users down"));

    const state = await login({}, form({ ...credentials, redirectUrl: "/orders" }));

    expect(state).toMatchObject({ success: true, values: { redirectUrl: "/orders" } });
  });

  it("does not touch the profile when the password is wrong", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });

    const state = await login({}, form(credentials));

    expect(state.formError).toBe("Invalid login credentials");
    expect(ensureProfile).not.toHaveBeenCalled();
  });
});
