# Microservices

Node/TypeScript services, one folder each with a `Dockerfile`, a `README.md` (interface, env) and a `.env.example`. Contracts: [`docs/contracts/`](docs/contracts/README.md).

| Service | Folder | Store | Compose port | k8s NodePort |
|---|---|---|---|---|
| Frontend | `frontend/` | none | 3100 | 30100 |
| Gateway | `gateway/` | none | 8000 | 30080 |
| Orders | `orders/` | Postgres | 3000 | 30000 |
| Catalog | `catalog/` | Postgres | 3002 | 30002 |
| Search | `search/` | MongoDB + Redis | 3003 | 30003 |
| Messaging | `messaging/` | MongoDB | 3004 | 30004 |
| Users | `users/` | Postgres | 3005 | 30005 |
| Payment | `payments/` | none | 3006 | 30006 |
| Notif | `emails/` | none | 3007 | 30007 |
| RabbitMQ | | | 5672, UI 15672 | UI 31672 |

Every service answers `GET /health` with `{"status":"ok"}`.

Commands are the same on macOS and Windows unless shown twice. On Windows, the Terminal app opens PowerShell (the prompt starts with `PS`). On macOS, use Terminal (zsh).

## Docker Compose

Builds the images locally. Needs Docker with Compose 2.20+. From `microservices/`, create the `.env` files (existing ones are kept):

macOS:

```bash
cp -n .env.example .env
for s in orders catalog payments emails search messaging users gateway frontend; do cp -n $s/.env.example $s/.env; done
```

Windows:

```powershell
if (-not (Test-Path .env)) { cp .env.example .env }
foreach ($s in 'orders','catalog','payments','emails','search','messaging','users','gateway','frontend') { if (-not (Test-Path $s/.env)) { cp $s/.env.example $s/.env } }
```

Then edit them:

- Run without external accounts: `PAYMENT_PROVIDER=fake` (payments), `MAILER=fake` (emails), `IDENTITY_PROVIDER=fake` (users). The gateway always needs a real `SUPABASE_URL`, so without one nothing that needs a login works.
- `INTERNAL_JWT_SECRET`: the same value of 32+ characters in orders, catalog, payments, users and gateway.
- `SUPABASE_WEBHOOK_SECRET` (users): 32+ characters.
- `frontend/.env`: the `NEXT_PUBLIC_*` values are baked into the image, so run `docker compose up --build` after changing them.

```bash
docker compose up --build -d
docker compose ps
```

All services should be `healthy`. Stop with `docker compose down`, and add `-v` to wipe the databases.

Windows only: `scripts/start-stack.ps1` starts Docker Desktop, creates the missing `.env` files for orders, payments, emails and catalog in fake mode, starts the stack and waits for health. Add `-Rebuild` after code changes.

To skip a service and its database, set its `START_*` to `false` in `.env` (`START_CATALOG`, `START_ORDERS`, `START_PAYMENT`, `START_NOTIF`, `START_SEARCH`, `START_MESSAGING`, `START_USERS`, `START_GATEWAY`). Keep `COMPOSE_PROFILES=true`, or only RabbitMQ starts.

## Sign in with Google (one-time, per Supabase project)

