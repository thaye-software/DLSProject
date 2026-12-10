/** @jest-environment node */
import type { NextRequest } from "next/server";
import { GET } from "@/app/auth/confirm/route";
import { ensureProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/profile", () => ({ ensureProfile: jest.fn() }));
jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  redirect: jest.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  }),
}));

const exchangeCodeForSession = jest.fn();
const verifyOtp = jest.fn();

// Calls the route and returns where it redirected to.
async function visit(query: string): Promise<string> {
  const request = new Request(`http://localhost:3100/auth/confirm?${query}`) as unknown as NextRequest;
  await expect(GET(request)).rejects.toThrow("NEXT_REDIRECT");
  expect(redirect).toHaveBeenCalledTimes(1);
  return (redirect as unknown as jest.Mock).mock.calls[0][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  exchangeCodeForSession.mockResolvedValue({ error: null });
  verifyOtp.mockResolvedValue({ error: null });
  (createClient as jest.Mock).mockResolvedValue({ auth: { exchangeCodeForSession, verifyOtp } });
  (ensureProfile as jest.Mock).mockResolvedValue({ kind: "ready" });
});

describe("GET /auth/confirm", () => {
  it("signs in with the code and goes to the requested page", async () => {
    expect(await visit("code=abc&next=%2Forders")).toBe("/orders");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
  });

  it("sends a new user to /welcome to pick a username first", async () => {
    (ensureProfile as jest.Mock).mockResolvedValue({ kind: "needs_username" });

    expect(await visit("code=abc&next=%2Forders")).toBe("/welcome?redirect=%2Forders");
  });

  it("goes home when no page was requested", async () => {
    expect(await visit("code=abc")).toBe("/");
  });

  it("still signs in when the profile cannot be checked", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    (ensureProfile as jest.Mock).mockRejectedValue(new Error("Users down"));

    expect(await visit("code=abc&next=%2Forders")).toBe("/orders");
  });

  it("signs in with an email link (token_hash)", async () => {
    expect(await visit("token_hash=h&type=recovery&next=%2Fsettings")).toBe("/settings");
    expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "h" });
  });

  // Security: a code that cannot be exchanged gives no session and no profile call.
  it("goes back to login when the code cannot be exchanged", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { message: "invalid flow state" } });

    expect(await visit("code=stolen&next=%2Forders")).toBe("/login?error=auth_failed&redirect=%2Forders");
    expect(ensureProfile).not.toHaveBeenCalled();
  });

  it("goes back to login when the email link is invalid", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "expired" } });

    expect(await visit("token_hash=h&type=recovery")).toBe("/login?error=auth_failed&redirect=%2F");
  });

  it("tells the user they cancelled at Google, without exchanging anything", async () => {
    const description = encodeURIComponent("<script>alert(1)</script> Call 12345678");
    const location = await visit(`error=access_denied&error_code=access_denied&error_description=${description}&next=%2Forders`);

    expect(location).toBe("/login?error=oauth_cancelled&redirect=%2Forders");
    // Security: the provider's description is never passed on to the page.
    expect(location).not.toMatch(/script|12345678/);
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("reports any other provider error as a failed sign-in", async () => {
    expect(await visit("error=server_error&code=abc")).toBe("/login?error=auth_failed&redirect=%2F");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("reports a callback without code or error as a failed sign-in", async () => {
    expect(await visit("next=%2Forders")).toBe("/login?error=auth_failed&redirect=%2Forders");
  });

  // Security: open redirect via `next`.
  it.each(["https://evil.com", "//evil.com", "/\\evil.com"])("does not redirect to %s", async (next) => {
    expect(await visit(`code=abc&next=${encodeURIComponent(next)}`)).toBe("/");
  });

  it.each(["https://evil.com", "//evil.com"])("does not carry %s into the login link either", async (next) => {
    exchangeCodeForSession.mockResolvedValue({ error: { message: "bad code" } });

    expect(await visit(`code=abc&next=${encodeURIComponent(next)}`)).toBe("/login?error=auth_failed&redirect=%2F");
  });
});
