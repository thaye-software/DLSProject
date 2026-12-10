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
| `NEXT_PUBLIC_BASE_URL` | build time | Public site URL for canonical URLs, sitemap, robots and email-confirmation redirects (default `http://localhost:3100`). Google sign-in uses the request's origin instead and falls back to this |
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

## Sign-in

All sign-in goes straight to Supabase Auth, which issues the JWT the gateway checks. There are two ways to sign in:

- **Email and password** (`/login`, `/signup`): `signInWithPassword` / `signUp` in `src/app/login/actions.ts` and `src/app/signup/actions.ts`. A new account confirms its email first.
- **Continue with Google** (on `/login` and `/signup`): the `signInWithGoogle` server action calls `supabase.auth.signInWithOAuth({ provider: "google" })`. Supabase is the OAuth client and runs the PKCE authorization-code flow with Google, then sends the browser back to `/auth/confirm?code=…&next=…` on the same origin. Supabase creates the account on the first Google sign-in, so login and signup use the same button. One-time setup in Google Cloud and Supabase: [`../README.md`](../README.md#sign-in-with-google-one-time-per-supabase-project).

`/auth/confirm` (`src/app/auth/confirm/route.ts`) is the callback for Google and for email links. It exchanges `?code=` (or verifies `?token_hash=`) for a session, then `landingAfterSignIn` (`src/lib/afterSignIn.ts`) checks the profile. A user without a username goes to `/welcome?redirect=<next>` first; a Google account never brings one, so every new Google user picks one there. On failure it goes back to `/login?error=<code>`:

| Code | When | The login form shows |
| --- | --- | --- |
| `oauth_cancelled` | The user cancelled at Google (`error=access_denied`) | "Google sign-in was cancelled." |
| `oauth_unavailable` | Supabase could not start the flow (for example, the provider is off) | "Google sign-in isn't available right now…" |
| `auth_failed` | Anything else: bad or expired code or link, other provider errors | "Sign-in didn't complete, or the link has expired…" |

Only these fixed texts are shown, never Supabase's `error_description`. Every redirect target taken from a URL or form (`redirect`, `next`) goes through `safePath` (`src/lib/safeRedirect.ts`). It must be a local path starting with a single `/`, with no backslash or whitespace; anything else becomes `/`, so the site never redirects to another origin.

## How it talks to the gateway

Server components and actions call `gatewayFetch` (`src/lib/gateway.ts`), which adds the Supabase access token as a Bearer header and turns problem+json errors into `GatewayError`. The browser never calls the gateway directly; it only talks to Supabase (auth, chat), Stripe and PostHog.

## Not available yet

Pages for services without a gateway route show a "not available yet" notice.
