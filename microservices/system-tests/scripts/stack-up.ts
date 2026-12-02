import { spawnSync } from "node:child_process";
import { checkSupabaseSigning, readProviderEnv } from "./providers.ts";

const SERVICES = ["gateway", "catalog", "messaging", "notif", "orders", "payment", "search", "users"];

try {
  await checkSupabaseSigning(readProviderEnv(process.env));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const compose = spawnSync(
  "docker",
  [
    "compose", "--project-name", "dls-system-tests", "--profile", "true", "--file", "../docker-compose.yml", "--file", "compose.yml",
    "up", "--build", "--detach", "--wait", "--wait-timeout", "300", ...SERVICES,
  ],
  { stdio: "inherit" },
);
process.exit(compose.status ?? 1);
