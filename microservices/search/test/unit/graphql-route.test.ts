import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { AppDependencies } from "../../src/adapters/http/app.js";
import { SEARCH_SDL } from "../../src/adapters/http/graphql.js";
import { logger } from "../../src/logger.js";
import { contractSchema } from "../support/contract.js";
import { serve } from "../support/serve.js";
import { listing } from "../fixtures/products.js";

const FIELDS = `items { productId name slug brandId brandName brandSlug model reference year sizeMm condition limited price { amountMinor currency } availability thumbnailUrl } page pageSize total`;

async function post(body: unknown, dependencies: Partial<AppDependencies> = {}, headers: Record<string, string> = { "content-type": "application/json" }) {
  const baseUrl = await serve(dependencies);
  const response = await fetch(`${baseUrl}/v1/search/graphql`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { response, json: await response.json() };
}

const searchWith = (args: string, dependencies: Partial<AppDependencies> = {}) => post({ query: `{ search${args} { total } }` }, dependencies);

describe("POST /v1/search/graphql", () => {
  it("keeps docs/contracts/search.graphql equal to the served schema", () => {
    expect(readFileSync(new URL("../../../docs/contracts/search.graphql", import.meta.url), "utf8")).toBe(SEARCH_SDL);
  });

  it("answers 200 with every listing field, prices above GraphQL's 32-bit Int", async () => {
    const expensive = listing({ productId: "0c5e1f2a-3b4d-4e6f-8a9b-1c2d3e4f5a6b", priceDkk: 5_000_000_000, brandId: null, brandName: null, brandSlug: null, model: null, reference: null, year: null, sizeMm: null, condition: null, limited: null, thumbnailUrl: null });
    const search = vi.fn(async () => ({ items: [listing(), expensive], total: 2 }));

    const { response, json } = await post({ query: `query Find($q: String) { search(q: $q) { ${FIELDS} } }`, variables: { q: "rolex" }, operationName: "Find" }, { search });

    expect(response.status).toBe(200);
    expect(json.errors).toBeUndefined();
    expect(json.data.search).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(json.data.search.items[0]).toEqual({
      productId: "8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55",
      name: "Rolex Submariner Date 126610LN",
      slug: "rolex-submariner-date-126610ln",
      brandId: "5e0c7a1b-3f2d-4c6e-9b8a-1d2e3f4a5b6c",
      brandName: "Rolex",
      brandSlug: "rolex",
      model: "Submariner Date",
      reference: "126610LN",
      year: 2023,
      sizeMm: 41,
      condition: 1,
      limited: false,
      price: { amountMinor: 11_500_000, currency: "DKK" },
      availability: "available",
      thumbnailUrl: "https://cdn.example.com/products/126610ln-1.jpg",
    });
    expect(json.data.search.items[1]).toMatchObject({ brandId: null, thumbnailUrl: null, price: { amountMinor: 5_000_000_000, currency: "DKK" } });
  });

  it.each([
    { name: "no arguments → defaults", args: "", expected: { q: null, brand: null, availability: ["available"], minPriceDkk: null, maxPriceDkk: null, page: 1, pageSize: 20 } },
    { name: "q trimmed", args: `(q: " rolex ")`, expected: { q: "rolex" } },
    { name: "an empty q means no text filter", args: `(q: "")`, expected: { q: null } },
    { name: "brand slug", args: `(brand: "rolex")`, expected: { brand: "rolex" } },
    { name: "one availability", args: "(availability: sold)", expected: { availability: ["sold"] } },
    { name: "several availabilities", args: "(availability: [available, reserved])", expected: { availability: ["available", "reserved"] } },
    { name: "price range in øre", args: "(minPrice: 100, maxPrice: 200)", expected: { minPriceDkk: 100, maxPriceDkk: 200 } },
    { name: "minPrice = maxPrice (boundary)", args: "(minPrice: 150, maxPrice: 150)", expected: { minPriceDkk: 150, maxPriceDkk: 150 } },
    { name: "page and pageSize 100 (boundary)", args: "(page: 3, pageSize: 100)", expected: { page: 3, pageSize: 100 } },
    { name: "a 200 character q (boundary)", args: `(q: "${"a".repeat(200)}")`, expected: { q: "a".repeat(200) } },
    { name: "explicit nulls → defaults", args: "(q: null, availability: null, page: null)", expected: { q: null, availability: ["available"], page: 1 } },
  ])("passes $name to the search", async ({ args, expected }) => {
    const search = vi.fn(async () => ({ items: [], total: 0 }));

    const { response } = await searchWith(args, { search });

    expect(response.status).toBe(200);
    expect(search).toHaveBeenCalledWith(expect.objectContaining(expected));
  });

  it("treats unset nullable variables as missing", async () => {
    const search = vi.fn(async () => ({ items: [], total: 0 }));

    await post({ query: "query ($page: Int, $availability: [SearchableAvailability!]) { search(page: $page, availability: $availability) { total } }", variables: { page: null, availability: null } }, { search });

    expect(search).toHaveBeenCalledWith(expect.objectContaining({ page: 1, availability: ["available"] }));
  });

  it.each([
    { name: "an empty availability list", args: "(availability: [])" },
    { name: "minPrice above maxPrice", args: "(minPrice: 200, maxPrice: 100)" },
    { name: "a negative price", args: "(minPrice: -1)" },
    { name: "a fractional price", args: "(maxPrice: 1.5)" },
    { name: "page 0", args: "(page: 0)" },
    { name: "pageSize 101", args: "(pageSize: 101)" },
    { name: "pageSize 0", args: "(pageSize: 0)" },
    { name: "a 201 character q", args: `(q: "${"a".repeat(201)}")` },
  ])("answers validation_error for $name without searching", async ({ args }) => {
    const search = vi.fn();

    const { response, json } = await searchWith(args, { search });

    expect(response.status).toBe(200);
    expect(json.data).toBeNull();
    expect(json.errors[0].extensions.code).toBe("validation_error");
    expect(search).not.toHaveBeenCalled();
  });

  it.each([
    { name: "hidden availability", args: "(availability: hidden)" },
    { name: "an unknown availability", args: "(availability: lost)" },
    { name: "a text page", args: `(page: "two")` },
    { name: "an unknown argument", args: `(color: "red")` },
  ])("answers 400 for $name without searching", async ({ args }) => {
    const search = vi.fn();

    const { response, json } = await searchWith(args, { search });

    expect(response.status).toBe(400);
    expect(json.data).toBeUndefined();
    expect(json.errors.length).toBeGreaterThan(0);
    expect(search).not.toHaveBeenCalled();
  });

  it.each([
    { name: "two aliased searches", query: "{ a: search(page: 1) { total } b: search(page: 2) { total } }" },
    { name: "a search repeated through fragments", query: "{ ...A ...B } fragment A on Query { a: search(page: 1) { total } } fragment B on Query { b: search(page: 2) { total } }" },
  ])("answers 400 for $name without searching", async ({ query }) => {
    const search = vi.fn();

    const { response, json } = await post({ query }, { search });

    expect(response.status).toBe(400);
    expect(json.errors[0].message).toBe("Only one search per request.");
    expect(search).not.toHaveBeenCalled();
  });

  it("allows the same search field reached through one fragment", async () => {
    const search = vi.fn(async () => ({ items: [], total: 0 }));

    const { response } = await post({ query: "{ ...A } fragment A on Query { search { total } }" }, { search });

    expect(response.status).toBe(200);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it("answers 500 and hides a MongoDB failure behind internal_error", async () => {
    const log = vi.spyOn(logger, "error");

    const { response, json } = await searchWith("", {
      search: async () => {
        throw new Error("mongo down at mongodb://secret-host");
      },
    });

    expect(response.status).toBe(500);
    expect(json.data).toBeNull();
    expect(json.errors).toEqual([expect.objectContaining({ message: "The request could not be completed.", extensions: { code: "internal_error" } })]);
    expect(JSON.stringify(json)).not.toContain("secret-host");
    expect(log).toHaveBeenCalled();
  });

  it.each([
    { name: "no query", body: { variables: {} } },
    { name: "a non-string query", body: { query: 1 } },
    { name: "variables that are not an object", body: { query: "{ search { total } }", variables: [1] } },
    { name: "a non-string operationName", body: { query: "{ search { total } }", operationName: 1 } },
    { name: "malformed JSON", body: "{ not json" },
  ])("answers 400 problem+json for $name", async ({ body }) => {
    const { response, json } = await post(body);

    expect(response.status).toBe(400);
    const validate = contractSchema("Problem");
    expect(validate(json), JSON.stringify(validate.errors)).toBe(true);
  });

  it("does not parse a form post", async () => {
    const search = vi.fn();

    const { response } = await post("query={search{total}}", { search }, { "content-type": "application/x-www-form-urlencoded" });

    expect(response.status).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it("no longer serves GET /v1/search", async () => {
    const baseUrl = await serve();

    expect((await fetch(`${baseUrl}/v1/search?q=rolex`)).status).toBe(404);
  });
});

describe("GET /health", () => {
  async function get(path: string, dependencies: Partial<AppDependencies> = {}) {
    const baseUrl = await serve(dependencies);
    const response = await fetch(`${baseUrl}${path}`);
    return { response, json: await response.json() };
  }

  it("answers 200 when the broker and MongoDB are up", async () => {
    const { response, json } = await get("/health");

    expect(response.status).toBe(200);
    expect(json).toEqual({ status: "ok" });
  });

  it.each([
    { name: "broker down", broker: false, database: true, code: "broker_unavailable" },
    { name: "MongoDB down", broker: true, database: false, code: "database_unavailable" },
  ])("answers 503 when $name", async ({ broker, database, code }) => {
    const { response, json } = await get("/health", { isBrokerConnected: () => broker, isDatabaseReachable: async () => database });

    expect(response.status).toBe(503);
    expect(json.type).toBe(`https://limitedwatches.dk/problems/${code}`);
  });
});
