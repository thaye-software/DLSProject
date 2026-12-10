import {
  buildSchema,
  execute,
  GraphQLError,
  parse,
  specifiedRules,
  validate,
  type ExecutionResult,
  type ValidationRule,
} from "graphql";
import type { Listing, SearchQuery, SearchResult } from "../../domain/listing.js";
import { searchQuerySchema } from "./search-query.js";
import { logger } from "../../logger.js";

// Kept equal to docs/contracts/search.graphql by test/unit/graphql-route.test.ts.
export const SEARCH_SDL = `"""
Public, via API Gateway: POST /v1/search/graphql. Served from Search's MongoDB read model (cached in Redis), which is
eventually consistent with Catalog. Hidden products are never returned.
"""
type Query {
  """
  One page of listings, best match first. q matches name, brand name and reference, case-insensitive; empty or missing
  returns every listing that matches the filters. Prices are DKK in øre, inclusive. Errors carry extensions.code
  validation_error (bad arguments) or internal_error.
  """
  search(
    q: String
    "Brand slug"
    brand: String
    "Default [available]."
    availability: [SearchableAvailability!]
    minPrice: Float
    maxPrice: Float
    "Default 1."
    page: Int
    "1-100, default 20."
    pageSize: Int
  ): SearchResults!
}

enum SearchableAvailability {
  available
  reserved
  sold
}

enum Availability {
  available
  reserved
  sold
  hidden
}

type SearchResults {
  items: [ProductListing!]!
  page: Int!
  pageSize: Int!
  total: Int!
}

type ProductListing {
  productId: ID!
  name: String!
  slug: String!
  brandId: ID
  brandName: String
  brandSlug: String
  model: String
  reference: String
  year: Int
  sizeMm: Int
  condition: Int
  limited: Boolean
  price: Money!
  availability: Availability!
  thumbnailUrl: String
}

type Money {
  "Whole øre. Float because GraphQL's Int is 32-bit and stops at about 21 million øre."
  amountMinor: Float!
  currency: String!
}
`;

const schema = buildSchema(SEARCH_SDL);

type Context = { search: (query: SearchQuery) => Promise<SearchResult> };

function listingNode(listing: Listing) {
  return { ...listing, price: { amountMinor: listing.priceDkk, currency: "DKK" } };
}

const rootValue = {
  search: async (args: Record<string, unknown>, { search }: Context) => {
    // GraphQL passes an explicit null for an unset nullable variable; treat it as missing so the defaults apply.
    const parsed = searchQuerySchema.safeParse(Object.fromEntries(Object.entries(args).filter(([, value]) => value !== null)));
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
        .join("; ");
      throw new GraphQLError(detail, { extensions: { code: "validation_error" } });
    }
    const result = await search(parsed.data);
    return { items: result.items.map(listingNode), page: parsed.data.page, pageSize: parsed.data.pageSize, total: result.total };
  },
};

// Aliases would let one anonymous request run many uncached searches (a1: search(page: 1) a2: search(page: 2) ...).
// Counting search fields in the document is an upper bound on what runs.
const oneSearchPerRequest: ValidationRule = (context) => {
  let searches = 0;
  return {
    Field(node) {
      if (node.name.value === "search" && ++searches === 2) context.reportError(new GraphQLError("Only one search per request.", { nodes: node }));
    },
  };
};

export async function executeSearchGraphql(
  request: { query: string; variables?: Record<string, unknown>; operationName?: string },
  context: Context,
): Promise<ExecutionResult> {
  let document;
  try {
    document = parse(request.query);
  } catch (error) {
    return { errors: [error as GraphQLError] };
  }
  const invalid = validate(schema, document, [...specifiedRules, oneSearchPerRequest]);
  if (invalid.length) return { errors: invalid };
  const result = await execute({
    schema,
    document,
    rootValue,
    contextValue: context,
    variableValues: request.variables,
    operationName: request.operationName,
  });
  if (!result.errors) return result;
  return { ...result, errors: result.errors.map(maskUnexpected) };
}

// A resolver failure that is not ours (MongoDB down, a bug) is logged and hidden from the client.
function maskUnexpected(error: GraphQLError): GraphQLError {
  if (!error.originalError || error.originalError instanceof GraphQLError) return error;
  logger.error({ err: error.originalError }, "GraphQL search failed");
  return new GraphQLError("The request could not be completed.", { path: error.path, extensions: { code: "internal_error" } });
}
