import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaProductRepository, productData } from "../../src/adapters/db/prisma-product-repository.js";
import { PrismaReservationStore } from "../../src/adapters/db/prisma-reservation-store.js";
import { createDatabase, type Database } from "../../src/adapters/db/prisma.js";
import { seedCatalog, seededProduct, SEEDED_CATALOG_SIZE, SEEDED_PRODUCT_ID } from "../../src/adapters/db/seed.js";
import { getProduct } from "../../src/application/get-product.js";
import type { ReserveRequest } from "../../src/application/ports/reservation-store.js";
import { releaseDueReservations } from "../../src/application/release-due-reservations.js";
import { releaseReservation } from "../../src/application/release-reservation.js";
import { reserveStock, type ReserveStockDependencies } from "../../src/application/reserve-stock.js";
import { availabilityEvent } from "../../src/domain/availability-event.js";
import { PRODUCT_CREATED_CHANGED_BY } from "../../src/domain/product-created-event.js";
import type { Product } from "../../src/domain/product.js";
import type { Reservation } from "../../src/domain/reservation.js";
import { INTERNAL_JWT_SECRET, serve } from "../support/serve.js";
import { startMigratedPostgres } from "../support/postgres.js";

const NOW = new Date("2026-10-14T10:00:00.000Z");
const EXPIRES_AT = new Date("2026-10-14T10:30:00.000Z");
const FIVE_MINUTES_MS = 5 * 60 * 1000;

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

function watch(overrides: Partial<Product> = {}): Product {
  const productId = overrides.productId ?? randomUUID();
  return {
    productId,
    name: "Rolex Submariner Date 126610LN",
    slug: `watch-${productId}`,
    brandName: "Rolex",
    model: "Submariner Date",
    price: { amountMinor: 11_500_000, currency: "DKK" },
    availability: "available",
    thumbnailUrl: "https://cdn.example.com/products/126610ln-1.jpg",
    stock: 2,
    version: 1,
    ...overrides,
  };
}

function context(now: Date): ReserveStockDependencies {
  return { store, now: () => now, newId: randomUUID };
}

async function insertProduct(product: Product): Promise<Product> {
  await database.product.create({ data: productData(product) });
  return product;
}

async function eventsFor(orderId: string) {
  return (await store.events()).filter((event) => event.correlationid === orderId);
}

async function reserve(product: Product, quantity = 1, orderId = randomUUID(), expiresAt = EXPIRES_AT) {
  const result = await reserveStock({ orderId, items: [{ productId: product.productId, quantity }], expiresAt }, context(NOW));
  return { orderId, result };
}

function observeStore() {
  const calls = { productUpdates: 0, outboxInserts: 0 };
  const observed = new PrismaReservationStore(
    database.$extends({
      query: {
        product: {
          update({ args, query }) {
            calls.productUpdates += 1;
            return query(args);
          },
        },
        outboxEvent: {
          createMany({ args, query }) {
            calls.outboxInserts += 1;
            return query(args);
          },
        },
      },
    }) as unknown as Database,
  );
  return { observed, calls };
}

async function insertActiveReservation(product: Product, orderId = randomUUID()): Promise<Reservation> {
  const reservationId = randomUUID();
  await database.reservation.create({
    data: {
      id: reservationId,
      orderId,
      status: "active",
      expiresAt: EXPIRES_AT,
      createdAt: NOW,
      items: {
        create: [
          {
            position: 0,
            productId: product.productId,
            productName: product.name,
            quantity: 1,
            unitPriceDkk: BigInt(product.price.amountMinor),
            thumbnailUrl: product.thumbnailUrl,
          },
        ],
      },
    },
  });
  const stored = (await store.reservations()).find((reservation) => reservation.orderId === orderId);
  if (!stored) throw new Error(`Reservation ${orderId} was not stored`);
  return stored;
}

function serviceToken(): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  return new SignJWT()
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("orders")
    .setAudience("catalog")
    .setIssuedAt(iat)
    .setExpirationTime(iat + 60)
    .sign(new TextEncoder().encode(INTERNAL_JWT_SECRET));
}