"Continue with Google" on `/login` and `/signup` is brokered by Supabase Auth (how it works: [`frontend/README.md`](frontend/README.md#sign-in)). No code or `.env` change is needed. The project only has to be set up once, by hand, for the dev Supabase project `jnthehekxywelxnpuplb` that Compose, CI and Kubernetes share:

- [ ] **Google Cloud Console → APIs & Services → OAuth consent screen:**
  - [ ] scopes `openid`, `email`, `profile`;
  - [ ] in "Testing" mode only listed test users can sign in, so add every team member and the examiner, or publish the app.
- [ ] **Credentials → Create credentials → OAuth client ID**, type "Web application", Authorized redirect URI `https://jnthehekxywelxnpuplb.supabase.co/auth/v1/callback`.
- [ ] **Supabase → Auth → [Providers](https://supabase.com/dashboard/project/jnthehekxywelxnpuplb/auth/providers) → Google:** enable it and paste the client ID and client secret.
- [ ] **Supabase → Auth → [URL Configuration](https://supabase.com/dashboard/project/jnthehekxywelxnpuplb/auth/url-configuration) → Redirect URLs:** add `http://localhost:3100/**`, `http://127.0.0.1:3100/**` and `http://localhost:30100/**`. Supabase only sends users back to listed URLs; any other address falls back to the Site URL.

The client secret lives only in the Supabase dashboard (and, if the local Supabase CLI is ever used, in the env var `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`). Never put it in git, a `.env.example` file or `kubernetes/**/secret.yaml`.

## Kubernetes (Docker Desktop, single node)

Pulls `ghcr.io/thaye-software/dlsproject-<folder>:latest`, which CI publishes on every push to `dev` or `main`. Nothing is built locally. All services run in fake mode, so no `.env` files or external accounts are needed. `kubectl apply -k kubernetes-real-providers` switches payment to Stripe, users and messaging to Supabase (notif keeps the fake mailer), and gives the gateway Supabase's legacy JWT secret ([`kubernetes/setupguide.md`](../kubernetes/setupguide.md#real-stripe-and-supabase)).

- First install (Windows): [`kubernetes/softwareToInstall.md`](../kubernetes/softwareToInstall.md). On macOS, turn on Kubernetes in Docker Desktop; it installs `kubectl`.
- Step-by-step walkthrough with expected output: [`kubernetes/setupguide.md`](../kubernetes/setupguide.md).
- Autoscaling: every app Deployment has an HPA on CPU and memory, applied with the rest. Numbers and tuning: [`kubernetes/autoscalingguide.md`](../kubernetes/autoscalingguide.md).

Once per machine, give the gateway the dev Supabase project's JWT secret (`SUPABASE_JWT_SECRET` from the team's secrets). The project still signs logins with it, so without it every login gets a 401. It is a real secret and never goes into git, so it lives in its own Secret outside the kustomization, and `kubectl delete -k kubernetes` leaves it in place ([`kubernetes/setupguide.md`](../kubernetes/setupguide.md#supabase-jwt-secret)):

```bash
kubectl create secret generic gateway-supabase-jwt --from-literal=SUPABASE_JWT_SECRET='<the secret>'
```

Deploy everything, monitoring included, from the repo root:

```bash
kubectl apply -k kubernetes
kubectl get pods -A
```

Or `./kubernetes/start.sh` (Windows: `kubernetes\start.ps1`), which runs the same apply and then prints the URLs, logins and load test commands.

A seed Job adds 14 sample watches with photos and the test admin's profile (`testadmin@example.com`, already admin), so a new cluster has something to browse and an admin to log in with ([`kubernetes/setupguide.md`](../kubernetes/setupguide.md#seed-data)).

[`kubernetes/kustomization.yaml`](../kubernetes/kustomization.yaml) lists every manifest; add new files there. The order does not matter: each app pod waits for its database and RabbitMQ, and pods restart until the services they call answer. The first start takes several minutes while images download.

One service only: `kubectl apply -f kubernetes/<folder>`.

### Deploying new versions

`kubectl apply` only rolls out changes to the manifests. The image is always `:latest`, so after CI publishes a new image the manifest is unchanged, `apply` replaces nothing, and the pods keep the old image. To get the newest image, restart the Deployment: Kubernetes replaces its pods one by one, and `imagePullPolicy: Always` makes each new pod pull the image again.

| What changed | What to do |
|---|---|
| Code only (CI published new images) | Restart the service's Deployment |
| Files in `kubernetes/` | `kubectl apply -k kubernetes`, then restart the Deployments if they also need the newest image |

In Lens: Workloads → Deployments, select one or more services, ⋮ → **Restart**. From a terminal (Lens has one built in):

```bash
kubectl rollout restart deployment/orders
kubectl rollout restart deployment/catalog deployment/frontend deployment/gateway deployment/messaging deployment/notif deployment/orders deployment/payment deployment/search deployment/users
```

- Deleting a pod in Lens also pulls the newest image, but a service at one replica is down until the new pod is ready. Restart the Deployment instead.
- A specific version or a rollback: edit the Deployment in Lens and change `:latest` to a commit SHA (CI tags every image `:latest` and `:<full commit SHA>`). This lives only in the cluster: the next `kubectl apply -k kubernetes` sets it back to `:latest`.
- The frontend's `NEXT_PUBLIC_*` values are baked into its image at build time, from the repository's Actions variables ([`kubernetes/setupguide.md`](../kubernetes/setupguide.md#gateway-and-frontend)). Changing one needs a new frontend workflow run, not only a restart.
- A restart only picks up what CI has pushed. If the service's workflow has not published since the last pull, the pods come back on the same image.

Remove everything, including the stored data: `kubectl delete -k kubernetes`.

Check the stack: on Windows paste [`kubernetes/verifykubernetes.md`](../kubernetes/verifykubernetes.md) into PowerShell (ends with `ALL OK`); on macOS check that `kubectl get pods -A` shows every pod `1/1 Running` and that `curl http://localhost:<NodePort>/health` returns `{"status":"ok"}`.

### Monitoring

Included in `kubectl apply -k kubernetes`. Grafana is at http://localhost:30300 (admin / admin), dashboards in the folder DLS.

- Logs: Promtail reads every pod's stdout and sends it to Loki. Dashboard Service logs. Details and queries: [`kubernetes/monitoringguide.md`](../kubernetes/monitoringguide.md).
- Load test results: k6 pushes them to Prometheus (http://localhost:30090). Dashboard k6 load test.

### Load test (k6)

Virtual customers and admins use the services with realistic pauses. Set how many of each in [`kubernetes/loadtest/settings.env`](../kubernetes/loadtest/settings.env) (`CUSTOMER_VUS`, `ADMIN_VUS`), then from the repo root:

```bash
kubectl delete -k kubernetes/loadtest --ignore-not-found
```

```bash
kubectl apply -k kubernetes/loadtest
```

```bash
kubectl logs -f job/k6-loadtest
```

The run passes with p95 < 500 ms, p99 < 1 s and errors < 1%. What the users do, the dashboard and troubleshooting: [`kubernetes/loadtestguide.md`](../kubernetes/loadtestguide.md).

Resource usage: `kubectl top node`, `kubectl get hpa`.

## Tests

In a service folder: `npm ci`, then `npm run test:unit`. `npm run test:integration` needs Docker (Testcontainers).

### System tests

[`system-tests/`](system-tests) starts every service with docker compose and runs the cross-service journeys against it: checkout, cancellation, fulfilment, account deletion, search and messaging, with their failure paths. Every service pipeline runs them ([`system-tests.yml`](../.github/workflows/system-tests.yml)) in its test stage ([`execute-tests.yml`](../.github/workflows/execute-tests.yml)): typecheck + build first, then unit, integration and system tests in parallel. The image is only published when all of them pass. A change to the system tests alone runs them on their own.

Stop your own compose stack first, because both use the same ports. The system-test stack runs as its own compose project (`dls-system-tests`) with its own volumes. [`system-tests/compose.yml`](system-tests/compose.yml) runs Payment against Stripe in test mode, and Users, Messaging and the gateway against Supabase. Notif uses its fake mailer, because Resend's free plan allows 100 emails a day and every service pipeline runs these tests; the journeys check Notif's "Order confirmation email sent" log instead. Put the keys in `system-tests/.env` (copy [`.env.example`](system-tests/.env.example)); `npm run stack:up` stops with a message naming any key that is missing, and refuses a live Stripe key. The tests pay with Stripe test cards, and their customers use Resend's test inbox addresses (`delivered+<id>@resend.dev`). Stripe cannot reach your machine, so the tests fetch each real Stripe event and post it to Payment's webhook, signed as Stripe signs it. Each customer is a real Supabase user, created with the service role key and signed in with a password, and removed again after its test file. A run signs in about 35 customers, so the project's sign-in rate limit (Authentication, Rate Limits) must allow more than that per 5 minutes. A project still on the legacy JWT secret also needs `SUPABASE_JWT_SECRET`, so the gateway can verify its tokens. In CI the keys come from the repository secrets `STRIPE_SECRET_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_JWT_SECRET`. The Payment integration tests need the Stripe key too, and Notif's Resend adapter test needs `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.

```powershell
cd system-tests; npm ci
```

```powershell
npm run stack:up
```

```powershell
npm test
```

```powershell
npm run stack:down
```

The stack starts the gateway and the seven backend services, not `frontend`. Every request goes through the gateway. Its compose override gives it a test-only legacy HS256 Supabase secret, so the tests sign their own user tokens, and the gateway checks them and asks Users for the role as it does in production. Two events are published by the tests: `payment_complete` / `payment_failed`, because fake Payment has no Stripe webhook, and `product_created`, because Catalog has no product admin yet. Everything after those events is the real services.
