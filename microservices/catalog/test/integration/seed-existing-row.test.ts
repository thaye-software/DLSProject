import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaProductRepository, productData } from "../../src/adapters/db/prisma-product-repository.js";
import { PrismaReservationStore } from "../../src/adapters/db/prisma-reservation-store.js";
import { createDatabase, type Database } from "../../src/adapters/db/prisma.js";
import { seedCatalog, seededProduct, SEEDED_CATALOG_SIZE, SEEDED_PRODUCT_ID } from "../../src/adapters/db/seed.js";
import { startMigratedPostgres } from "../support/postgres.js";

const MIGRATED_AT = new Date("2026-11-23T12:00:00.000Z");
const LATER_IMAGE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const MIDDLE_IMAGE_ID = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";

let container: StartedPostgreSqlContainer;
let database: Database;
let products: PrismaProductRepository;
let store: PrismaReservationStore;

beforeAll(async () => {
  container = await startMigratedPostgres();
  database = createDatabase(container.getConnectionUri());
  products = new PrismaProductRepository(database);
  store = new PrismaReservationStore(database);
});

afterAll(async () => {
  await database?.$disconnect();
  await container?.stop();
});

describe("seed of a product that is already stored", () => {
  it("attaches the watch graph and announces the stored stock once", async () => {
    await database.product.create({
      data: {
        ...productData({ ...seededProduct, stock: 0, version: 4, availability: "reserved" }),
        description: "",
        createdAt: MIGRATED_AT,
        updatedAt: MIGRATED_AT,
      },
    });

    await seedCatalog(database);

    const row = await database.product.findUniqueOrThrow({ where: { id: SEEDED_PRODUCT_ID } });
    expect(row).toMatchObject({ description: "Full set, 2021, unworn.", stock: 0, version: 4, availability: "reserved" });
    expect(row.createdAt.toISOString()).toBe(MIGRATED_AT.toISOString());
    expect(row.updatedAt.toISOString()).toBe(MIGRATED_AT.toISOString());
    expect(await database.brand.count()).toBe(5);
    expect(await database.watch.count()).toBe(SEEDED_CATALOG_SIZE);
    await expect(database.watch.findUnique({ where: { productId: SEEDED_PRODUCT_ID } })).resolves.toMatchObject({
      reference: "126610LN",
      serialNumber: "PRIV-SERIAL-126610LN",
    });
    expect(await store.events()).toEqual([]);
    const announced = await createdEvent(database, SEEDED_PRODUCT_ID);
    expect(announced?.payload).toMatchObject({
      type: "product_created",
      data: {
        product: {
          product_id: SEEDED_PRODUCT_ID,
          version: 4,
          stock: 0,
          availability: "reserved",
          description: "Full set, 2021, unworn.",
          updated_at: MIGRATED_AT.toISOString(),
          watch: { reference: "126610LN" },
        },
      },
    });
    expect(JSON.stringify(announced?.payload)).not.toContain("PRIV-");

    await database.product.update({
      where: { id: SEEDED_PRODUCT_ID },
      data: { description: "Custom.", stock: 3, version: 9, availability: "available" },
    });
    await seedCatalog(database);

    expect(await database.outboxEvent.count({ where: { type: "product_created" } })).toBe(SEEDED_CATALOG_SIZE);
    expect(await database.watch.count()).toBe(SEEDED_CATALOG_SIZE);
    await expect(database.product.findUnique({ where: { id: SEEDED_PRODUCT_ID } })).resolves.toMatchObject({
      description: "Custom.",
      stock: 3,
      version: 9,
      availability: "available",
    });

    await database.productImage.create({
      data: {
        id: LATER_IMAGE_ID,
        productId: SEEDED_PRODUCT_ID,
        url: "https://cdn.example.com/products/126610ln-3.jpg",
        isThumbnail: false,
        position: 2,
      },
    });
    await database.productImage.create({
      data: {
        id: MIDDLE_IMAGE_ID,
        productId: SEEDED_PRODUCT_ID,
        url: "https://cdn.example.com/products/126610ln-2.jpg",
        isThumbnail: false,
        position: 1,
      },
    });
    const stored = await products.findStoredById(SEEDED_PRODUCT_ID);
    expect(stored?.images.map((image) => image.url)).toEqual([
      seededProduct.thumbnailUrl,
      "https://cdn.example.com/products/126610ln-2.jpg",
      "https://cdn.example.com/products/126610ln-3.jpg",
    ]);
  });
});

async function createdEvent(database: Database, productId: string) {
  const rows = await database.outboxEvent.findMany({ where: { type: "product_created" } });
  return rows.find((row) => {
    const payload = row.payload as { data?: { product?: { product_id?: string } } };
    return payload.data?.product?.product_id === productId;
  });
}
