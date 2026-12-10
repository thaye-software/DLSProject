/** @jest-environment node */
import { signInWithGoogle } from "@/app/login/actions";
import { createClient } from "@/lib/supabase/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/profile", () => ({ ensureProfile: jest.fn() }));
jest.mock("next/headers", () => ({ headers: jest.fn() }));
jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  redirect: jest.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

const GOOGLE_URL = "https://x.supabase.co/auth/v1/authorize?provider=google&code_challenge=abc";
const signInWithOAuth = jest.fn();

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const withOrigin = (origin?: string) =>
  (headers as jest.Mock).mockResolvedValue(new Headers(origin ? { origin } : {}));

const redirectTo = () => signInWithOAuth.mock.calls[0][0].options.redirectTo;

beforeEach(() => {
  jest.clearAllMocks();
  signInWithOAuth.mockResolvedValue({ data: { provider: "google", url: GOOGLE_URL }, error: null });
  (createClient as jest.Mock).mockResolvedValue({ auth: { signInWithOAuth } });
  withOrigin("http://localhost:30100");
});

describe("signInWithGoogle", () => {
  it("starts Google sign-in and comes back to /auth/confirm on the same origin", async () => {
    await expect(signInWithGoogle(form({ redirect: "/orders" }))).rejects.toThrow("NEXT_REDIRECT");

    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "http://localhost:30100/auth/confirm?next=%2Forders",
        queryParams: { prompt: "select_account" },
      },
    });
    expect(redirect).toHaveBeenCalledWith(GOOGLE_URL);
  });

  it("goes home afterwards when no page was requested", async () => {
    await expect(signInWithGoogle(form({}))).rejects.toThrow("NEXT_REDIRECT");

    expect(redirectTo()).toBe("http://localhost:30100/auth/confirm?next=%2F");
  });

  // Security: the target carried through Google is checked before it leaves the site.
  it.each(["https://evil.com", "//evil.com", "/\\evil.com"])("does not carry %s through as next", async (target) => {
    await expect(signInWithGoogle(form({ redirect: target }))).rejects.toThrow("NEXT_REDIRECT");

    expect(redirectTo()).toBe("http://localhost:30100/auth/confirm?next=%2F");
  });

  it("uses the configured base URL without an Origin header", async () => {
    withOrigin(undefined);

    await expect(signInWithGoogle(form({ redirect: "/orders" }))).rejects.toThrow("NEXT_REDIRECT");

    expect(redirectTo()).toBe("http://localhost:3100/auth/confirm?next=%2Forders");
  });

  it("goes back to the login form when Supabase cannot start it", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    signInWithOAuth.mockResolvedValue({ data: { provider: "google", url: null }, error: { message: "Unsupported provider" } });

    await expect(signInWithGoogle(form({ redirect: "/orders" }))).rejects.toThrow("NEXT_REDIRECT");

    expect(redirect).toHaveBeenCalledWith("/login?error=oauth_unavailable&redirect=%2Forders");
    expect(redirect).toHaveBeenCalledTimes(1);
  });
});
