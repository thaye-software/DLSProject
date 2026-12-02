import type { Money } from "../shared/money.js";

export type RefundRequest = {
  refundRequestId: string;
  orderId: string;
  // Null for orders paid before Orders stored it; the PaymentIntent is then found through Stripe Search.
  paymentIntentId: string | null;
  amount: Money;
};
