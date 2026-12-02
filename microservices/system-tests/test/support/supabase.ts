import { randomBytes } from "node:crypto";
import { readProviderEnv } from "../../scripts/providers.ts";

export type SupabaseUser = { id: string; email: string; accessToken: string };

// Removed again after each test file (test/support/remove-supabase-users.ts). Several pipelines share the
// project at once, so each run only removes the users it created itself.
const created = new Set<string>();

async function auth(method: "GET" | "POST" | "DELETE", path: string, body?: object): Promise<{ status: number; body: any }> {
  const { supabaseUrl, supabaseServiceRoleKey } = readProviderEnv(process.env);
  const response = await fetch(`${supabaseUrl}/auth/v1${path}`, {
    method,
    headers: {
      apikey: supabaseServiceRoleKey,
      authorization: `Bearer ${supabaseServiceRoleKey}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

// Signs up through the Supabase Auth admin API with a confirmed email, then signs in with the password like the
// frontend does, so the gateway gets a token Supabase issued.
export async function supabaseSignsUp(email: string): Promise<SupabaseUser> {
  const password = randomBytes(24).toString("base64url");

  const signUp = await auth("POST", "/admin/users", { email, password, email_confirm: true });
  if (signUp.status !== 200) throw new Error(`Supabase answered ${signUp.status} creating ${email}: ${JSON.stringify(signUp.body)}`);
  created.add(signUp.body.id);

  const signIn = await auth("POST", "/token?grant_type=password", { email, password });
  if (signIn.status === 429) {
    throw new Error(
      `Supabase refused to sign in ${email}: its sign-in rate limit is reached. One run signs in about 35 customers from one IP, ` +
        "more than the default limit allows. Raise it in the Supabase dashboard: Authentication, Rate Limits, " +
        "sign-ups and sign-ins (e.g. to 150 per 5 minutes).",
    );
  }
  if (signIn.status !== 200) throw new Error(`Supabase answered ${signIn.status} signing in ${email}: ${JSON.stringify(signIn.body)}`);

  return { id: signUp.body.id, email, accessToken: signIn.body.access_token };
}

export async function supabaseHasUser(id: string): Promise<boolean> {
  const { status, body } = await auth("GET", `/admin/users/${id}`);
  if (status === 404) return false;
  if (status !== 200) throw new Error(`Supabase answered ${status} looking up user ${id}: ${JSON.stringify(body)}`);
  return true;
}

export async function removeCreatedSupabaseUsers(): Promise<void> {
  const failures: string[] = [];
  for (const id of created) {
    const { status, body } = await auth("DELETE", `/admin/users/${id}`);
    if (status === 200 || status === 404) created.delete(id);
    else failures.push(`${id}: ${status} ${JSON.stringify(body)}`);
  }
  if (failures.length > 0) throw new Error(`Could not remove these Supabase test users:\n${failures.join("\n")}`);
}
