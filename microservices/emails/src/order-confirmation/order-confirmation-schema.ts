import { z } from "zod";
import type { OrderConfirmation } from "./order-confirmation-types.js";

const moneySchema = z.object({
  amount_minor: z.number().int().min(0),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

// A full URL, or a path on the shop's own site such as /carousel/1.jpg (the local seed uses the frontend's
// photos). A protocol-relative //host/... is refused. The email shows only full URLs (see the template).
const thumbnailUrlSchema = z.union([z.url(), z.string().regex(/^\/(?!\/)/)]);

export const orderConfirmedDataSchema: z.ZodType<OrderConfirmation> = z.object({
  order_id: z.uuid(),
  customer_email: z.email(),
  items: z
    .array(
      z.object({
        product_name: z.string(),
        quantity: z.number().int().min(1),
        thumbnail_url: thumbnailUrlSchema.nullable(),
      }),
    )
    .min(1),
  totals: z.object({
    subtotal: moneySchema,
    shipping: moneySchema,
    total: moneySchema,
  }),
  billing_address: z.object({
    first_name: z.string(),
    middle_name: z.string().nullable(),
    last_name: z.string(),
  }),
  confirmed_at: z.iso.datetime({ offset: true }),
});
