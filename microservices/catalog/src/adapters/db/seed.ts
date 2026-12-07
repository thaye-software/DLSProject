import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PRODUCT_CREATED_CHANGED_BY, productCreatedEvent } from "../../domain/product-created-event.js";
import type { Product } from "../../domain/product.js";
import { PrismaProductRepository, productData, type ProductRow } from "./prisma-product-repository.js";
import type { Database } from "./prisma.js";

// The product id Orders' local fixtures already reserve, so one local order has something to hold.
export const SEEDED_PRODUCT_ID = "8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55";
const ROLEX_BRAND_ID = "5e7d9a10-3c2b-4f1e-9d8c-7b6a5f4e3d2c";
const OMEGA_BRAND_ID = "a11a1111-1111-4111-8111-111111111111";
const TAG_HEUER_BRAND_ID = "a22a2222-2222-4222-8222-222222222222";
const PATEK_BRAND_ID = "a33a3333-3333-4333-8333-333333333333";
const AUDEMARS_BRAND_ID = "a44a4444-4444-4444-8444-444444444444";
const FIXTURE_WATCH_ID = "c0a8f1e2-1b3c-4d5e-8f90-a1b2c3d4e5f6";
const FIXTURE_IMAGE_ID = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const FIXTURE_DESCRIPTION = "Full set, 2021, unworn.";
const WRITTEN_AT = new Date("2026-09-01T10:00:00.000Z");
const PLACEHOLDER_THUMBNAIL_URL = "https://cdn.example.com/products/126610ln-1.jpg";
const FIXTURE_THUMBNAIL_URL = "https://images.unsplash.com/photo-1547996160-81dfa63595aa?auto=format&fit=crop&w=1200&q=80";

const SUBMARINER_IMAGE =
  "https://images.unsplash.com/photo-1587925358603-c2eea5305bbc?fm=jpg&ixid=M3wxMjA3fDB8MHxzZWFyY2h8Mnx8d3Jpc3R3YXRjaHxlbnwwfHwwfHx8MA%3D%3D&ixlib=rb-4.1.0&q=60&w=3000";
const SPEEDMASTER_IMAGE =
  "https://images.unsplash.com/photo-1689287428096-7e1dcc705a5c?fm=jpg&ixid=M3wxMjA3fDB8MHxzZWFyY2h8MTh8fHdyaXN0d2F0Y2h8ZW58MHx8MHx8fDA%3D&ixlib=rb-4.1.0&q=60&w=3000";
const MONACO_IMAGE =
  "https://images.unsplash.com/photo-1604242692760-2f7b0c26856d?fm=jpg&ixid=M3wxMjA3fDB8MHxzZWFyY2h8MTB8fGx1eHVyeSUyMHdhdGNofGVufDB8fDB8fHww&ixlib=rb-4.1.0&q=60&w=3000";
const NAUTILUS_IMAGE =
  "https://images.unsplash.com/photo-1670404160620-a3a86428560e?fm=jpg&ixid=M3wxMjA3fDB8MHxzZWFyY2h8M3x8bHV4dXJ5JTIwd2F0Y2h8ZW58MHx8MHx8fDA%3D&ixlib=rb-4.1.0&q=60&w=3000";
const ROYAL_OAK_IMAGE =
  "https://images.unsplash.com/photo-1508962914676-134849a727f0?fm=jpg&ixid=M3wxMjA3fDB8MHxwcm9maWxlLWxpa2VkfDE3fHx8ZW58MHx8fHx8&ixlib=rb-4.0.3&q=60&w=3000";
const ROYAL_OAK_EXTRA_IMAGE =
  "https://images.unsplash.com/photo-1633451238208-11c8e6c1fed4?fm=jpg&ixid=M3wxMjA3fDB8MHxwcm9maWxlLWxpa2VkfDEwfHx8ZW58MHx8fHx8&ixlib=rb-4.0.3&q=60&w=3000";

type SeedBrand = { id: string; name: string; slug: string };

type SeedImage = { id: string; url: string; isThumbnail: boolean; position: number };

type SeedWatch = {
  product: Product;
  description: string;
  brand: SeedBrand;
  watchId: string;
  reference: string;
  year: number;
  condition: number;
  sizeMm: number;
  movement: string;
  glassType: string;
  limited: boolean;
  box: boolean;
  papers: boolean;
  braceletType: string;
  braceletColor: string;
  dialColor: string;
  serialNumber: string;
  internalId: string;
  images: SeedImage[];
};

