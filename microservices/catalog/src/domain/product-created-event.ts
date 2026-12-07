import { productSnapshot, type StoredProduct } from "./product-snapshot.js";

// The asyncapi product_created example. Not a row in Users.
export const PRODUCT_CREATED_CHANGED_BY = "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d";

export type ProductCreatedEvent = {
  specversion: "1.0";
  id: string;
  source: "/services/catalog";
  type: "product_created";
  time: string;
  datacontenttype: "application/json";
  subject: string;
  dataversion: 1;
  correlationid: string;
  causationid: null;
  data: {
    product: ReturnType<typeof productSnapshot>;
    changed_by: string;
  };
};

export function productCreatedEvent(input: {
  id: string;
  time: Date;
  stored: StoredProduct;
  changedBy: string;
}): ProductCreatedEvent {
  return {
    specversion: "1.0",
    id: input.id,
    source: "/services/catalog",
    type: "product_created",
    time: input.time.toISOString(),
    datacontenttype: "application/json",
    subject: input.stored.productId,
    dataversion: 1,
    correlationid: input.stored.productId,
    causationid: null,
    data: {
      product: productSnapshot(input.stored),
      changed_by: input.changedBy,
    },
  };
}
