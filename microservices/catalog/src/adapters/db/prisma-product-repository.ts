import type { Prisma } from "../../generated/prisma/client.js";
import type { ProductRepository } from "../../application/ports/product-repository.js";
import { AVAILABILITIES, type Availability, type Product } from "../../domain/product.js";
import type { StoredProduct } from "../../domain/product-snapshot.js";
import { enumMember } from "./enum-member.js";
import type { Database } from "./prisma.js";

const storedProductInclude = {
  watch: { include: { brand: true } },
  images: { orderBy: { position: "asc" as const } },
} satisfies Prisma.ProductInclude;

type StoredProductRow = Prisma.ProductGetPayload<{ include: typeof storedProductInclude }>;

export type ProductRow = {
  id: string;
  name: string;
  slug: string;
  brandName: string | null;
  model: string | null;
  priceDkk: bigint;
  stock: number;
  availability: string;
  thumbnailUrl: string | null;
  version: number;
  productType: string;
  description: string;
  visible: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export function productData(product: Product): ProductRow {
  const writtenAt = new Date();
  return {
    id: product.productId,
    name: product.name,
    slug: product.slug,
    brandName: product.brandName,
    model: product.model,
    priceDkk: BigInt(product.price.amountMinor),
    stock: product.stock,
    availability: product.availability,
    thumbnailUrl: product.thumbnailUrl,
    version: product.version,
    productType: "watch",
    description: "",
    visible: product.availability !== "hidden",
    createdAt: writtenAt,
    updatedAt: writtenAt,
  };
}

export function toProduct(row: ProductRow): Product {
  return {
    productId: row.id,
    name: row.name,
    slug: row.slug,
    brandName: row.brandName,
    model: row.model,
    price: { amountMinor: Number(row.priceDkk), currency: "DKK" },
    availability: availability(row.availability),
    thumbnailUrl: row.thumbnailUrl,
    stock: row.stock,
    version: row.version,
  };
}

export class PrismaProductRepository implements ProductRepository {
  constructor(private readonly database: Database) {}

  async findById(productId: string): Promise<Product | null> {
    const row = await this.database.product.findUnique({ where: { id: productId } });
    return row ? toProduct(row) : null;
  }

  async findStoredById(productId: string): Promise<StoredProduct | null> {
    const row = await this.database.product.findUnique({ where: { id: productId }, include: storedProductInclude });
    return row ? toStoredProduct(row) : null;
  }
}

function toStoredProduct(row: StoredProductRow): StoredProduct {
  return {
    productId: row.id,
    name: row.name,
    slug: row.slug,
    brandName: row.brandName,
    model: row.model,
    price: { amountMinor: Number(row.priceDkk), currency: "DKK" },
    availability: availability(row.availability),
    thumbnailUrl: row.thumbnailUrl,
    stock: row.stock,
    version: row.version,
    productType: row.productType,
    description: row.description,
    visible: row.visible,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    watch: row.watch
      ? {
          watchId: row.watch.id,
          brand: { brandId: row.watch.brand.id, name: row.watch.brand.name, slug: row.watch.brand.slug },
          model: row.watch.model,
          slug: row.watch.slug,
          reference: row.watch.reference,
          year: row.watch.year,
          condition: row.watch.condition,
          sizeMm: row.watch.sizeMm,
          movement: row.watch.movement,
          glassType: row.watch.glassType,
          limited: row.watch.limited,
          box: row.watch.box,
          papers: row.watch.papers,
          braceletType: row.watch.braceletType,
          braceletColor: row.watch.braceletColor,
          dialColor: row.watch.dialColor,
          serialNumber: row.watch.serialNumber,
          internalId: row.watch.internalId,
        }
      : null,
    images: row.images.map((image) => ({
      imageId: image.id,
      url: image.url,
      isThumbnail: image.isThumbnail,
    })),
  };
}

function availability(value: string): Availability {
  return enumMember(AVAILABILITIES, value, "availability");
}
