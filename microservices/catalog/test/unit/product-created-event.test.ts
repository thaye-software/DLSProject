import { describe, expect, it } from "vitest";
import { PRODUCT_CREATED_CHANGED_BY, productCreatedEvent } from "../../src/domain/product-created-event.js";
import type { StoredProduct } from "../../src/domain/product-snapshot.js";

const PRODUCT_ID = "8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55";
const EVENT_ID = "0b8f6c3e-2d1a-4e5f-9a8b-7c6d5e4f3a2b";
const SERIAL_NUMBER = "PRIV-SERIAL-126610LN";
const INTERNAL_ID = "PRIV-INTERNAL-126610LN";
const WRITTEN_AT = new Date("2026-09-01T10:00:00.000Z");

function storedRolex(): StoredProduct {
  return {
    productId: PRODUCT_ID,
    name: "Rolex Submariner Date 126610LN",
    slug: "rolex-submariner-date-126610ln",
    brandName: "Rolex",
    model: "Submariner Date",
    price: { amountMinor: 11_500_000, currency: "DKK" },
    availability: "available",
    thumbnailUrl: "https://cdn.example.com/products/126610ln-1.jpg",
    stock: 1,
    version: 1,
    productType: "watch",
    description: "Full set, 2021, unworn.",
    visible: true,
    createdAt: WRITTEN_AT,
    updatedAt: WRITTEN_AT,
    images: [{ imageId: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", url: "https://cdn.example.com/products/126610ln-1.jpg", isThumbnail: true }],
    watch: {
      watchId: "c0a8f1e2-1b3c-4d5e-8f90-a1b2c3d4e5f6",
      brand: { brandId: "5e7d9a10-3c2b-4f1e-9d8c-7b6a5f4e3d2c", name: "Rolex", slug: "rolex" },
      model: "Submariner Date",
      slug: "rolex-submariner-date-126610ln",
      reference: "126610LN",
      year: 2021,
      condition: 10,
      sizeMm: 41,
      movement: "Automatic",
      glassType: "Sapphire",
      limited: false,
      box: true,
      papers: true,
      braceletType: "Oyster",
      braceletColor: "Steel",
      dialColor: "Black",
      serialNumber: SERIAL_NUMBER,
      internalId: INTERNAL_ID,
    },
  };
}

describe("productCreatedEvent", () => {
  it("announces the stored product without private watch fields", () => {
    const event = productCreatedEvent({
      id: EVENT_ID,
      time: new Date("2026-10-14T10:00:00.000Z"),
      stored: storedRolex(),
      changedBy: PRODUCT_CREATED_CHANGED_BY,
    });

    expect(event).toMatchObject({
      type: "product_created",
      source: "/services/catalog",
      subject: PRODUCT_ID,
      correlationid: PRODUCT_ID,
      causationid: null,
      data: {
        changed_by: PRODUCT_CREATED_CHANGED_BY,
        product: { price: { amount_minor: 11_500_000, currency: "DKK" } },
      },
    });
    expect(event.data.product.watch).not.toHaveProperty("serial_number");
    expect(event.data.product.watch).not.toHaveProperty("internal_id");
    expect(JSON.stringify(event.data.product)).not.toContain(SERIAL_NUMBER);
    expect(JSON.stringify(event.data.product)).not.toContain(INTERNAL_ID);
  });
});
