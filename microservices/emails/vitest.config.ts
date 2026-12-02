import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

const containerStartupMs = 120_000;

// The provider keys the integration tests need, from .env when the shell does not set them (CI sets them).
const ENV_FILE = new URL(".env", import.meta.url);
const localEnv = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
const providerEnv = Object.fromEntries(
  ["RESEND_API_KEY", "RESEND_FROM_EMAIL"].flatMap((name) => {
    const value = process.env[name] ?? localEnv[name];
    return value ? [[name, value]] : [];
  }),
);

export default defineConfig({
  test: {
    env: { TZ: "UTC", LOG_LEVEL: "silent" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/server.ts"],
    },
    projects: [
      {
        test: {
          name: "unit",
          include: ["test/unit/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "integration",
          include: ["test/integration/**/*.test.ts"],
          env: providerEnv,
          testTimeout: containerStartupMs,
          hookTimeout: containerStartupMs,
        },
      },
    ],
  },
});
