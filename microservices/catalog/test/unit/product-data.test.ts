import { describe, expect, it } from "vitest";
import { productData } from "../../src/adapters/db/prisma-product-repository.js";
import type { Availability, Product } from "../../src/domain/product.js";

function product(availability: Availability): Product {
  return {
    productId: "8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55",
    name: "Rolex Submariner Date 126610LN",
    slug: "rolex-submariner-date-126610ln",
    brandName: "Rolex",
    model: "Submariner Date",
    price: { amountMinor: 11_500_000, currency: "DKK" },
    availability,
    thumbnailUrl: "https://cdn.example.com/products/126610ln-1.jpg",
    stock: 1,
    version: 1,
  };
}

describe("productData", () => {
  it("stores a watch with an empty description and one timestamp", () => {
    const before = Date.now();
    const row = productData(product("available"));
    const after = Date.now();

    expect(row).toMatchObject({ productType: "watch", description: "", visible: true });
    expect(row.createdAt).toBe(row.updatedAt);
    expect(row.createdAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(row.createdAt.getTime()).toBeLessThanOrEqual(after);
  });

  it.each(["available", "reserved", "sold"] as const)("keeps a %s product visible", (availability) => {
    expect(productData(product(availability)).visible).toBe(true);
  });

  it("marks a hidden product not visible", () => {
    expect(productData(product("hidden")).visible).toBe(false);
  });
});
