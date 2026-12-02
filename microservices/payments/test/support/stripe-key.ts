// The Stripe integration tests create, pay and refund real PaymentIntents in test mode, so they fail without a test key.
export function stripeTestKey(): string {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      "STRIPE_SECRET_KEY is not set. The Stripe integration tests call Stripe in test mode and need a test-mode secret key (sk_test_...). " +
        "Locally it is read from payments/.env, in CI from the STRIPE_SECRET_KEY repository secret.",
    );
  }
  if (!key.startsWith("sk_test_")) {
    throw new Error("STRIPE_SECRET_KEY is not a Stripe test-mode key (sk_test_...). The integration tests pay with it, so they refuse to run against live mode.");
  }
  return key;
}
