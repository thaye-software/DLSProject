export type ProviderEnv = {
  stripeSecretKey: string;
  resendApiKey: string;
  resendFromEmail: string;
};

const WHERE_TO_SET =
  "Locally, put them in microservices/system-tests/.env (copy .env.example). " +
  "In CI they come from the repository secrets STRIPE_SECRET_KEY, RESEND_API_KEY and RESEND_FROM_EMAIL.";

export function readProviderEnv(env: NodeJS.ProcessEnv): ProviderEnv {
  const stripeSecretKey = env.STRIPE_SECRET_KEY ?? "";
  const resendApiKey = env.RESEND_API_KEY ?? "";
  const resendFromEmail = env.RESEND_FROM_EMAIL ?? "";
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

  if (problems.length > 0) {
    throw new Error(
      "The system tests run against real Stripe (test mode) and Resend, and these settings are missing or wrong:\n" +
        problems.map((problem) => `  - ${problem}`).join("\n") +
        `\n${WHERE_TO_SET}`,
    );
  }

  return { stripeSecretKey, resendApiKey, resendFromEmail };
}
