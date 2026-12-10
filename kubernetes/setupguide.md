# Kubernetes setup

Docker Desktop's single-node cluster. By default every app runs in fake mode, so no Stripe or Resend account is needed, and Supabase is only used for sign-in. To use real Stripe and Supabase, see [Real Stripe and Supabase](#real-stripe-and-supabase). Run the commands in PowerShell from the repo root. First install: [softwareToInstall.md](softwareToInstall.md).

## Start

Open Docker Desktop and wait until Kubernetes is green. The first time only, give the gateway the dev Supabase project's JWT secret ([Supabase JWT secret](#supabase-jwt-secret)). Then:

```powershell
kubectl apply -k kubernetes
```

Or run `kubernetes\start.ps1` (macOS: `./kubernetes/start.sh`): it runs the same apply, then prints the URLs, the logins, the load test commands, and a warning if the Supabase JWT secret is missing.

This applies the services, databases, RabbitMQ, monitoring and autoscaling ([autoscalingguide.md](autoscalingguide.md)). One service: `kubectl apply -f kubernetes/<folder>`. Remove everything, stored data included: `kubectl delete -k kubernetes`.

Each app pod waits for its database and RabbitMQ in an init container. It restarts until the services it calls answer, so the apply order does not matter. CI publishes the images to `ghcr.io/thaye-software/dlsproject-<service folder>:latest` on every push to dev or main, so nothing is built on your PC.

## Check

```powershell
kubectl get pods
curl.exe http://localhost:30080/health
```

Every pod should be Running and ready. A scaled-up service has several pods. The first `mongo:7` download keeps search-db and messaging-db in ContainerCreating for about ten minutes. For the full check, paste [verifykubernetes.md](verifykubernetes.md) into PowerShell. It ends with `ALL OK`.

| What | Where |
|---|---|
| Gateway, frontend | http://localhost:30080, http://localhost:30100 |
| Users | localhost:30005 |
| Grafana, Prometheus | http://localhost:30300, http://localhost:30090 ([monitoringguide.md](monitoringguide.md)) |
| Other services | `kubectl port-forward svc/<name> <port>`: orders 3000, catalog 3002, search 3003, messaging 3004, payment 3006, notif 3007. Each has `/health` |
| RabbitMQ UI | http://localhost:31672, guest / guest |
| Databases | `kubectl port-forward svc/<name>-db <port>`. users-db is also on localhost:30435 |

In Lens, the bottom bar says `docker-desktop (v1.36.1)`. An empty Overview metrics panel is normal, and so is "Node docker-desktop has been rebooted" after a start.

## Image errors

If a pod is ErrImagePull or ImagePullBackOff, run `kubectl describe pod -l app=<name>`.

- "unauthorized" or "denied": the image is still private on GHCR. An owner of thaye-software opens GitHub, thaye-software, Packages, `dlsproject-<service>`, Package settings, and sets the visibility to Public. Then run `kubectl delete pod -l app=<name>`.
- "not found" or "manifest unknown": CI has not published that service yet.

