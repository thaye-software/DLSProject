import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";

const required = {
  USERS_URL: "http://users:3005",
  INTERNAL_JWT_SECRET: "gateway-and-users-share-this-32-char-secret",
};
const validEnv = {
  SUPABASE_URL: "https://x.supabase.co",
  ...required,
};

describe("loadConfig", () => {
  it("loads defaults", () => {
    const config = loadConfig(validEnv);
    expect(config.port).toBe(8000);
    expect(config.upstreams).toEqual({ users: "http://users:3005" });
    expect(config.internalJwtSecret).toBe(required.INTERNAL_JWT_SECRET);
    expect(config.roleCacheTtlMs).toBe(30000);
    expect(config.supabaseJwtSecret).toBeNull();
    expect(config.upstreamTimeoutMs).toBe(10000);
    expect(config.corsOrigins).toEqual([]);
  });

  it("reads upstreams", () => {
    const config = loadConfig({ ...validEnv, ORDERS_URL: "http://orders:3000" });
    expect(config.upstreams.orders).toBe("http://orders:3000");
    expect(config.upstreams.users).toBe("http://users:3005");
  });

  it("splits CORS_ORIGINS", () => {
    const config = loadConfig({
      ...validEnv,
      CORS_ORIGINS: "http://localhost:3100, https://limitedwatches.dk",
    });
    expect(config.corsOrigins).toEqual(["http://localhost:3100", "https://limitedwatches.dk"]);
  });

  it("strips trailing slashes from SUPABASE_URL", () => {
    expect(loadConfig({ ...required, SUPABASE_URL: "https://x.supabase.co/" }).supabaseUrl).toBe("https://x.supabase.co");
  });

  it("defaults the JWT issuer to SUPABASE_URL/auth/v1, also when blank", () => {
    expect(loadConfig({ ...required, SUPABASE_URL: "https://x.supabase.co/" }).supabaseJwtIssuer).toBe("https://x.supabase.co/auth/v1");
    expect(loadConfig({ ...required, SUPABASE_URL: "https://x.supabase.co", SUPABASE_JWT_ISSUER: " " }).supabaseJwtIssuer).toBe(
      "https://x.supabase.co/auth/v1",
    );
  });

  it("uses SUPABASE_JWT_ISSUER when set", () => {
    const config = loadConfig({
      ...required,
      SUPABASE_URL: "http://host.docker.internal:55421",
      SUPABASE_JWT_ISSUER: "http://127.0.0.1:55421/auth/v1/",
    });
    expect(config.supabaseUrl).toBe("http://host.docker.internal:55421");
    expect(config.supabaseJwtIssuer).toBe("http://127.0.0.1:55421/auth/v1");
  });

  it("rejects a short SUPABASE_JWT_SECRET", () => {
    expect(() => loadConfig({ ...validEnv, SUPABASE_JWT_SECRET: "0123456789" })).toThrow(/Invalid environment/);
  });

  it("treats an empty or blank SUPABASE_JWT_SECRET as absent", () => {
    expect(loadConfig({ ...validEnv, SUPABASE_JWT_SECRET: "" }).supabaseJwtSecret).toBeNull();
    expect(loadConfig({ ...validEnv, SUPABASE_JWT_SECRET: "  " }).supabaseJwtSecret).toBeNull();
  });

  it("rejects a placeholder SUPABASE_JWT_SECRET", () => {
    expect(() => loadConfig({ ...validEnv, SUPABASE_JWT_SECRET: "replace-with-supabase-jwt-secret" })).toThrow(
      /Invalid environment/,
    );
  });

  it.each(["SUPABASE_URL", "USERS_URL", "INTERNAL_JWT_SECRET"])("rejects a missing %s", (name) => {
    const env: Record<string, string> = { ...validEnv };
    delete env[name];
    expect(() => loadConfig(env)).toThrow(`\n${name}: `);
  });

  it.each([
    { name: "31 characters, one short", secret: "x".repeat(31), valid: false },
    { name: "32 characters, the minimum", secret: "x".repeat(32), valid: true },
  ])("INTERNAL_JWT_SECRET of $name", ({ secret, valid }) => {
    const load = () => loadConfig({ ...validEnv, INTERNAL_JWT_SECRET: secret });
    if (valid) expect(load().internalJwtSecret).toBe(secret);
    else expect(load).toThrow(/Invalid environment/);
  });

  it.each([
    { name: "0 turns the cache off", value: "0", expected: 0 },
    { name: "a custom TTL", value: "5000", expected: 5000 },
  ])("ROLE_CACHE_TTL_MS: $name", ({ value, expected }) => {
    expect(loadConfig({ ...validEnv, ROLE_CACHE_TTL_MS: value }).roleCacheTtlMs).toBe(expected);
  });

  it("rejects a negative ROLE_CACHE_TTL_MS", () => {
    expect(() => loadConfig({ ...validEnv, ROLE_CACHE_TTL_MS: "-1" })).toThrow(/Invalid environment/);
  });
});
