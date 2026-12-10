# Limited Watches frontend

Next.js storefront and admin UI. It has no database or payment/email secrets. The server side talks to the API gateway, and `POST /api/watch-description` calls Anthropic with `ANTHROPIC_API_KEY`.

## Environment

Copy `.env.example` to `.env.local` (and to `.env` for Docker Compose).

| Variable | Where | Purpose |
| --- | --- | --- |
| `GATEWAY_URL` | runtime, server only | Gateway base URL (`http://localhost:8000`; `http://gateway:8000` in Compose/Kubernetes) |
| `ANTHROPIC_API_KEY` | runtime, server only | Anthropic key for watch descriptions. Local: `.env.local`. Compose: `.env`. Cluster: `kubernetes-real-providers/providers.env` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | build time | Login and Realtime chat (straight to Supabase) |
| `SUPABASE_URL` | runtime, optional | Server-side Supabase address when it differs from the browser's (local Supabase in Docker: `http://host.docker.internal:55421`) |
| `NEXT_PUBLIC_BASE_URL` | build time | Public site URL for canonical URLs, sitemap, robots and email-confirmation redirects (default `http://localhost:3100`) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | build time | Stripe.js payment confirmation |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | build time | Analytics |

`NEXT_PUBLIC_*` values are baked into the bundle, so in Docker they are build args (Compose reads them from `.env`).

## Run

```
npm install
npm run dev        # http://localhost:3100
npm test
```

Whole stack: `docker compose -f ../docker-compose.yml up -d --build` (frontend on :3100, gateway on :8000).
Kubernetes: CI publishes `ghcr.io/thaye-software/dlsproject-frontend` with the `NEXT_PUBLIC_*` values from the repository's Actions variables (`.github/workflows/frontend.yml`). `kubectl apply -k ../../kubernetes` starts it; open http://localhost:30100.

## How it talks to the gateway

Server components and actions call `gatewayFetch` (`src/lib/gateway.ts`), which adds the Supabase access token as a Bearer header and turns problem+json errors into `GatewayError`. The browser never calls the gateway directly; it only talks to Supabase (auth, chat), Stripe and PostHog.

## Not available yet

Pages for services without a gateway route show a "not available yet" notice. There is no signup link; accounts are created in Supabase.