To get the newest image, run `kubectl rollout restart deployment/<name>`. The [microservices README](../microservices/README.md#deploying-new-versions) explains this.

## Gateway and frontend

Both come from GHCR like the other services (`dlsproject-gateway`, `dlsproject-frontend`), so `kubectl apply -k kubernetes` starts them too. Put your Supabase URL in `kubernetes/gateway/secret.yaml` first. Its `INTERNAL_JWT_SECRET` must match the one in `kubernetes/users/secret.yaml`, because the gateway uses it to ask Users for each user's role. It holds placeholders in git, and real values must never be committed.

The frontend image has its `NEXT_PUBLIC_*` values baked in when CI builds it. They come from the repository's Actions variables (Settings, Secrets and variables, Actions, Variables): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` and `NEXT_PUBLIC_BASE_URL` (default `http://localhost:30100`). Use the same Supabase project as the gateway's `SUPABASE_URL`. After changing a variable, run the frontend workflow again.

Without a token, `curl.exe -i http://localhost:30080/orders` returns 401.

### Supabase JWT secret

The dev Supabase project still signs its login tokens with the legacy HS256 secret (its `/auth/v1/.well-known/jwks.json` lists no keys), so the gateway needs that secret to accept a login. Without it every protected route answers 401 and the frontend logs "Could not check the profile after login". The value is `SUPABASE_JWT_SECRET` from the team's secrets (the same as in `kubernetes-real-providers/providers.env`). The repository is public and the secret can mint tokens Supabase accepts, so it never goes into git. Create it once in the cluster:

```powershell
kubectl create secret generic gateway-supabase-jwt --from-literal=SUPABASE_JWT_SECRET='<the secret>'
kubectl rollout restart deployment/gateway
```

It is not part of `kubectl apply -k kubernetes`, so `kubectl delete -k kubernetes` leaves it in place and a recreated cluster uses it again. Only resetting Docker Desktop's Kubernetes removes it. To change it, run `kubectl delete secret gateway-supabase-jwt` and create it again.

The role lives in Users. To make a user admin, run this. The gateway picks it up within 30 seconds:

```powershell
kubectl exec deploy/users-db -- psql -U users -d users -c "update users set role = 'admin' where email = 'user@example.com';"
```

### Test admin for manual testing

A confirmed account in the dev Supabase project (the one in `kubernetes/gateway/secret.yaml`), only for clicking through the cluster by hand:

| Email | Password | Username |
|---|---|---|
| `testadmin@example.com` | `Abcd1234_` | `testadmin` |

Supabase only knows the login. The profile and the admin role live in your cluster's users-db. The seed Job (below) creates that profile as an admin under the account's Supabase user id, so on a new cluster you can log in as admin straight away.

The repository is public, so anyone can log in with this account. It has no rights in Supabase itself, and it is admin only in local clusters. Don't give it real data.

### Seed data

`kubectl apply -k kubernetes` also starts the `seed` Job ([seed/job.yaml](seed/job.yaml)). It waits until Catalog and Users have created their tables, then runs:

- [seed/catalog.sql](seed/catalog.sql): 14 sample watches with the frontend's carousel photos (`/carousel/*.jpg`, `/carousel2/*.jpg`). Catalog has no product admin yet, so the script writes Catalog's `products` table and a `product_created` CloudEvent per watch to Catalog's outbox. Catalog's outbox relay publishes them to `catalog.events`, and Search indexes them, as it will once Catalog creates products itself.
- [seed/users.sql](seed/users.sql): the test admin's profile, role admin.

Both are safe to run again. An existing watch keeps its stock and availability; if its seeded fields (name, price, photo) changed in the script, it gets a new version and a `product_updated`. The Job removes itself 5 minutes after it finishes, so the next `kubectl apply -k kubernetes` runs it again. Check it with `kubectl logs job/seed -c catalog` (or `-c users`). Catalog's own sample watch, the Rolex `8d1d4c2a-…`, is not announced to Search and has no photo; the load test and Orders' fixtures use it by id.

## What runs

| Deployment | Store | Notes |
|---|---|---|
| rabbitmq | | `rabbitmq:4-management`, guest / guest |
| catalog | catalog-db (Postgres) | Applies its migrations on start |
| orders | orders-db (Postgres) | Calls catalog. Shipping is 300 DKK |
| payment | | Calls orders. Fake provider, no Stripe key |
| notif | | Reads order events. Fake mailer, no Resend key |
| search | search-db (MongoDB), search-cache (Redis) | Read model built from catalog events. Redis has no disk |
| messaging | messaging-db (MongoDB) | Calls catalog. Supabase Realtime is off, so chat works over HTTP only |
| users | users-db (Postgres) | Fake identity provider, so avatars get a made-up URL |

`kubectl logs deployment/<name>` starts with a line like `payment listening on port 3006 (payment provider: fake)`.

## Real Stripe and Supabase

`kubernetes-real-providers` (next to this folder) is the same cluster with real providers.

| Deployment | Provider | Used for |
|---|---|---|
| payment | Stripe, test mode | PaymentIntents and refunds; Stripe reports the result to `/webhooks/stripe` |
| users | Supabase Auth admin, Supabase Storage | Deletes the login of a deleted account; avatars in the `avatars` bucket |
| messaging | Supabase Realtime | Broadcasts each new chat message to the browsers in the conversation |
| gateway | Supabase legacy JWT secret | Verifies sign-in tokens while the project still signs them with the legacy secret (its `/auth/v1/.well-known/jwks.json` lists no keys). Leave `SUPABASE_JWT_SECRET` empty for a project on signing keys |

Notif keeps the fake mailer here too, so no email is ever sent from the cluster: the test accounts (`@example.com`, `@loadtest.invalid`) are addresses Resend refuses, and a load test would spend the account's daily quota. Notif still consumes `order_confirmed` and answers the contact form as usual.

The keys stay out of git, because the repository is public. Copy `kubernetes-real-providers/providers.env.example` to `providers.env` in the same folder (gitignored), fill it in, then:

```powershell
kubernetes\start.ps1 -RealProviders      # macOS: ./kubernetes/start.sh --real-providers
```

Stripe can't call localhost, so its webhooks need the Stripe CLI ([install](https://docs.stripe.com/stripe-cli)) running while you test. The start script does that for you: it writes the `whsec_...` that `stripe listen` signs with into `STRIPE_WEBHOOK_SECRET` in `providers.env`, runs `kubectl apply -k kubernetes-real-providers`, waits for the gateway and payment, then forwards Stripe's webhooks with the key from `providers.env` (no `stripe login` needed) until Ctrl+C. The cluster keeps running after Ctrl+C; run the script again to resume forwarding. By hand it is:

```powershell
kubectl apply -k kubernetes-real-providers
stripe listen --api-key <STRIPE_SECRET_KEY> --forward-to localhost:30080/webhooks/stripe
```

Without the forwarding a payment succeeds at Stripe, but the order stays RESERVED until it expires. Pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

Supabase's email-confirmed webhook can't reach the cluster either. It only copies a changed email address into Users, so the cluster works without it.

Back to fake providers with `kubectl apply -k kubernetes`. Run the verify script and the k6 load test only on that one: the load test creates PaymentIntents and would send them all to Stripe.

## Try a sign-in

Sign up at http://localhost:30100/signup and confirm the email. On the first login the frontend creates your profile in Users through the gateway (`POST /v1/users`). Until then every protected route answers 403 `profile_required`. Check that the profile exists:

```powershell
kubectl exec deploy/users-db -- psql -U users -d users -c "select username, email, role from users;"
```

Or use **Continue with Google** on http://localhost:30100/login. A first-time Google user picks a username on `/welcome`, which creates the profile. This needs the one-time Google and Supabase setup in [`microservices/README.md`](../microservices/README.md#sign-in-with-google-one-time-per-supabase-project). Two points matter for the cluster: `http://localhost:30100/**` must be in Supabase's redirect URLs, and while the Google app is in "Testing" mode only the test users listed there can sign in.

## NetworkPolicies

Each database and the search cache accepts only its own service's pods. That holds only when the network plugin enforces NetworkPolicies, and Docker Desktop's may not. To test it:

```powershell
kubectl run netcheck --rm -it --restart=Never --image=busybox:1.36 -- nc -z -w 3 catalog-db 5432
```

"pod deleted" with no error means the policies are not enforced. An error or a 3-second wait means they are. In that case, reach a database with a port-forward, for example `kubectl port-forward deployment/catalog-db 5434:5432`.
