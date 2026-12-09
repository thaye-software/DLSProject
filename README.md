# DLS Project

Limited Watches, an online watch shop, migrated from a Next.js monolith to microservices orchestrated by Kubernetes on a single local node.

| Folder | Contents |
|---|---|
| `monolith/limited-watches/` | The original monolith |
| `microservices/` | The services, Docker Compose setup and contracts. **How to run: [`microservices/README.md`](microservices/README.md)** |
| `kubernetes/` | Manifests per service, monitoring (Loki, Promtail, Prometheus, Grafana), the k6 load test and step-by-step guides |
| `.github/workflows/` | CI per service: tests, security scan, image publish to GHCR |
| `docs/adr/` | Architecture decisions |

## Architecture

Frontend → API gateway → services over HTTP. The gateway verifies the Supabase JWT on every protected route and asks Users for the role. Services talk asynchronously over RabbitMQ (one exchange per publisher) and own their datastores. Supabase handles login, Stripe payments, Resend email.

Built so far: gateway, frontend, Orders, Catalog, Search, Messaging, Users, Payment and Notif. Editorial and Auctions are not built yet.

- Service boundaries, sync/async choices and events: [`CLAUDE.md`](CLAUDE.md)
- Domain terms: [`CONTEXT.md`](CONTEXT.md)
- Open decisions: [`DECISIONS.md`](DECISIONS.md)
- API and event contracts: [`microservices/docs/contracts/`](microservices/docs/contracts/README.md)
