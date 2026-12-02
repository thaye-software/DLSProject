import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The Stripe, Resend and Supabase keys, locally. In CI they are already in the environment.
const ENV_FILE = fileURLToPath(new URL(".env", import.meta.url));
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

// Paying goes through Stripe and back, so a journey takes longer than against an in-process fake.
const JOURNEY_TIMEOUT_MS = 90_000;

export default defineConfig({
  test: {
    include: ["test/journeys/**/*.test.ts"],
    globalSetup: ["test/support/wait-for-stack.ts"],
    setupFiles: ["test/support/remove-supabase-users.ts"],
    testTimeout: JOURNEY_TIMEOUT_MS,
    hookTimeout: JOURNEY_TIMEOUT_MS,
  },
});
