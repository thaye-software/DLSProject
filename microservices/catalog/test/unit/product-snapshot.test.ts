import { describe, expect, it } from "vitest";
import { productSummaryJson } from "../../src/adapters/http/product-json.js";
import type { StoredProduct } from "../../src/domain/product-snapshot.js";
import { productForSummary, productSnapshot } from "../../src/domain/product-snapshot.js";

const PRODUCT_ID = "8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55";
const BRAND_ID = "5e7d9a10-3c2b-4f1e-9d8c-7b6a5f4e3d2c";
const WATCH_ID = "c0a8f1e2-1b3c-4d5e-8f90-a1b2c3d4e5f6";
const IMAGE_ID = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const OTHER_IMAGE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const STRAP_ID = "55555555-5555-4555-8555-555555555555";
const SERIAL_NUMBER = "PRIV-SERIAL-126610LN";
const INTERNAL_ID = "PRIV-INTERNAL-126610LN";
const WRITTEN_AT = new Date("2026-09-01T10:00:00.000Z");

const SNAPSHOT_KEYS = [
  "availability",
  "created_at",
  "description",
  "images",
  "name",
  "price",
  "product_id",
  "product_type",
  "stock",
  "updated_at",
  "version",
  "visible",
  "watch",
];

function rolex(overrides: Partial<StoredProduct> = {}): StoredProduct {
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
    images: [
      { imageId: IMAGE_ID, url: "https://cdn.example.com/products/126610ln-1.jpg", isThumbnail: true },
      { imageId: OTHER_IMAGE_ID, url: "https://cdn.example.com/products/126610ln-2.jpg", isThumbnail: false },
    ],
    watch: {
      watchId: WATCH_ID,
      brand: { brandId: BRAND_ID, name: "Rolex", slug: "rolex" },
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
    ...overrides,
  };
}

describe("productSnapshot", () => {
  it("maps a stored watch to price, images, and brand", () => {
    const snapshot = productSnapshot(rolex());

    expect(Object.keys(snapshot).sort()).toEqual(SNAPSHOT_KEYS);
    expect(snapshot.price).toEqual({ amount_minor: 11_500_000, currency: "DKK" });
    expect(snapshot.images).toEqual([
      { image_id: IMAGE_ID, url: "https://cdn.example.com/products/126610ln-1.jpg", is_thumbnail: true },
      { image_id: OTHER_IMAGE_ID, url: "https://cdn.example.com/products/126610ln-2.jpg", is_thumbnail: false },
    ]);
    expect(snapshot.watch?.brand).toEqual({ brand_id: BRAND_ID, name: "Rolex", slug: "rolex" });
    expect(snapshot.created_at).toBe("2026-09-01T10:00:00.000Z");
    expect(snapshot.updated_at).toBe("2026-09-01T10:00:00.000Z");
  });

  it("leaves serial_number and internal_id off the snapshot", () => {
    const snapshot = productSnapshot(rolex());

    expect(snapshot.watch).not.toHaveProperty("serial_number");
    expect(snapshot.watch).not.toHaveProperty("internal_id");
    expect(JSON.stringify(snapshot)).not.toContain(SERIAL_NUMBER);
    expect(JSON.stringify(snapshot)).not.toContain(INTERNAL_ID);
  });

  it("maps a product with no watch to watch null and keeps the product slug on the GET summary", () => {
    const strap = rolex({
      productId: STRAP_ID,
      name: "Leather strap",
      slug: "leather-strap",
      brandName: null,
      model: null,
      productType: "strap",
      description: "A strap.",
      thumbnailUrl: null,
      price: { amountMinor: 50_000, currency: "DKK" },
      watch: null,
      images: [],
    });

    expect(productSnapshot(strap).watch).toBeNull();
    expect(productSnapshot(strap)).not.toHaveProperty("slug");
    expect(productSnapshot(strap).product_type).toBe("strap");
    expect(productSummaryJson(productForSummary(strap))).toEqual({
      product_id: STRAP_ID,
      name: "Leather strap",
      slug: "leather-strap",
      brand_name: null,
      model: null,
      price: { amount_minor: 50_000, currency: "DKK" },
      availability: "available",
      thumbnail_url: null,
    });
  });

  it("returns visible false as availability hidden only when the row availability is hidden", () => {
    expect(productSnapshot(rolex({ visible: false, availability: "available" }))).toMatchObject({
      visible: false,
      availability: "available",
    });
    expect(productSnapshot(rolex({ visible: false, availability: "hidden" }))).toMatchObject({
      visible: false,
      availability: "hidden",
    });
    expect(productSnapshot(rolex({ visible: true, availability: "hidden" }))).toMatchObject({
      visible: true,
      availability: "hidden",
    });
  });
});
