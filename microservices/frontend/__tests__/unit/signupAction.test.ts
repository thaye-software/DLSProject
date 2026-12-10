/** @jest-environment node */
import { signup } from "@/app/signup/actions";
import { GatewayError, gatewayFetch } from "@/lib/gateway";
import { createClient } from "@/lib/supabase/server";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/gateway", () => {
  const actual = jest.requireActual("@/lib/gateway");
  return { ...actual, gatewayFetch: jest.fn() };
});

const signUp = jest.fn();
const valid = { username: "mette_h", email: "mette@example.com", password: "correct horse", confirmPassword: "correct horse" };

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  jest.clearAllMocks();
  signUp.mockResolvedValue({ error: null });
  (createClient as jest.Mock).mockResolvedValue({ auth: { signUp } });
  (gatewayFetch as jest.Mock).mockResolvedValue({ username: "mette_h", available: true });
});

describe("signup", () => {
  it.each([
    { row: "username of 2 characters, one short", values: { username: "ab" }, field: "username" },
    { row: "username of 33 characters, one too long", values: { username: "a".repeat(33) }, field: "username" },
    { row: "username with a space", values: { username: "mette h" }, field: "username" },
    { row: "invalid email", values: { email: "mette" }, field: "email" },
    { row: "password of 7 characters, one short", values: { password: "1234567", confirmPassword: "1234567" }, field: "password" },
    { row: "passwords that differ", values: { confirmPassword: "something else" }, field: "confirmPassword" },
  ])("rejects $row without contacting anyone", async ({ values, field }) => {
    const state = await signup({}, form({ ...valid, ...values }));

    expect(state.fieldErrors?.[field as keyof NonNullable<typeof state.fieldErrors>]).toEqual(expect.any(String));
    expect(gatewayFetch).not.toHaveBeenCalled();
    expect(signUp).not.toHaveBeenCalled();
  });

  it.each([
    { row: "username of 3 characters, the minimum", username: "abc" },
    { row: "username of 32 characters, the maximum", username: "a".repeat(32) },
    { row: "username with letters, numbers, _ - and .", username: "Mette.H-1_x" },
  ])("accepts $row", async ({ username }) => {
    expect(await signup({}, form({ ...valid, username }))).toMatchObject({ success: true });
  });

  it("checks the username without a login before signing up", async () => {
    await signup({}, form(valid));

    expect(gatewayFetch).toHaveBeenCalledWith("/v1/users/username-available", { auth: false, query: { username: "mette_h" } });
  });

  it("signs up with Supabase and keeps the username for the profile", async () => {
    expect(await signup({}, form(valid))).toEqual({ success: true, values: { username: "mette_h", email: "mette@example.com" } });

    expect(signUp).toHaveBeenCalledWith({
      email: "mette@example.com",
      password: "correct horse",
      options: { emailRedirectTo: expect.stringMatching(/\/$/), data: { username: "mette_h" } },
    });
  });

  it("rejects a taken username before creating a Supabase account", async () => {
    (gatewayFetch as jest.Mock).mockResolvedValue({ username: "mette_h", available: false });

    const state = await signup({}, form(valid));

    expect(state.fieldErrors?.username).toMatch(/taken/i);
    expect(signUp).not.toHaveBeenCalled();
  });

  it("shows a form error when the username check fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    (gatewayFetch as jest.Mock).mockRejectedValue(new GatewayError(502, null, "down"));

    const state = await signup({}, form(valid));

    expect(state.formError).toEqual(expect.any(String));
    expect(signUp).not.toHaveBeenCalled();
  });

  it("shows Supabase's message when signing up fails", async () => {
    signUp.mockResolvedValue({ error: { message: "User already registered" } });

    const state = await signup({}, form(valid));

    expect(state).toMatchObject({ formError: "User already registered", values: { username: "mette_h", email: "mette@example.com" } });
    expect(state.success).toBeUndefined();
  });
});
