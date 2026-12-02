import type { CreatedRefund, PaymentProvider } from "../payment-provider/payment-provider.js";
import type { RefundRequest } from "./refund-payment-types.js";

export async function refundPayment(
  { refundRequestId, orderId, paymentIntentId, amount }: RefundRequest,
  { payments }: { payments: Pick<PaymentProvider, "findIntentById" | "findIntentByOrderId" | "refund"> },
): Promise<CreatedRefund> {
  // Retrieving by id is immediate. Stripe Search, the fallback, can lag a new PaymentIntent by up to a minute.
  const intent = paymentIntentId ? await payments.findIntentById(paymentIntentId) : await payments.findIntentByOrderId(orderId);
  if (!intent) {
    throw new Error(paymentIntentId ? `PaymentIntent ${paymentIntentId} for order ${orderId} not found` : `No PaymentIntent found for order ${orderId}`);
  }
  if (intent.status !== "succeeded") {
    throw new Error(`PaymentIntent ${intent.id} for order ${orderId} is ${intent.status}, not succeeded`);
  }
  return payments.refund({ paymentIntentId: intent.id, amount, refundRequestId });
}
