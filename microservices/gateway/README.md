# Gateway

Public HTTP entry point, and the one place that handles request auth. It routes requests to Search, Users, Editorial, Messaging, Catalog, Auctions, Orders, Payment and Notif/Email. The frontend signs up and logs in directly with Supabase Auth. For each protected request the gateway verifies the Supabase JWT, then asks Users (`GET /v1/internal/users/{id}`, cached 30 s) for the role and whether the account is deleted or has no profile yet. A deleted account gets `401 account_deleted`. A user without a profile may only call `POST /v1/users`; other routes with a required login answer `403 profile_required`. If Users can't be reached and nothing is cached, the answer is `503 users_unavailable`. The rules are in `../docs/contracts/README.md` §5.

Every route is under `/v1` (`/v1/orders`, `/v1/users/me`, ...) and is forwarded with its path unchanged. An unversioned path such as `/orders` gets `404`. Only `/health` and the webhooks (`/webhooks/stripe`, `/webhooks/supabase/email-confirmed`) have no version.

Design: `../../docs/superpowers/specs/2026-11-09-api-gateway-frontend-design.md`. Open questions: `../../DECISIONS.md`.

## Configuration

| Variable | Example | |
|---|---|---|
| `PORT` | `8000` | Default 8000 |
| `SUPABASE_URL` | `https://<project>.supabase.co` | Required; trailing slash is removed |
| `SUPABASE_JWT_ISSUER` | `$SUPABASE_URL/auth/v1` | Optional. Exact `iss` to accept, when the gateway reaches Supabase on a different address than tokens name. Local Supabase in Docker: `SUPABASE_URL=http://host.docker.internal:55421`, `SUPABASE_JWT_ISSUER=http://127.0.0.1:55421/auth/v1` |
| `SUPABASE_JWT_SECRET` | unset (default) | Optional, normally leave unset. Enables HS256 verification for a local Supabase on the legacy secret. Anyone who knows it can forge admin tokens, so never set it to a placeholder or a value that is in git |
| `USERS_URL` | `http://users:3005` | Required: the profile routes and the role lookup for every login |
| `INTERNAL_JWT_SECRET` | random 32+ characters | Required. Signs the service JWT for Users (`iss` gateway); the same value as in Users |
| `ROLE_CACHE_TTL_MS` | `30000` | Default 30000. How long a role and deleted state are cached; `0` turns the cache off |
| `ORDERS_URL`, `PAYMENT_URL`, `CATALOG_URL`, `SEARCH_URL`, `MESSAGING_URL`, `NOTIF_URL` | `http://orders:3000` | Upstream per service; unset means the service is not routed |
| `CORS_ORIGINS` | `http://localhost:3100,https://limitedwatches.dk` | Comma-separated |
| `UPSTREAM_TIMEOUT_MS` | `10000` | Default 10000 |

Copy `.env.example` to `.env`; `.env` is gitignored.

Before `docker compose up` (the gateway is in the default compose profile): `cp .env.example .env` and fill in `SUPABASE_URL` and `INTERNAL_JWT_SECRET`, otherwise the gateway container crash-loops. Use `START_GATEWAY=false` to leave it out.

Dev-only risk: the other services still publish host ports in their compose files. Those ports bypass the gateway and trust forged `X-User-*` headers, so they are for local development only and must not be exposed.

## Running

```bash
npm install
npm run dev     # tsx watch
npm test        # Vitest
```
