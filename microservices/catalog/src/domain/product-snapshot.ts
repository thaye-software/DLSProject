import type { Availability, Money, Product } from "./product.js";

// Public watch data. serial_number and internal_id are stored on the watch and omitted here.
export type WatchDetails = {
  watch_id: string;
  brand: { brand_id: string; name: string; slug: string };
  model: string;
  slug: string;
  reference: string;
  year: number;
  condition: number;
  size_mm: number | null;
  movement: string | null;
  glass_type: string | null;
  limited: boolean;
  box: boolean;
  papers: boolean;
  bracelet_type: string | null;
  bracelet_color: string | null;
  dial_color: string | null;
};

export type ProductImage = {
  image_id: string;
  url: string;
  is_thumbnail: boolean;
};

// Wire shape of asyncapi ProductSnapshot. No product-level slug: that stays on GET /products/{product_id}.
export type ProductSnapshot = {
  product_id: string;
  version: number;
  product_type: string;
  name: string;
  description: string;
  price: { amount_minor: number; currency: "DKK" };
  stock: number;
  visible: boolean;
  availability: Availability;
  watch: WatchDetails | null;
  images: ProductImage[];
  created_at: string;
  updated_at: string;
};

export type StoredWatch = {
  watchId: string;
  brand: { brandId: string; name: string; slug: string };
  model: string;
  slug: string;
  reference: string;
  year: number;
  condition: number;
  sizeMm: number | null;
  movement: string | null;
  glassType: string | null;
  limited: boolean;
  box: boolean;
  papers: boolean;
  braceletType: string | null;
  braceletColor: string | null;
  dialColor: string | null;
  serialNumber: string;
  internalId: string;
};

export type StoredImage = {
  imageId: string;
  url: string;
  isThumbnail: boolean;
};

// The product row plus brand, watch, and images. slug is for the GET summary only.
export type StoredProduct = {
  productId: string;
  name: string;
  slug: string;
  brandName: string | null;
  model: string | null;
  price: Money;
  availability: Availability;
  thumbnailUrl: string | null;
  stock: number;
  version: number;
  productType: string;
  description: string;
  visible: boolean;
  watch: StoredWatch | null;
  images: StoredImage[];
  createdAt: Date;
  updatedAt: Date;
};

export function productSnapshot(stored: StoredProduct): ProductSnapshot {
  return {
    product_id: stored.productId,
    version: stored.version,
    product_type: stored.productType,
    name: stored.name,
    description: stored.description,
    price: { amount_minor: stored.price.amountMinor, currency: "DKK" },
    stock: stored.stock,
    visible: stored.visible,
    availability: stored.availability,
    watch: stored.watch ? publicWatch(stored.watch) : null,
    images: stored.images.map((image) => ({
      image_id: image.imageId,
      url: image.url,
      is_thumbnail: image.isThumbnail,
    })),
    created_at: stored.createdAt.toISOString(),
    updated_at: stored.updatedAt.toISOString(),
  };
}

export function productForSummary(stored: StoredProduct): Product {
  return {
    productId: stored.productId,
    name: stored.name,
    slug: stored.slug,
    brandName: stored.brandName,
    model: stored.model,
    price: { amountMinor: stored.price.amountMinor, currency: "DKK" },
    availability: stored.availability,
    thumbnailUrl: stored.thumbnailUrl,
    stock: stored.stock,
    version: stored.version,
  };
}

function publicWatch(watch: StoredWatch): WatchDetails {
  return {
    watch_id: watch.watchId,
    brand: { brand_id: watch.brand.brandId, name: watch.brand.name, slug: watch.brand.slug },
    model: watch.model,
    slug: watch.slug,
    reference: watch.reference,
    year: watch.year,
    condition: watch.condition,
    size_mm: watch.sizeMm,
    movement: watch.movement,
    glass_type: watch.glassType,
    limited: watch.limited,
    box: watch.box,
    papers: watch.papers,
    bracelet_type: watch.braceletType,
    bracelet_color: watch.braceletColor,
    dial_color: watch.dialColor,
  };
}
