import "server-only";
import { GatewayError, gatewayFetch } from "@/lib/gateway";
import { problemMessage } from "@/lib/problemMessage";
import type { Money } from "@/lib/money";

// The shape SEARCH_QUERY asks for (docs/contracts/search.graphql, aliased to snake_case)
export type Availability = "available" | "reserved" | "sold" | "hidden";
export type ProductListing = {
  product_id: string;
  name: string;
  slug: string;
  brand_id: string | null;
  brand_name: string | null;
  brand_slug: string | null;
  model: string | null;
  reference: string | null;
  year: number | null;
  size_mm: number | null;
  condition: number | null;
  limited: boolean | null;
  price: Money;
  availability: Availability;
  thumbnail_url: string | null;
};
export type SearchResults = { items: ProductListing[]; page: number; page_size: number; total: number };

export type SearchFilters = {
  q?: string;
  brand?: string;
  availability?: string;
  minPriceDkk?: number;
  maxPriceDkk?: number;
  page?: number;
  pageSize?: number;
};

const toMinor = (dkk?: number) => (dkk === undefined ? undefined : Math.round(dkk * 100));

// GraphQL variables of SEARCH_QUERY; a single availability is coerced to a list by the server.
export function toSearchQuery(f: SearchFilters): Record<string, string | number | undefined> {
  return {
    q: f.q || undefined,
    brand: f.brand,
    availability: f.availability,
    minPrice: toMinor(f.minPriceDkk),
    maxPrice: toMinor(f.maxPriceDkk),
    page: f.page,
    pageSize: f.pageSize,
  };
}

const SEARCH_QUERY = `query Search($q: String, $brand: String, $availability: [SearchableAvailability!], $minPrice: Float, $maxPrice: Float, $page: Int, $pageSize: Int) {
  search(q: $q, brand: $brand, availability: $availability, minPrice: $minPrice, maxPrice: $maxPrice, page: $page, pageSize: $pageSize) {
    items {
      product_id: productId
      name
      slug
      brand_id: brandId
      brand_name: brandName
      brand_slug: brandSlug
      model
      reference
      year
      size_mm: sizeMm
      condition
      limited
      price { amount_minor: amountMinor currency }
      availability
      thumbnail_url: thumbnailUrl
    }
    page
    page_size: pageSize
    total
  }
}`;

type GraphqlResponse = { data?: { search: SearchResults } | null; errors?: { message: string; extensions?: { code?: string } }[] };

type Params = Record<string, string | string[] | undefined>;

// Parses page searchParams into filters; non-numeric prices/pages are dropped.
export function filtersFromParams(params: Params): SearchFilters {
  const one = (k: string) => (Array.isArray(params[k]) ? params[k][0] : params[k]) || undefined;
  const num = (k: string) => {
    const n = Number(one(k));
    return one(k) !== undefined && Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  return {
    q: one("q"),
    brand: one("brand"),
    availability: one("availability"),
    minPriceDkk: num("minPrice"),
    maxPriceDkk: num("maxPrice"),
    page: num("page"),
  };
}

export async function searchProducts(filters: SearchFilters): Promise<SearchResults> {
  const { data, errors } = await gatewayFetch<GraphqlResponse>("/v1/search/graphql", {
    method: "POST",
    body: { query: SEARCH_QUERY, variables: toSearchQuery(filters) },
    auth: false,
  });
  if (data?.search) return data.search;
  // GraphQL answers 200 with errors; turn them into the same GatewayError the other services give.
  const code = errors?.[0]?.extensions?.code ?? "internal_error";
  const status = code === "validation_error" ? 422 : 500;
  throw new GatewayError(status, {
    type: `https://limitedwatches.dk/problems/${code}`,
    title: code === "validation_error" ? "Invalid request" : "Internal error",
    status,
    detail: errors?.map((e) => e.message).join("; "),
  });
}

export function watchHref(listing: Pick<ProductListing, "product_id" | "slug">): string {
  return `/watches/view/${listing.product_id}/${listing.slug}`;
}

const GENERIC_ERROR = "Watches could not be loaded right now. Please try again later.";

export const searchErrorMessage = (e: unknown) => problemMessage(e, GENERIC_ERROR, "Search failed");
