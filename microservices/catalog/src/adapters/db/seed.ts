import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PRODUCT_CREATED_CHANGED_BY, productCreatedEvent } from "../../domain/product-created-event.js";
import type { Product } from "../../domain/product.js";
import { PrismaProductRepository, productData, type ProductRow } from "./prisma-product-repository.js";
import type { Database } from "./prisma.js";

// The product id Orders' local fixtures already reserve, so one local order has something to hold.
export const SEEDED_PRODUCT_ID = "8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55";
const BRAND_ID = "5e7d9a10-3c2b-4f1e-9d8c-7b6a5f4e3d2c";
const WATCH_ID = "c0a8f1e2-1b3c-4d5e-8f90-a1b2c3d4e5f6";
const IMAGE_ID = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const DESCRIPTION = "Full set, 2021, unworn.";
const WRITTEN_AT = new Date("2026-09-01T10:00:00.000Z");
const THUMBNAIL_URL = "https://cdn.example.com/products/126610ln-1.jpg";

export const seededProduct: Product = {
  productId: SEEDED_PRODUCT_ID,
  name: "Rolex Submariner Date 126610LN",
  slug: "rolex-submariner-date-126610ln",
  brandName: "Rolex",
  model: "Submariner Date",
  price: { amountMinor: 11_500_000, currency: "DKK" },
  availability: "available",
  thumbnailUrl: THUMBNAIL_URL,
  stock: 1,
  version: 1,
};

const announcedProduct = z.object({
  data: z.object({
    product: z.object({ product_id: z.string() }),
  }),
});

// Inserts the sample watch. A second run leaves stock, version, and availability alone.
export async function seedCatalog(database: Database): Promise<void> {
  const data: ProductRow = productData(seededProduct);
  await database.product.upsert({
    where: { id: seededProduct.productId },
    create: { ...data, description: DESCRIPTION, createdAt: WRITTEN_AT, updatedAt: WRITTEN_AT },
    update: {},
  });

  const storedProduct = await database.product.findUnique({ where: { id: seededProduct.productId } });
  if (storedProduct?.description === "") {
    await database.product.update({ where: { id: seededProduct.productId }, data: { description: DESCRIPTION } });
  }

  await ensureBrand(database);
  await ensureWatch(database);
  await ensureImage(database);
  await announceCreated(database);
}

async function ensureBrand(database: Database): Promise<string> {
  const existing = await database.brand.findFirst({ where: { OR: [{ id: BRAND_ID }, { slug: "rolex" }] } });
  if (existing) return existing.id;
  const created = await database.brand.create({ data: { id: BRAND_ID, name: "Rolex", slug: "rolex" } });
  return created.id;
}

async function ensureWatch(database: Database): Promise<void> {
  const existing = await database.watch.findUnique({ where: { productId: SEEDED_PRODUCT_ID } });
  if (existing) return;
  const brandId = await ensureBrand(database);
  await database.watch.create({
    data: {
      id: WATCH_ID,
      productId: SEEDED_PRODUCT_ID,
      brandId,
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
      serialNumber: "PRIV-SERIAL-126610LN",
      internalId: "PRIV-INTERNAL-126610LN",
    },
  });
}

async function ensureImage(database: Database): Promise<void> {
  const existing = await database.productImage.findFirst({
    where: { OR: [{ id: IMAGE_ID }, { productId: SEEDED_PRODUCT_ID, position: 0 }] },
  });
  if (existing) return;
  await database.productImage.create({
    data: {
      id: IMAGE_ID,
      productId: SEEDED_PRODUCT_ID,
      url: THUMBNAIL_URL,
      isThumbnail: true,
      position: 0,
    },
  });
}

// One product_created per product. A reservation may change version afterwards;
// a later seed must not announce the product again or put stock back.
async function announceCreated(database: Database): Promise<void> {
  const stored = await new PrismaProductRepository(database).findStoredById(SEEDED_PRODUCT_ID);
  if (!stored) return;
  const rows = await database.outboxEvent.findMany({ where: { type: "product_created" } });
  const announced = rows.some((row) => {
    const parsed = announcedProduct.safeParse(row.payload);
    return parsed.success && parsed.data.data.product.product_id === stored.productId;
  });
  if (announced) return;

  const event = productCreatedEvent({
    id: randomUUID(),
    time: new Date(),
    stored,
    changedBy: PRODUCT_CREATED_CHANGED_BY,
  });
  await database.outboxEvent.create({ data: { id: event.id, type: event.type, payload: event } });
}
