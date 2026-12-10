import { z } from "zod";
import { SEARCHABLE_AVAILABILITIES, type SearchQuery } from "../../domain/listing.js";

// Arguments of the search query (docs/contracts/search.graphql). GraphQL has checked the types; this checks the ranges
// and fills in the defaults.
const price = z.number().int().min(0).optional();

export const searchQuerySchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    brand: z.string().trim().min(1).optional(),
    availability: z.array(z.enum(SEARCHABLE_AVAILABILITIES)).min(1).default(["available"]),
    minPrice: price,
    maxPrice: price,
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
  })
  .refine((query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice, {
    message: "minPrice must not be above maxPrice",
    path: ["minPrice"],
  })
  .transform(
    (query): SearchQuery => ({
      q: query.q ? query.q : null,
      brand: query.brand ?? null,
      availability: query.availability,
      minPriceDkk: query.minPrice ?? null,
      maxPriceDkk: query.maxPrice ?? null,
      page: query.page,
      pageSize: query.pageSize,
    }),
  );
