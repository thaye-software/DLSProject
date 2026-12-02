import { createHmac } from "node:crypto";
import { expect, vi } from "vitest";
import { readProviderEnv } from "../../scripts/providers.ts";
import { services } from "./stack.js";

// Payment's STRIPE_WEBHOOK_SECRET in compose.yml.
const WEBHOOK_SECRET = "whsec_system-tests-only-0123456789abcdef";
const STRIPE_API = "https://api.stripe.com/v1";
const EVENT_TIMEOUT_MS = 30_000;
const RETURN_URL = "https://limitedwatches.dk/checkout/complete";

type PaymentIntentEvent = "payment_intent.succeeded" | "payment_intent.payment_failed";
type StripeResponse = { status: number; body: any };

export type PaymentSession = { payment_intent_id: string };
export type StripeCharge = { paymentIntentId: string; event: PaymentIntentEvent; since: number };

async function stripe(method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<StripeResponse> {
  const { stripeSecretKey } = readProviderEnv(process.env);
  const query = new URLSearchParams(params);
  const response = await fetch(method === "GET" ? `${STRIPE_API}${path}?${query}` : `${STRIPE_API}${path}`, {
    method,
    headers: { authorization: `Bearer ${stripeSecretKey}`, "content-type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? query : undefined,
  });
  return { status: response.status, body: await response.json() };
}

// Stripe.js confirms in the browser. A test card confirmed on the server takes the PaymentIntent through the same states.
async function confirmWith(payment: PaymentSession, paymentMethod: string): Promise<StripeResponse> {
  return stripe("POST", `/payment_intents/${payment.payment_intent_id}/confirm`, { payment_method: paymentMethod, return_url: RETURN_URL });
}

function secondsAgo(seconds: number): number {
  return Math.floor(Date.now() / 1000) - seconds;
}

export async function stripeChargesCard(payment: PaymentSession): Promise<StripeCharge> {
  const since = secondsAgo(5);
  const { status, body } = await confirmWith(payment, "pm_card_visa");
  expect(status, JSON.stringify(body)).toBe(200);
  expect(body.status).toBe("succeeded");
  return { paymentIntentId: payment.payment_intent_id, event: "payment_intent.succeeded", since };
}

export async function stripeDeclinesCard(payment: PaymentSession): Promise<StripeCharge> {
  const since = secondsAgo(5);
  const { status, body } = await confirmWith(payment, "pm_card_chargeDeclined");
  expect(status, JSON.stringify(body)).toBe(402);
  expect(body.error.code).toBe("card_declined");
  return { paymentIntentId: payment.payment_intent_id, event: "payment_intent.payment_failed", since };
}

// Stripe only delivers webhooks to a public URL, so the test fetches the real event from Stripe and posts it to
// Payment's webhook, signed the way Stripe signs it. `stripe listen` delivers events the same way.
export async function stripeSendsWebhook(charge: StripeCharge): Promise<void> {
  const event = await vi.waitFor(
    async () => {
      const { status, body } = await stripe("GET", "/events", { type: charge.event, "created[gte]": String(charge.since), limit: "100" });
      if (status !== 200) throw new Error(`Stripe answered ${status} listing events: ${JSON.stringify(body)}`);
      const found = body.data.find((candidate: { data: { object: { id: string } } }) => candidate.data.object.id === charge.paymentIntentId);
      if (!found) throw new Error(`Stripe has no ${charge.event} event for ${charge.paymentIntentId} yet`);
      return found;
    },
    { timeout: EVENT_TIMEOUT_MS, interval: 1000 },
  );

  const payload = JSON.stringify(event);
  const timestamp = secondsAgo(0);
  const signature = createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${payload}`).digest("hex");
  const response = await fetch(`${services.payment}/webhooks/stripe`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
    body: payload,
  });
  const answer = await response.text();
  expect(response.status, answer).toBe(200);
}

export async function stripeConfirmsPayment(payment: PaymentSession): Promise<void> {
  await stripeSendsWebhook(await stripeChargesCard(payment));
}

export async function stripeDeclinesPayment(payment: PaymentSession): Promise<void> {
  await stripeSendsWebhook(await stripeDeclinesCard(payment));
}

export async function stripeRefundsOf(paymentIntentId: string): Promise<Array<{ amount: number; currency: string; status: string }>> {
  const { status, body } = await stripe("GET", "/refunds", { payment_intent: paymentIntentId });
  if (status !== 200) throw new Error(`Stripe answered ${status} listing refunds: ${JSON.stringify(body)}`);
  return body.data;
}