export const seededProduct: Product = {
  productId: SEEDED_PRODUCT_ID,
  name: "Rolex Submariner Date 126610LN",
  slug: "rolex-submariner-date-126610ln",
  brandName: "Rolex",
  model: "Submariner Date",
  price: { amountMinor: 11_500_000, currency: "DKK" },
  availability: "available",
  thumbnailUrl: FIXTURE_THUMBNAIL_URL,
  stock: 1,
  version: 1,
};

// The 126610LN row is the Orders fixture. The other five are the watches from
// monolith/limited-watches/src/database/seed.ts. Prices there are already øre.
const catalogSeed: SeedWatch[] = [
  {
    product: seededProduct,
    description: FIXTURE_DESCRIPTION,
    brand: { id: ROLEX_BRAND_ID, name: "Rolex", slug: "rolex" },
    watchId: FIXTURE_WATCH_ID,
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
    images: [{ id: FIXTURE_IMAGE_ID, url: FIXTURE_THUMBNAIL_URL, isThumbnail: true, position: 0 }],
  },
  watchFromOriginal({
    productId: "b1111111-1111-4111-8111-111111111111",
    watchId: "c1111111-1111-4111-8111-111111111111",
    brand: { id: ROLEX_BRAND_ID, name: "Rolex", slug: "rolex" },
    name: "Submariner",
    slug: "rolex-submariner",
    model: "Submariner",
    reference: "124060",
    priceDkk: 9_500_000,
    stock: 15,
    description: "The iconic diver's watch, crafted in Oystersteel.",
    year: 2023,
    sizeMm: 41,
    movement: "Automatic",
    glassType: "Sapphire",
    box: true,
    papers: true,
    condition: 9,
    braceletType: "Oystersteel",
    braceletColor: "Silver",
    dialColor: "Black",
    serialNumber: "SN123456",
    images: [SUBMARINER_IMAGE, SUBMARINER_IMAGE],
    imageIds: ["d1111111-1111-4111-8111-111111111101", "d1111111-1111-4111-8111-111111111102"],
  }),
  watchFromOriginal({
    productId: "b2222222-2222-4222-8222-222222222222",
    watchId: "c2222222-2222-4222-8222-222222222222",
    brand: { id: OMEGA_BRAND_ID, name: "Omega", slug: "omega" },
    name: "Speedmaster",
    slug: "omega-speedmaster-professional-moonwatch",
    model: "Speedmaster Professional Moonwatch",
    reference: "310.30.42.50.01.001",
    priceDkk: 6_200_000,
    stock: 23,
    description: "The legendary chronograph that went to the moon.",
    year: 2022,
    sizeMm: 42,
    movement: "Manual winding",
    glassType: "Hesalite",
    box: true,
    papers: true,
    condition: 8,
    braceletType: "Steel",
    braceletColor: "Silver",
    dialColor: "Black",
    serialNumber: "SN654321",
    images: [SPEEDMASTER_IMAGE, SPEEDMASTER_IMAGE],
    imageIds: ["d2222222-2222-4222-8222-222222222201", "d2222222-2222-4222-8222-222222222202"],
  }),
  watchFromOriginal({
    productId: "b3333333-3333-4333-8333-333333333333",
    watchId: "c3333333-3333-4333-8333-333333333333",
    brand: { id: TAG_HEUER_BRAND_ID, name: "Tag Heuer", slug: "tag-heuer" },
    name: "Monaco",
    slug: "tag-heuer-monaco",
    model: "Monaco",
    reference: "CAW211P.FC6356",
    priceDkk: 4_900_000,
    stock: 44,
    description: "Distinctive square case with racing heritage.",
    year: 2021,
    sizeMm: 39,
    movement: "Automatic",
    glassType: "Sapphire",
    box: true,
    papers: false,
    condition: 7,
    braceletType: "Leather",
    braceletColor: "Black",
    dialColor: "Blue",
    serialNumber: "SN789012",
    images: [MONACO_IMAGE, MONACO_IMAGE],
    imageIds: ["d3333333-3333-4333-8333-333333333301", "d3333333-3333-4333-8333-333333333302"],
  }),
  watchFromOriginal({
    productId: "b4444444-4444-4444-8444-444444444444",
    watchId: "c4444444-4444-4444-8444-444444444444",
    brand: { id: PATEK_BRAND_ID, name: "Patek Philippe", slug: "patek-philippe" },
    name: "Nautilus",
    slug: "patek-philippe-nautilus",
    model: "Nautilus",
    reference: "5711/1A-010",
    priceDkk: 28_000_000,
    stock: 23,
    description: "A luxury sports watch with timeless elegance.",
    year: 2020,
    sizeMm: 40,
    movement: "Automatic",
    glassType: "Sapphire",
    box: true,
    papers: true,
    condition: 9,
    braceletType: "Steel",
    braceletColor: "Silver",
    dialColor: "Blue",
    serialNumber: "SN345678",
    images: [NAUTILUS_IMAGE, NAUTILUS_IMAGE],
    imageIds: ["d4444444-4444-4444-8444-444444444401", "d4444444-4444-4444-8444-444444444402"],
  }),
  watchFromOriginal({
    productId: "b5555555-5555-4555-8555-555555555555",
    watchId: "c5555555-5555-4555-8555-555555555555",
    brand: { id: AUDEMARS_BRAND_ID, name: "Audemars Piguet", slug: "audemars-piguet" },
    name: "Royal Oak",
    slug: "audemars-piguet-royal-oak",
    model: "Royal Oak",
    reference: "15500ST.OO.1220ST.01",
    priceDkk: 31_000_000,
    stock: 12,
    description: "Iconic octagonal bezel and refined craftsmanship.",
    year: 2023,
    sizeMm: 41,
    movement: "Automatic",
    glassType: "Sapphire",
    box: true,
    papers: true,
    condition: 10,
    braceletType: "Steel",
    braceletColor: "Silver",
    dialColor: "Blue",
    serialNumber: "SN987654",
    images: [ROYAL_OAK_IMAGE, ROYAL_OAK_IMAGE, ROYAL_OAK_EXTRA_IMAGE],
    imageIds: [
      "d5555555-5555-4555-8555-555555555501",
      "d5555555-5555-4555-8555-555555555502",
      "d5555555-5555-4555-8555-555555555503",
    ],
  }),
];