function httpCatalog() {
  return {
    reserveStock: (request: ReserveRequest) => reserveStock(request, context(NOW)),
    releaseReservation: (orderId: string) => releaseReservation(orderId, context(NOW)),
  };
}

describe("Postgres products, reservations, and the availability outbox", () => {
  it("inserts the seeded watches and announces each one once", async () => {
    const before = await database.product.count();

    await seedCatalog(database);
    await seedCatalog(database);

    expect(await database.product.count()).toBe(before + SEEDED_CATALOG_SIZE);
    expect(await database.product.count({ where: { id: SEEDED_PRODUCT_ID, availability: "available" } })).toBe(1);
    await expect(getProduct(SEEDED_PRODUCT_ID, products)).resolves.toEqual(seededProduct);
    expect(await database.outboxEvent.count({ where: { type: "product_created" } })).toBe(SEEDED_CATALOG_SIZE);
    expect(await store.events()).toEqual([]);
    const announced = await createdEvent(database, SEEDED_PRODUCT_ID);
    expect(announced?.payload).toMatchObject({
      type: "product_created",
      source: "/services/catalog",
      subject: SEEDED_PRODUCT_ID,
      correlationid: SEEDED_PRODUCT_ID,
      causationid: null,
      data: {
        changed_by: PRODUCT_CREATED_CHANGED_BY,
        product: {
          product_id: SEEDED_PRODUCT_ID,
          version: 1,
          stock: 1,
          description: "Full set, 2021, unworn.",
          price: { amount_minor: 11_500_000, currency: "DKK" },
          watch: { reference: "126610LN", brand: { slug: "rolex" } },
          images: [{ url: seededProduct.thumbnailUrl, is_thumbnail: true }],
        },
      },
    });
    expect(JSON.stringify(announced?.payload)).not.toContain("PRIV-");

    const { orderId, result } = await reserve(seededProduct);
    expect(result.outcome).toBe("reserved");
    expect(await eventsFor(orderId)).toHaveLength(1);
    expect((await store.events()).some((event) => event.type !== "product_availability_changed")).toBe(false);

    await seedCatalog(database);
    expect(await database.outboxEvent.count({ where: { type: "product_created" } })).toBe(SEEDED_CATALOG_SIZE);
    await expect(store.product(SEEDED_PRODUCT_ID)).resolves.toMatchObject({ stock: 0, version: 2, availability: "reserved" });
  });

  it("reads a stored product, including a hidden one", async () => {
    const visible = await insertProduct(watch());
    const hidden = await insertProduct(watch({ brandName: null, model: null, availability: "hidden", thumbnailUrl: null }));

    await expect(getProduct(visible.productId, products)).resolves.toEqual(visible);
    await expect(getProduct(hidden.productId, products)).resolves.toEqual(hidden);
    await expect(database.product.findUnique({ where: { id: visible.productId } })).resolves.toMatchObject({
      visible: true,
      productType: "watch",
      description: "",
    });
    await expect(database.product.findUnique({ where: { id: hidden.productId } })).resolves.toMatchObject({ visible: false });
  });

  it("writes the stock change and one outbox row together when a reserve commits", async () => {
    const product = await insertProduct(watch({ stock: 2 }));

    const { orderId, result } = await reserve(product);

    expect(result.outcome).toBe("reserved");
    const stored = (await store.reservations()).find((reservation) => reservation.orderId === orderId);
    expect(stored).toMatchObject({
      orderId,
      status: "active",
      expiresAt: EXPIRES_AT,
      createdAt: NOW,
      items: [
        {
          productId: product.productId,
          productName: product.name,
          quantity: 1,
          unitPrice: product.price,
          thumbnailUrl: product.thumbnailUrl,
        },
      ],
    });
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 1, version: 2, availability: "reserved" });
    const events = await eventsFor(orderId);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "product_availability_changed",
      subject: product.productId,
      correlationid: orderId,
      causationid: null,
      data: {
        product_id: product.productId,
        version: 2,
        availability: "reserved",
        previous_availability: "available",
        stock: 1,
        reason: "order_reserved",
        order_id: orderId,
      },
    });
  });

  it("leaves stock and the outbox unchanged when the reserve is out of stock", async () => {
    const product = await insertProduct(watch({ stock: 0 }));
    const before = await store.events();

    const result = await reserveStock(
      { orderId: randomUUID(), items: [{ productId: product.productId, quantity: 1 }], expiresAt: EXPIRES_AT },
      context(NOW),
    );

    expect(result).toEqual({ outcome: "out_of_stock", unavailableProductIds: [product.productId] });
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 0, version: 1, availability: "available" });
    expect(await store.events()).toEqual(before);
  });

  it("does not decrement stock when the same order id is reserved again", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const orderId = randomUUID();
    await reserve(product, 1, orderId);

    const again = await reserveStock(
      { orderId, items: [{ productId: product.productId, quantity: 2 }], expiresAt: new Date("2026-11-01T00:00:00.000Z") },
      context(NOW),
    );

    expect(again.outcome).toBe("replayed");
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 1, version: 2, availability: "reserved" });
    expect(await eventsFor(orderId)).toHaveLength(1);
  });

  it("returns the reserved quantity once when an active reservation is released", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const { orderId } = await reserve(product);

    const released = await releaseReservation(orderId, context(new Date("2026-10-14T10:05:00.000Z")));

    expect(released.outcome).toBe("released");
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 2, version: 3, availability: "available" });
    expect((await eventsFor(orderId)).map((event) => event.data.reason)).toEqual(["order_reserved", "order_released"]);
  });

  it("does not add stock when a reservation is released a second time", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const { orderId } = await reserve(product);
    await releaseReservation(orderId, context(NOW));

    const again = await releaseReservation(orderId, context(NOW));

    expect(again.outcome).toBe("already_released");
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 2, version: 3, availability: "available" });
    expect(await eventsFor(orderId)).toHaveLength(2);
  });

  it("does not add stock when a confirmed reservation is released", async () => {
    const product = await insertProduct(watch({ stock: 1 }));
    const orderId = randomUUID();
    await database.reservation.create({
      data: {
        id: randomUUID(),
        orderId,
        status: "confirmed",
        expiresAt: EXPIRES_AT,
        createdAt: NOW,
        items: {
          create: [
            {
              position: 0,
              productId: product.productId,
              productName: product.name,
              quantity: 1,
              unitPriceDkk: BigInt(product.price.amountMinor),
              thumbnailUrl: product.thumbnailUrl,
            },
          ],
        },
      },
    });

    const result = await releaseReservation(orderId, context(NOW));

    expect(result.outcome).toBe("confirmed");
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 1, version: 1, availability: "available" });
    expect(await eventsFor(orderId)).toEqual([]);
  });

  it("updates stock when a product that is already reserved is reserved again", async () => {
    const product = await insertProduct(watch({ availability: "reserved", stock: 2, version: 4 }));
    const { observed, calls } = observeStore();

    const result = await reserveStock(
      { orderId: randomUUID(), items: [{ productId: product.productId, quantity: 1 }], expiresAt: EXPIRES_AT },
      { store: observed, now: () => NOW, newId: randomUUID },
    );

    expect(result.outcome).toBe("reserved");
    await expect(observed.product(product.productId)).resolves.toMatchObject({ stock: 1, version: 5, availability: "reserved" });
    expect(calls.productUpdates).toBe(1);
  });

  it("does not update a product row when the decision leaves stock, version, and availability unchanged", async () => {
    const product = await insertProduct(watch({ stock: 2, availability: "reserved", version: 4 }));
    const orderId = randomUUID();
    await insertActiveReservation(product, orderId);
    const { observed, calls } = observeStore();

    const result = await observed.release(orderId, (snapshot) => {
      const reservation = snapshot.reservation;
      if (!reservation) throw new Error(`Reservation ${orderId} was not locked`);
      return {
        kind: "apply",
        reservation: { ...reservation, status: "released" },
        products: snapshot.products.map((held) => ({ ...held, price: { ...held.price } })),
        events: [
          availabilityEvent({
            id: randomUUID(),
            productId: product.productId,
            orderId,
            time: NOW,
            version: product.version,
            availability: product.availability,
            previousAvailability: product.availability,
            stock: product.stock,
            reason: "order_released",
            causationId: null,
          }),
        ],
      };
    });

    expect(result.outcome).toBe("released");
    expect(calls.productUpdates).toBe(0);
    await expect(observed.product(product.productId)).resolves.toMatchObject({ stock: 2, version: 4, availability: "reserved" });
  });

  it("commits a release that has no availability events without inserting an outbox row", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const orderId = randomUUID();
    await insertActiveReservation(product, orderId);
    const { observed, calls } = observeStore();

    const result = await observed.release(orderId, (snapshot) => {
      const reservation = snapshot.reservation;
      if (!reservation) throw new Error(`Reservation ${orderId} was not locked`);
      return {
        kind: "apply",
        reservation: { ...reservation, status: "released" },
        products: snapshot.products.map((held) => ({ ...held, price: { ...held.price } })),
        events: [],
      };
    });

    expect(result.outcome).toBe("released");
    expect(calls.outboxInserts).toBe(0);
    expect(await eventsFor(orderId)).toEqual([]);
    expect((await observed.reservations()).find((reservation) => reservation.orderId === orderId)?.status).toBe("released");
  });

  it("releases a reservation that is still active five minutes after expires_at", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const expiresAt = new Date("2020-01-01T00:00:00.000Z");
    const { orderId } = await reserve(product, 1, randomUUID(), expiresAt);

    const released = await releaseDueReservations({
      store,
      now: () => new Date(expiresAt.getTime() + FIVE_MINUTES_MS),
      newId: randomUUID,
    });

    expect(released).toBe(1);
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 2, version: 3, availability: "available" });
    expect((await store.reservations()).find((reservation) => reservation.orderId === orderId)?.status).toBe("released");
  });

  it("writes stock and the outbox when POST /internal/reservations answers 201", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const orderId = randomUUID();
    const baseUrl = await serve(httpCatalog());

    const response = await fetch(`${baseUrl}/internal/reservations`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await serviceToken()}`,
        "content-type": "application/json",
        "idempotency-key": orderId,
      },
      body: JSON.stringify({
        order_id: orderId,
        items: [{ product_id: product.productId, quantity: 1 }],
        expires_at: EXPIRES_AT.toISOString(),
      }),
    });

    expect(response.status).toBe(201);
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 1, version: 2, availability: "reserved" });
    expect(await eventsFor(orderId)).toHaveLength(1);
  });

  it("leaves stock and the outbox unchanged when POST /internal/reservations answers 409", async () => {
    const product = await insertProduct(watch({ stock: 0 }));
    const before = await store.events();
    const orderId = randomUUID();
    const baseUrl = await serve(httpCatalog());

    const response = await fetch(`${baseUrl}/internal/reservations`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await serviceToken()}`,
        "content-type": "application/json",
        "idempotency-key": orderId,
      },
      body: JSON.stringify({
        order_id: orderId,
        items: [{ product_id: product.productId, quantity: 1 }],
        expires_at: EXPIRES_AT.toISOString(),
      }),
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ unavailable_product_ids: [product.productId] });
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 0, version: 1, availability: "available" });
    expect(await store.events()).toEqual(before);
  });

  it("returns the stock when DELETE /internal/reservations answers 204", async () => {
    const product = await insertProduct(watch({ stock: 2 }));
    const { orderId } = await reserve(product);
    const baseUrl = await serve(httpCatalog());

    const response = await fetch(`${baseUrl}/internal/reservations/${orderId}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${await serviceToken()}` },
    });

    expect(response.status).toBe(204);
    await expect(store.product(product.productId)).resolves.toMatchObject({ stock: 2, version: 3, availability: "available" });
  });
});

async function createdEvent(database: Database, productId: string) {
  const rows = await database.outboxEvent.findMany({ where: { type: "product_created" } });
  return rows.find((row) => {
    const payload = row.payload as { data?: { product?: { product_id?: string } } };
    return payload.data?.product?.product_id === productId;
  });
}
