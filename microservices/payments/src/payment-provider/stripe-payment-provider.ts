import Stripe from "stripe";
import { z } from "zod";
import type {
  CancelIntentResult,
  CreatedPaymentIntent,
  CreatedRefund,
  FoundPaymentIntent,
  NewRefund,
  NewPaymentIntent,
  PaymentProvider,
  RefundedPayment,
} from "./payment-provider.js";
import { callDependency } from "../shared/logger.js";
import { orderOwnerFrom, toOrderMetadata } from "./order-metadata.js";

const refundRequestIdSchema = z.uuid();
const orderIdSchema = z.uuid();

export class StripePaymentProvider implements PaymentProvider {
  private readonly stripe: Stripe;

  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey);
  }

  async createIntent({ orderId, userId, amount }: NewPaymentIntent): Promise<CreatedPaymentIntent> {
    const intent = await callDependency("Stripe create PaymentIntent", { orderId, amount }, () =>
      this.stripe.paymentIntents.create(
        {
          amount: amount.amount_minor,
          currency: amount.currency.toLowerCase(),
          automatic_payment_methods: { enabled: true },
          metadata: toOrderMetadata({ orderId, userId }),
        },
        { idempotencyKey: orderId },
      ),
    );
    if (!intent.client_secret) throw new Error(`Stripe returned PaymentIntent ${intent.id} without a client secret`);

    return {
      paymentIntentId: intent.id,
      clientSecret: intent.client_secret,
      amount: { amount_minor: intent.amount, currency: intent.currency.toUpperCase() },
    };
  }

  async findIntentById(paymentIntentId: string): Promise<FoundPaymentIntent | null> {
    try {
      const intent = await callDependency("Stripe retrieve PaymentIntent", { paymentIntentId }, () =>
        this.stripe.paymentIntents.retrieve(paymentIntentId),
      );
      return { id: intent.id, status: intent.status };
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (cause instanceof Stripe.errors.StripeInvalidRequestError && cause.code === "resource_missing") return null;
      throw error;
    }
  }

  async findIntentByOrderId(orderId: string): Promise<FoundPaymentIntent | null> {
    const {
      data: [intent],
    } = await callDependency("Stripe search PaymentIntent", { orderId }, () =>
      this.stripe.paymentIntents.search({ query: `metadata['order_id']:'${orderIdSchema.parse(orderId)}'`, limit: 1 }),
    );
    return intent ? { id: intent.id, status: intent.status } : null;
  }

  async cancelIntent(paymentIntentId: string): Promise<CancelIntentResult> {
    try {
      await callDependency("Stripe cancel PaymentIntent", { paymentIntentId }, () =>
        this.stripe.paymentIntents.cancel(paymentIntentId),
      );
      return "cancelled";
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (cause instanceof Stripe.errors.StripeInvalidRequestError && cause.code === "payment_intent_unexpected_state") {
        return "not_cancellable";
      }
      throw error;
    }
  }

  async refund({ paymentIntentId, amount, refundRequestId }: NewRefund): Promise<CreatedRefund> {
    const refund = await callDependency("Stripe create refund", { paymentIntentId, refundRequestId, amount }, () =>
      this.stripe.refunds.create(
        {
          payment_intent: paymentIntentId,
          amount: amount.amount_minor,
          metadata: { refund_request_id: refundRequestId },
        },
        { idempotencyKey: refundRequestId },
      ),
    );
    return { refundId: refund.id };
  }

  async latestRefund(chargeId: string): Promise<RefundedPayment | null> {
    const {
      data: [refund],
    } = await callDependency("Stripe list refunds", { chargeId }, () =>
      this.stripe.refunds.list({ charge: chargeId, limit: 1, expand: ["data.payment_intent"] }),
    );
    if (!refund) throw new Error(`Stripe has no refund for charge ${chargeId}`);

    const intent = refund.payment_intent;
    if (!intent || typeof intent === "string") return null;
    const owner = orderOwnerFrom(intent.metadata);
    if (!owner) return null;

    const refundRequestId = refundRequestIdSchema.safeParse(refund.metadata?.refund_request_id);
    return {
      paymentIntentId: intent.id,
      ...owner,
      refundId: refund.id,
      refundRequestId: refundRequestId.success ? refundRequestId.data : null,
      amount: { amount_minor: refund.amount, currency: refund.currency.toUpperCase() },
      refundedAt: new Date(refund.created * 1000),
    };
  }
}
