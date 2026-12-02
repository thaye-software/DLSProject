import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { StripePaymentProvider } from "../../src/payment-provider/stripe-payment-provider.js";
import { refundPayment } from "../../src/refund-payment/refund-payment-service.js";
import { stripeTestKey } from "../support/stripe-key.js";

const secretKey = stripeTestKey();
// Stripe documents that Search can lag behind writes by up to a minute, and a hit can disappear again on the next query while it catches up.
const SEARCH_LAG = { timeout: 60_000, interval: 2000 };
const PAID = { amount_minor: 11530000, currency: "DKK" };

describe("refundPayment (Stripe test mode)", () => {
  it(
    "refunds a card payment once, with the refund request id the charge.refunded webhook reads back",
    async () => {
      const stripe = new Stripe(secretKey);
      const payments = new StripePaymentProvider(secretKey);
      const orderId = randomUUID();
      const { paymentIntentId } = await payments.createIntent({ orderId, userId: randomUUID(), amount: PAID });
      const paid = await stripe.paymentIntents.confirm(paymentIntentId, {
        payment_method: "pm_card_visa",
        return_url: "https://limitedwatches.dk/checkout/complete",
      });
      const request = { refundRequestId: randomUUID(), orderId, paymentIntentId, amount: PAID };

      // Straight after the payment: the PaymentIntent is retrieved by id, so Stripe Search lag does not matter.
      const first = await refundPayment(request, { payments });
      const second = await refundPayment(request, { payments });

      expect(second).toEqual(first);
      const { data: refunds } = await stripe.refunds.list({ payment_intent: paymentIntentId });
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({
        id: first.refundId,
        amount: PAID.amount_minor,
        currency: "dkk",
        metadata: { refund_request_id: request.refundRequestId },
      });
      expect(await payments.latestRefund(paid.latest_charge as string)).toMatchObject({
        refundId: first.refundId,
        refundRequestId: request.refundRequestId,
        orderId,
      });
    },
    150_000,
  );

  it(
    "finds the PaymentIntent through Stripe Search when the request names none",
    async () => {
      const stripe = new Stripe(secretKey);
      const payments = new StripePaymentProvider(secretKey);
      const orderId = randomUUID();
      const { paymentIntentId } = await payments.createIntent({ orderId, userId: randomUUID(), amount: PAID });
      await stripe.paymentIntents.confirm(paymentIntentId, { payment_method: "pm_card_visa", return_url: "https://limitedwatches.dk/checkout/complete" });
      const request = { refundRequestId: randomUUID(), orderId, paymentIntentId: null, amount: PAID };

      const refund = await vi.waitFor(() => refundPayment(request, { payments }), SEARCH_LAG);

      const { data: refunds } = await stripe.refunds.list({ payment_intent: paymentIntentId });
      expect(refunds.map((stored) => stored.id)).toEqual([refund.refundId]);
    },
    150_000,
  );

  it("treats a PaymentIntent id Stripe does not know as not found", async () => {
    expect(await new StripePaymentProvider(secretKey).findIntentById("pi_does_not_exist")).toBeNull();
  });
});