export const SEEDED_CATALOG_SIZE = catalogSeed.length;

const announcedProduct = z.object({
  data: z.object({
    product: z.object({ product_id: z.string() }),
  }),
});

// Inserts the sample watches. A second run leaves stock, version, and availability alone.
export async function seedCatalog(database: Database): Promise<void> {
  for (const item of catalogSeed) {
    await upsertProduct(database, item);
    await ensureWatch(database, item);
    await ensureImages(database, item);
    await replacePlaceholderImage(database, item);
    await announceCreated(database, item.product.productId);
  }
}

async function upsertProduct(database: Database, item: SeedWatch): Promise<void> {
  const data: ProductRow = productData(item.product);
  await database.product.upsert({
    where: { id: item.product.productId },
    create: { ...data, description: item.description, createdAt: WRITTEN_AT, updatedAt: WRITTEN_AT },
    update: {},
  });

  const storedProduct = await database.product.findUnique({ where: { id: item.product.productId } });
  if (storedProduct?.description === "") {
    await database.product.update({ where: { id: item.product.productId }, data: { description: item.description } });
  }
}

async function ensureBrand(database: Database, brand: SeedBrand): Promise<string> {
  const existing = await database.brand.findFirst({ where: { OR: [{ id: brand.id }, { slug: brand.slug }] } });
  if (existing) return existing.id;
  const created = await database.brand.create({ data: { id: brand.id, name: brand.name, slug: brand.slug } });
  return created.id;
}

async function ensureWatch(database: Database, item: SeedWatch): Promise<void> {
  const existing = await database.watch.findUnique({ where: { productId: item.product.productId } });
  if (existing) return;
  const brandId = await ensureBrand(database, item.brand);
  await database.watch.create({
    data: {
      id: item.watchId,
      productId: item.product.productId,
      brandId,
      model: item.product.model ?? item.brand.name,
      slug: item.product.slug,
      reference: item.reference,
      year: item.year,
      condition: item.condition,
      sizeMm: item.sizeMm,
      movement: item.movement,
      glassType: item.glassType,
      limited: item.limited,
      box: item.box,
      papers: item.papers,
      braceletType: item.braceletType,
      braceletColor: item.braceletColor,
      dialColor: item.dialColor,
      serialNumber: item.serialNumber,
      internalId: item.internalId,
    },
  });
}

