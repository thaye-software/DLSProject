# Kubernetes setup

Docker Desktop's single-node cluster. Every app runs in fake mode, so no Supabase, Stripe or Resend account is needed. Run the commands in PowerShell from the repo root. First install: [softwareToInstall.md](softwareToInstall.md).

## Start

```powershell
.\kubernetes\start.ps1
```

The script starts Docker Desktop if it is closed and waits for the node. It runs `kubectl apply -k kubernetes` (services, databases, RabbitMQ, monitoring) and turns on autoscaling ([autoscalingguide.md](autoscalingguide.md)). Running it again is safe. If scripts are disabled, use `powershell -ExecutionPolicy Bypass -File kubernetes\start.ps1`.

Without autoscaling: `kubectl apply -k kubernetes`. One service: `kubectl apply -f kubernetes/<folder>`. Remove everything, stored data included: `kubectl delete -k kubernetes`.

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
| Auth, Users | localhost:30001, localhost:30005 |
| Grafana, Prometheus | http://localhost:30300, http://localhost:30090 ([monitoringguide.md](monitoringguide.md)) |
| Other services | `kubectl port-forward svc/<name> <port>`: orders 3000, catalog 3002, search 3003, messaging 3004, payment 3006, notif 3007. Each has `/health` |
| RabbitMQ UI | `kubectl port-forward svc/rabbitmq 15672`, then http://localhost:15672, guest / guest |
| Databases | `kubectl port-forward svc/<name>-db <port>`. users-db is also on localhost:30435 |

In Lens, the bottom bar says `docker-desktop (v1.36.1)`. An empty Overview metrics panel is normal, and so is "Node docker-desktop has been rebooted" after a start.

## Image errors

If a pod is ErrImagePull or ImagePullBackOff, run `kubectl describe pod -l app=<name>`.

- "unauthorized" or "denied": the image is still private on GHCR. An owner of thaye-software opens GitHub, thaye-software, Packages, `dlsproject-<service>`, Package settings, and sets the visibility to Public. Then run `kubectl delete pod -l app=<name>`.
- "not found" or "manifest unknown": CI has not published that service yet.

To get the newest image, run `kubectl rollout restart deployment/<name>`. The [microservices README](../microservices/README.md#deploying-new-versions) explains this.

## Gateway and frontend

They use local images, so `kubectl apply -k kubernetes` leaves them out. Put your Supabase URL and JWT secret in `kubernetes/gateway/secret.yaml` first. It holds placeholders in git, and real values must never be committed.

```powershell
docker build -t dls/gateway:local microservices/gateway
kubectl apply -f kubernetes/gateway
docker build -t dls/frontend:local --build-arg NEXT_PUBLIC_BASE_URL=http://localhost:30100 --build-arg NEXT_PUBLIC_SUPABASE_URL=... microservices/frontend
kubectl apply -f kubernetes/frontend
```

The frontend's build args are in [microservices/frontend/README.md](../microservices/frontend/README.md). Without a token, `curl.exe -i http://localhost:30080/orders` returns 401.

To make a user admin, run this in the Supabase SQL editor, then log in again:

```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = 'user@example.com';
```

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
| auth | | Fake token verifier, which accepts `Bearer fake:<user id>` unchecked. Only for this local cluster |

`kubectl logs deployment/<name>` starts with a line like `payment listening on port 3006 (payment provider: fake)`.

## Try a sign-in

```powershell
curl.exe -i -H "Authorization: Bearer fake:11111111-1111-4111-8111-111111111111" -H "X-Forwarded-Method: GET" -H "X-Forwarded-Uri: /users/me" http://localhost:30001/verify
```

The first time it returns 403 with `"code":"profile_required"`. Create the profile:

```powershell
Invoke-RestMethod -Method Post http://localhost:30005/users -ContentType application/json -Headers @{ 'X-User-Id' = '11111111-1111-4111-8111-111111111111'; 'X-User-Email' = '11111111-1111-4111-8111-111111111111@fake.invalid' } -Body '{"username":"k8s_check"}'
```

Run the first command again. It now returns 200 with `X-User-Role: customer`.

## NetworkPolicies

Each database and the search cache accepts only its own service's pods. That holds only when the network plugin enforces NetworkPolicies, and Docker Desktop's may not. To test it:

```powershell
kubectl run netcheck --rm -it --restart=Never --image=busybox:1.36 -- nc -z -w 3 catalog-db 5432
```

"pod deleted" with no error means the policies are not enforced. An error or a 3-second wait means they are. In that case, reach a database with a port-forward, for example `kubectl port-forward deployment/catalog-db 5434:5432`.
