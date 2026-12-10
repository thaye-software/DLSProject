export type ProviderEnv = {
  stripeSecretKey: string;
  resendApiKey: string;
  resendFromEmail: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  supabaseJwtSecret: string | null;
};

const WHERE_TO_SET =
  "Locally, put them in microservices/system-tests/.env (copy .env.example). In CI they come from the repository secrets " +
  "STRIPE_SECRET_KEY, RESEND_API_KEY, RESEND_FROM_EMAIL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_JWT_SECRET.";

export function readProviderEnv(env: NodeJS.ProcessEnv): ProviderEnv {
  const stripeSecretKey = env.STRIPE_SECRET_KEY ?? "";
  const resendApiKey = env.RESEND_API_KEY ?? "";
  const resendFromEmail = env.RESEND_FROM_EMAIL ?? "";
  const supabaseUrl = (env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const supabaseServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const supabaseJwtSecret = env.SUPABASE_JWT_SECRET || null;
  const problems: string[] = [];

  if (!stripeSecretKey) {
    problems.push("STRIPE_SECRET_KEY is not set. Payment creates real PaymentIntents with it, and the tests pay them with Stripe test cards.");
  } else if (!/^(sk|rk)_test_/.test(stripeSecretKey)) {
    problems.push("STRIPE_SECRET_KEY is not a Stripe test-mode key (sk_test_... or rk_test_...). The tests pay orders with it, so they refuse to run against live mode.");
  }

  if (!resendApiKey) {
    problems.push("RESEND_API_KEY is not set. Notif sends the order confirmation emails through Resend with it.");
  } else if (!resendApiKey.startsWith("re_")) {
    problems.push("RESEND_API_KEY is not a Resend API key (re_...).");
  }

  if (!resendFromEmail) {
    problems.push("RESEND_FROM_EMAIL is not set. Notif sends from this address (onboarding@resend.dev works for Resend's test inboxes).");
  } else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(resendFromEmail)) {
    problems.push("RESEND_FROM_EMAIL is not an email address.");
  }

  if (!supabaseUrl) {
    problems.push("SUPABASE_URL is not set. The tests sign customers up in this Supabase project, and the gateway verifies their tokens against it.");
  } else if (!URL.canParse(supabaseUrl) || new URL(supabaseUrl).protocol !== "https:") {
    problems.push("SUPABASE_URL is not an https URL (https://<project>.supabase.co).");
  }

  if (!supabaseServiceRoleKey) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY is not set. The tests create and remove their Supabase users with it, Users deletes the login of a deleted account and Messaging broadcasts chat messages.");
  } else if (!isServiceRoleKey(supabaseServiceRoleKey)) {
    problems.push("SUPABASE_SERVICE_ROLE_KEY is not a service_role or sb_secret_ key. The anon or publishable key cannot create or delete users.");
  }

  if (problems.length > 0) {
    throw new Error(
      "The system tests run against real Stripe (test mode), Resend and Supabase, and these settings are missing or wrong:\n" +
        problems.map((problem) => `  - ${problem}`).join("\n") +
        `\n${WHERE_TO_SET}`,
    );
  }

  return { stripeSecretKey, resendApiKey, resendFromEmail, supabaseUrl, supabaseServiceRoleKey, supabaseJwtSecret };
}

// A project still on the legacy JWT secret publishes no signing keys, so the gateway can only verify its tokens with that secret.
export async function checkSupabaseSigning({ supabaseUrl, supabaseJwtSecret }: ProviderEnv): Promise<void> {
  const jwks = `${supabaseUrl}/auth/v1/.well-known/jwks.json`;
  let keys: unknown[];
  try {
    const response = await fetch(jwks, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`answered ${response.status}`);
    keys = ((await response.json()) as { keys?: unknown[] }).keys ?? [];
  } catch (error) {
    throw new Error(`Could not read the Supabase signing keys at ${jwks} (${(error as Error).message}). Check SUPABASE_URL.`);
  }

  if (keys.length === 0 && !supabaseJwtSecret) {
    throw new Error(
      `SUPABASE_JWT_SECRET is not set, and the Supabase project at ${supabaseUrl} publishes no signing keys, so it signs its tokens ` +
        "with the legacy JWT secret. The gateway needs that secret to verify the tokens of the test customers. Copy it from the " +
        "Supabase dashboard: Project Settings, JWT Keys, Legacy JWT Secret.\n" +
        WHERE_TO_SET,
    );
  }
}

function isServiceRoleKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    return (JSON.parse(Buffer.from(payload, "base64url").toString()) as { role?: unknown }).role === "service_role";
  } catch {
    return false;
  }
}