async function ensureImages(database: Database, item: SeedWatch): Promise<void> {
  for (const image of item.images) {
    const existing = await database.productImage.findFirst({
      where: { OR: [{ id: image.id }, { productId: item.product.productId, position: image.position }] },
    });
    if (existing) continue;
    await database.productImage.create({
      data: {
        id: image.id,
        productId: item.product.productId,
        url: image.url,
        isThumbnail: image.isThumbnail,
        position: image.position,
      },
    });
  }
}

// The first seed stored a hostname that does not resolve. Replace that URL once and
// publish product_updated so Search picks up the new thumbnail. A later seed leaves it.
async function replacePlaceholderImage(database: Database, item: SeedWatch): Promise<void> {
  const nextUrl = item.product.thumbnailUrl;
  if (!nextUrl) return;
  const productId = item.product.productId;
  const product = await database.product.findUnique({ where: { id: productId } });
  if (!product) return;
  const placeholderImages = await database.productImage.count({ where: { productId, url: PLACEHOLDER_THUMBNAIL_URL } });
  const thumbnailIsPlaceholder = product.thumbnailUrl === PLACEHOLDER_THUMBNAIL_URL;
  if (!thumbnailIsPlaceholder && placeholderImages === 0) return;

  await database.product.update({
    where: { id: productId },
    data: {
      ...(thumbnailIsPlaceholder ? { thumbnailUrl: nextUrl } : {}),
      version: { increment: 1 },
      updatedAt: new Date(),
    },
  });
  if (placeholderImages > 0) {
    await database.productImage.updateMany({
      where: { productId, url: PLACEHOLDER_THUMBNAIL_URL },
      data: { url: nextUrl },
    });
  }
  await announceUpdated(database, productId);
}

async function announceUpdated(database: Database, productId: string): Promise<void> {
  const stored = await new PrismaProductRepository(database).findStoredById(productId);
  if (!stored) return;
  const event = productCreatedEvent({
    id: randomUUID(),
    time: new Date(),
    stored,
    changedBy: PRODUCT_CREATED_CHANGED_BY,
  });
  const updated = { ...event, type: "product_updated" as const };
  await database.outboxEvent.create({ data: { id: updated.id, type: updated.type, payload: updated } });
}

// One product_created per product. A reservation may change version afterwards;
// a later seed must not announce the product again or put stock back.
async function announceCreated(database: Database, productId: string): Promise<void> {
  const stored = await new PrismaProductRepository(database).findStoredById(productId);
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

function watchFromOriginal(source: {
  productId: string;
  watchId: string;
  brand: SeedBrand;
  name: string;
  slug: string;
  model: string;
  reference: string;
  priceDkk: number;
  stock: number;
  description: string;
  year: number;
  sizeMm: number;
  movement: string;
  glassType: string;
  box: boolean;
  papers: boolean;
  condition: number;
  braceletType: string;
  braceletColor: string;
  dialColor: string;
  serialNumber: string;
  images: string[];
  imageIds: string[];
}): SeedWatch {
  const thumbnailUrl = source.images[0] ?? null;
  return {
    product: {
      productId: source.productId,
      name: source.name,
      slug: source.slug,
      brandName: source.brand.name,
      model: source.model,
      price: { amountMinor: source.priceDkk, currency: "DKK" },
      availability: "available",
      thumbnailUrl,
      stock: source.stock,
      version: 1,
    },
    description: source.description,
    brand: source.brand,
    watchId: source.watchId,
    reference: source.reference,
    year: source.year,
    condition: source.condition,
    sizeMm: source.sizeMm,
    movement: source.movement,
    glassType: source.glassType,
    limited: false,
    box: source.box,
    papers: source.papers,
    braceletType: source.braceletType,
    braceletColor: source.braceletColor,
    dialColor: source.dialColor,
    serialNumber: source.serialNumber,
    internalId: "",
    images: source.images.map((url, position) => {
      const id = source.imageIds[position];
      if (!id) throw new Error(`missing image id for ${source.slug} at position ${position}`);
      return { id, url, isThumbnail: position === 0, position };
    }),
  };
}
