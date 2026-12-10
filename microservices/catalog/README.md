# Catalog

Owns products, stock and reservations. Orders reserves stock here when a customer checks out, and Catalog moves the stock on Orders' events. Every change in availability is published on `catalog.events` for Search. PostgreSQL through Prisma.

Contracts: `contract.txt` (what Catalog does), `../docs/contracts/openapi.yaml` and `../docs/contracts/asyncapi.yaml`. Open questions: `../../DECISIONS.md`.

## Interface

| Direction | What | Notes |
|---|---|---|
| HTTP in | `GET /v1/products/{product_id}` | Public, no login. `ProductSummary`: id, name, slug, brand, model, price, availability, thumbnail. A hidden product is still `200` with availability `hidden`; `404` if unknown. Used by the gateway, Messaging, Editorial and Auctions. |
| HTTP in | `POST /v1/internal/reservations` | Orders only: service JWT with `iss` orders, `aud` catalog, at most 60 s lifetime, signed with `INTERNAL_JWT_SECRET` (`401` otherwise). `Idempotency-Key` must equal `order_id`. Reserves every line or none: `201` with Catalog's list prices, `409 out_of_stock` with `unavailable_product_ids`, `422` for a bad body or key. A repeat returns the first reservation and does not take stock again. |
| HTTP in | `DELETE /v1/internal/reservations/{order_id}` | Orders only, same JWT. Only for rolling back when Orders reserved and then failed to save the order. Releases an active reservation; `204` also when already released, confirmed or unknown. |
| HTTP in | `GET /health` | `200` when RabbitMQ and PostgreSQL are both up, `503` otherwise. |
| RabbitMQ in | `order_confirmed`, `order_cancelled`, `order_expired`, `order_status_changed` on `order.events` | Queue `catalog.order.events`, dead letters to `catalog.order.events.dlq`. Confirmed marks the reservation confirmed; cancelled and expired put the stock back; a status change to `RETURNED` or `REFUNDED` from a paid status puts it back. Stock moves once per reservation, however many events arrive. |
| Publishes | `product_availability_changed` on `catalog.events` | Through the outbox. Reason `order_reserved`, `order_released` or `order_confirmed`. |

**Availability.** `reserved` while an active reservation holds a unit, `sold` when a confirmed reservation leaves stock at 0, `available` when nothing is held and stock is above 0. Every change adds 1 to the product's `version`, which the event carries so Search can drop stale ones.

**Safety net.** Every 5 seconds Catalog releases reservations still active 5 minutes after their `expires_at`, so stock comes back even when Orders is down. Orders' own expiry runs at `expires_at` and is the normal path.

**Events.** Each handled event runs in one transaction with its CloudEvent id stored in `processed_events`, so a redelivery is skipped. Events to publish go into `outbox`; the relay publishes pending rows every second with publisher confirms, at least once.

Not built yet, see "Not specified yet" in `contract.txt`: admin HTTP to create, update or delete products and brands (so `product_created`, `product_updated`, `product_deleted` and `brand_updated` are never published), favorites and the `user_deleted` consumer, image upload to Supabase Storage, and the Cloud AI provider.

On start Catalog seeds one sample watch (`8d1d4c2a-77a5-4a2f-b0f4-2f3d0e7b9c55`, stock 1), the product Orders' local fixtures reserve. A second start leaves the row as it is.

## Configuration

| Variable | Example | |
|---|---|---|
| `PORT` | `3002` | Orders' `CATALOG_URL` points here |
| `DATABASE_URL` | `postgresql://catalog:catalog@localhost:5434/catalog` | compose `catalog-db` |
| `RABBITMQ_URL` | `amqp://guest:guest@localhost:5672` | |
| `INTERNAL_JWT_SECRET` | random 32+ characters | Shared with Orders |

Copy `.env.example` to `.env`; `.env` is gitignored. Compose sets `DATABASE_URL` and `RABBITMQ_URL` itself.

## Running

```bash
npm install
docker compose up -d catalog-db rabbitmq   # from microservices/
npm run db:deploy    # apply migrations to DATABASE_URL
npm run dev          # tsx watch
npm test             # Vitest; integration tests start Postgres and RabbitMQ via testcontainers
```

## Database

Schema: `prisma/schema.prisma` (`Product`, `Reservation`, `ReservationItem`, `OutboxEvent`, `ProcessedEvent`); the Prisma client is generated into `src/generated/` (gitignored) by `npm run build` / `npm run typecheck`, or `npx prisma generate`.

- `npm run db:migrate -- --name <change>` creates a new migration from schema changes (needs a running database).
- The container runs `prisma migrate deploy` on start.
