# Monitoring: logs and load test results in Grafana

`kubectl apply -k kubernetes` includes the monitoring, in its own namespace `monitoring`. Grafana is at http://localhost:30300, admin / admin. Prometheus is at http://localhost:30090. All images are public on Docker Hub.

```
pods (stdout) --> Promtail --> Loki --------> Grafana
k6 load test  --------------> Prometheus --> Grafana
```

Promtail runs on the node and reads every pod's stdout and stderr, the same lines `kubectl logs` shows. Loki keeps the logs for 7 days, and Prometheus keeps the k6 results ([loadtestguide.md](loadtestguide.md)) for 7 days.

| `kubernetes/monitoring/` | Contents |
|---|---|
| `namespace.yaml` | The namespace |
| `loki/` | Settings, a volume for the logs, deployment, service |
| `promtail/` | Service account and cluster role (lets it list pods), settings, a DaemonSet with one pod per node |
| `prometheus/` | Settings, a volume, deployment, service |
| `grafana/` | Admin login, data sources (Loki, Prometheus), the dashboards, a volume, deployment, service |

To apply only the monitoring, start with Loki so Promtail has somewhere to send:

```powershell
kubectl apply -f kubernetes/monitoring/namespace.yaml
kubectl apply -f kubernetes/monitoring/loki
kubectl apply -f kubernetes/monitoring/promtail
kubectl apply -f kubernetes/monitoring/prometheus
kubectl apply -f kubernetes/monitoring/grafana
kubectl -n monitoring get pods
```

Expected: loki, promtail, prometheus and grafana, each 1/1 Running. Up to a minute after Running, Loki answers `ready` here:

```powershell
kubectl get --raw /api/v1/namespaces/monitoring/services/loki:3100/proxy/ready
kubectl get --raw "/api/v1/namespaces/monitoring/services/loki:3100/proxy/loki/api/v1/label/app/values"
```

The second command lists the apps Promtail has found, such as catalog and notif. The list is empty for the first half minute.

## Logs

Open Dashboards, DLS, Service logs, and pick the namespace (default), the apps, the levels and the text to find. The upper panel counts lines per level. The lower panel shows the lines. Click a line to see all its fields. All the Node services log JSON with a level; the databases and RabbitMQ do not, so choose Level All to see them too.

In Explore, with data source Loki:

```
{app="payment"}
{app="notif", level="error"}
{namespace="default"} | json | orderId="<an order id>"
{app=~"payment|notif"} | json | eventId="<an event id>"
```

`| json` makes every field of the line (orderId, eventId, requestId, err_message) filterable. The labels are namespace, pod, container, app, node, stream and level. Fields such as orderId stay in the line, because a label with many values makes Loki slow.

To make a log line, run `kubectl port-forward svc/payment 3006` in a second terminal, then:

```powershell
curl.exe -s -o NUL -w "%{http_code}" -X POST http://localhost:3006/v1/payments -H "Content-Type: application/json" -d "{}"
```

It prints 401, because there is no X-User-Id. Within a few seconds Service logs (app payment) shows "Request received", then a warn "Request completed" with statusCode 401.

For one service's debug lines, run `kubectl set env deployment/payment LOG_LEVEL=debug`. `kubectl set env deployment/payment LOG_LEVEL-` turns them off again.

## If something is wrong

- **No apps, or "No data".** Read `kubectl -n monitoring logs daemonset/promtail` and `kubectl -n monitoring logs deployment/loki`. "error sending batch" means Loki is not ready yet, and Promtail retries. If Promtail sends nothing, check that the node has its files: `kubectl -n monitoring exec daemonset/promtail -- ls /var/log/pods`.
- **Loki stays 0/1 with "permission denied".** Its volume belongs to another user. Run `kubectl -n monitoring delete deployment loki`, `kubectl -n monitoring delete pvc loki-data`, then `kubectl apply -f kubernetes/monitoring/loki`.
- **A changed config does nothing.** Apply the folder, then restart the tool, for example `kubectl apply -f kubernetes/monitoring/grafana` and `kubectl -n monitoring rollout restart deployment/grafana`. Promtail is `daemonset/promtail`. Grafana keeps its settings and users on the grafana-data volume, and reloads the data sources and dashboards from the configmaps on every start. The admin login in `secret.yaml` only counts on the first start with an empty volume.
- **Remove the monitoring and its data.** Run `kubectl delete namespace monitoring`, `kubectl delete clusterrole promtail` and `kubectl delete clusterrolebinding promtail`.
