import { createTokenVerifier } from "./auth.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { logger } from "./logger.js";
import { CachedUserDirectory, HttpUsersClient } from "./users.js";

const config = loadConfig(process.env);
const verifyToken = createTokenVerifier({
  supabaseUrl: config.supabaseUrl,
  issuer: config.supabaseJwtIssuer,
  jwtSecret: config.supabaseJwtSecret });

const users = new CachedUserDirectory(
  new HttpUsersClient({ baseUrl: config.upstreams.users!, jwtSecret: config.internalJwtSecret }),
  { ttlMs: config.roleCacheTtlMs },
);

createApp({ config, verifyToken, users }).listen(config.port, () => {
  logger.info({ port: config.port, upstreams: Object.keys(config.upstreams) }, "Gateway listening");
});
