# Load test with k6

Start once the services ([setupguide.md](setupguide.md)) and the monitoring ([monitoringguide.md](monitoringguide.md)) are running. k6 runs as a Job in the cluster. Its virtual users use the site as customers and admins do, with pauses between their actions. Every 5 seconds it pushes its results to Prometheus, and Grafana shows them.

Only run it against services in fake mode, which is how the cluster runs them. It signs up users and sends contact mails, so never point it at real Supabase, Stripe or Resend accounts.

## Run

```powershell
kubectl delete -k kubernetes/loadtest --ignore-not-found
kubectl apply -k kubernetes/loadtest
kubectl logs -f job/k6-loadtest
```

A Job cannot be started twice, so the first line removes the previous run. If the log says the container is still being created, run the last line again. `kubectl delete -k kubernetes/loadtest` stops a running test. k6 warns that `experimental-prometheus-rw` is deprecated. That is the Prometheus output, and it works in k6 v2.

## Settings

In `kubernetes/loadtest/settings.env`:

| Setting | Default | Meaning |
|---|---|---|
| `CUSTOMER_VUS` | 20 | Customers on the site at the same time |
| `ADMIN_VUS` | 2 | Admins at the same time. 0 runs without admins |
| `RAMP_UP` / `DURATION` / `RAMP_DOWN` | 1m / 3m / 30s | Time to reach full load, time at full load, time to wind down |
| `THINK_TIME_SCALE` | 1 | Multiplies every pause. 0.2 makes the pauses five times shorter |
| `PRODUCT_IDS` | | Extra product ids for the users to look at |

With the defaults a run takes about 5 minutes and sends 2 to 3 requests per second, about 750 in total. For more load, raise `CUSTOMER_VUS` or lower `THINK_TIME_SCALE`. Keep the laptop otherwise idle during a run, because a build or many browser tabs show up as slow requests, p99 first.

## Pass or fail

The thresholds in `script/main.js` must hold over the whole run: p95 < 500 ms, p99 < 1 s, errors < 1%. A 5xx, a timeout (15 s) or a 401 is an error. An answer that is part of normal use, like a 409 from `POST /v1/orders` when another customer reserved the watch first, is not.

The log ends with `THRESHOLDS`, a check mark or cross per limit, then the checks per endpoint. `kubectl get job k6-loadtest` shows Complete when every limit held, and Failed when one did not (k6 exit code 99).

## Grafana

Open http://localhost:30300, Dashboards, DLS, k6 load test. It updates every 5 seconds. **Test run** picks a run by its start time (UTC), and the time range must cover that run. The panels show the three limits, requests and peak users, virtual users over time, pods per service as the HPAs scale them (from kube-state-metrics; it follows the time range, not the test run), requests per second (by service and user type), and response time (p50, p95, p99). They also show p95 by service, failed requests by service and status, a sortable per-endpoint table, and the services' warnings and errors from Loki. The figures come from histograms and can differ from the k6 log by a few percent. The k6 log is exact. In Prometheus (http://localhost:30090) every k6 metric starts with `k6_`.

## What the users do

Requests go straight to the services with the X-User-* headers, as the gateway forwards them after checking a login. The gateway itself is not in the path, because it only accepts tokens from the real Supabase project.

A customer signs up once (`GET /v1/users/username-available`, `POST /v1/users`). Each visit is 1 to 3 of these journeys, followed by 10 to 30 seconds away:

| Share | Journey |
|---|---|
| 40% | Browse and search: `POST /v1/search/graphql` with filters, `GET /v1/products/{id}` |
| 15% | Ask about a watch: `POST /v1/conversations`, send messages, read, mark read |
| 12% | Check out: `POST /v1/orders`, `POST /v1/payments`, `GET /v1/orders/{id}`, `POST /v1/orders/{id}/cancel` |
| 10% | Read the inbox, sometimes answer |
| 10% | Edit the profile, address and avatar |
| 8% | Look at own orders |
| 3% | Contact form, `POST /v1/contact` |
| 2% | Sign up, then delete the account with `DELETE /v1/users/me` |

An admin does 1 to 3 tasks per round, then 15 to 40 seconds of something else. The tasks are answering customers (45%), handling orders (35%) and checking the listings with reserved and sold watches (20%). Pauses are 3 to 8 s to read a page, 8 to 25 s to type a message and 20 to 45 s to fill in an address. The shares are `JOURNEYS` in `customer.js` and `TASKS` in `admin.js`.

Some things differ from the real site:

- Nobody can pay, because the fake provider has no Stripe webhook. Customers start a payment and then cancel, which frees the watch. As a result, `PATCH /v1/orders/{id}/status` is never called.
- Products come from the seed Job ([setupguide.md](setupguide.md#seed-data)): 14 watches with stock 1 to 3. At the start the test collects every watch Search lists, plus `PRODUCT_IDS` (default: the Rolex Catalog seeds itself with), and users browse, ask about and order those. The search words and brand filters in `data.js` match the seeded watches, with a few that find nothing. A customer who reaches for a reserved watch gets the expected 409.
- Favorites, product and brand editing, the blog and auctions have no endpoints yet and are not tested.

The users are `loadtest_customer_<n>` and `loadtest_admin_<n>`. Later runs reuse them and add more conversations and cancelled orders. To start clean, run `kubectl delete -k kubernetes`, then `kubectl apply -k kubernetes`.

## Without the cluster Job

With k6 installed (`winget install k6 --source winget`, or `brew install k6`), the script calls the services on their NodePorts and prints the result in the terminal. Nothing goes to Grafana.

```powershell
k6 run -e CUSTOMER_VUS=2 -e ADMIN_VUS=1 -e RAMP_UP=5s -e DURATION=30s -e RAMP_DOWN=5s -e THINK_TIME_SCALE=0.2 kubernetes/loadtest/script/main.js
```

## If something is wrong

- **"\<service> is not healthy".** That service is not ready yet. Wait until `kubectl get pods` shows every pod ready.
- **Repeated errors about sending time series.** Prometheus is not reachable. The test still runs. Check `kubectl -n monitoring logs deployment/prometheus`.
- **"No data" in Grafana.** Make the time range cover the run, and check that **Test run** shows a start time.
- **"field is immutable".** The previous Job is still there. Run the delete command first.
- **Errors from one service only.** Look at the Warnings and errors panel, or that service's Service logs.
