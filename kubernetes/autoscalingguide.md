# Autoscaling with the HPA

Each app Deployment gets more pods when its pods use more CPU or memory, and fewer again when the load is gone. `kubectl apply -k kubernetes` turns it on. There is nothing extra to install.

```
metrics-server (kubernetes/metrics-server) --> CPU and memory per pod
HorizontalPodAutoscaler (kubernetes/<service>/hpa.yaml) --> sets the Deployment's replicas
```

The ten app Deployments scale: gateway, auth, search, catalog, orders, users, messaging, payment, notif and frontend. They are safe to run as several pods. Their RabbitMQ queues are shared, so each message goes to one pod (search's queue uses single active consumer, so one search pod consumes while the others only serve searches), and the outbox relays and Orders' expiry sweeper use `SKIP LOCKED`. The databases, search-cache, rabbitmq and the monitoring stay at one pod. Each database has one ReadWriteOnce volume, and a second Postgres or MongoDB pod would not replicate the first.

gateway and frontend are not in `kubernetes/kustomization.yaml`, because they use local images. Their HPA comes with `kubectl apply -f kubernetes/gateway` and `kubectl apply -f kubernetes/frontend` ([setupguide.md](setupguide.md#gateway-and-frontend)).

metrics-server is the unchanged v0.9.1 release manifest (`kubernetes/metrics-server/components.yaml`). Its kustomization adds `--kubelet-insecure-tls`, because Docker Desktop's kubelet has a self-signed certificate. Only do that in a local cluster.

## The numbers

| Rule | Value | Why |
|---|---|---|
| CPU target | 70% of the CPU request | The usual starting point. The 30% left covers the load while a new pod starts. Near 100% scales too late, and 50% runs pods you do not need |
| Memory target | 80% of the memory request | Memory grows more slowly than CPU. A pod over its limit is OOMKilled, not slowed |
| Replicas | min 1. Max 4 for gateway, auth, search and catalog, 3 for the rest | gateway and auth answer every protected request. search and catalog get 40% of the browsing |
| Scale up | At once, at most doubling the pods every 15 s | A slow site is worse than one pod too many |
| Scale down | After 5 min below target, then 1 pod per minute | 5 min is the Kubernetes default, and it stops short bursts from flapping the pod count |

Every 15 s the HPA computes `desired = ceil(current pods * current utilisation / target)` for each metric. It uses the larger result, kept between min and max, and does nothing within 10% of the target. For example, 2 search pods at 140% CPU give `ceil(2 * 140 / 70) = 4`.

Utilisation is a percentage of the container's request, so every app container has `resources` in its `deployment.yaml`:

| Containers | Requests | Limits |
|---|---|---|
| Node services | cpu 100m, memory 256Mi | cpu 500m, memory 512Mi |
| frontend | cpu 200m, memory 384Mi | cpu 1, memory 768Mi |

These values are a starting point, not a measurement. Check them with `kubectl top pods`. If an idle pod sits above 80% of its memory request (205Mi), it scales up for nothing and never comes back down, so raise its request.

## Check and watch

```powershell
kubectl get hpa
kubectl top pods
```

The targets read like `cpu: 3%/70%, memory: 35%/80%`. They show `<unknown>` for the first minute after a start, until metrics-server has its first readings.

To make it scale, set `CUSTOMER_VUS=150` and `THINK_TIME_SCALE=0.2` in `kubernetes/loadtest/settings.env` and run the load test ([loadtestguide.md](loadtestguide.md)). Watch with `kubectl get hpa -w` and `kubectl get pods -w`. The busiest services gain pods within a minute or two. They drop back about 5 minutes after the test, one pod per minute. k6 skips the gateway, so gateway and frontend stay at 1 pod. To see why a service scaled, run `kubectl describe hpa search` and read the Events ("New size: 3; reason: cpu resource utilization ... above target"). Lens shows the HPAs under Config, Horizontal Pod Autoscalers. Afterwards, put `settings.env` back.

## Configure

Edit `kubernetes/<service>/hpa.yaml`, then run `kubectl apply -k kubernetes`. The HPA uses the new values on its next 15-second check.

| Field | Meaning |
|---|---|
| `metrics[].resource.target.averageUtilization` | Target in percent of the request: 70 for CPU, 80 for memory. With `type: AverageValue` and `averageValue` instead, it is an amount per pod, such as `200m` or `300Mi`. Delete the memory entry to scale on CPU only |
| `minReplicas` / `maxReplicas` | Pod limits |
| `behavior.scaleUp.stabilizationWindowSeconds` | How long the load must stay high before pods are added (0) |
| `behavior.scaleDown.stabilizationWindowSeconds` | How long it must stay low before pods are removed (300) |
| `behavior.*.policies` | How fast: `Percent 100 per 15s` up, `Pods 1 per 60s` down |

Requests and limits are in `kubernetes/<service>/deployment.yaml` under `resources`, and changing them restarts the pods. A lower request makes the same load a higher percentage, so the service scales sooner. Keep the memory limit about twice the request.

The Deployments have no `replicas` field, because the HPA sets it. With `replicas: 1` in the file, every `kubectl apply -k kubernetes` would push a scaled-up service back to one pod. The first apply after the field was removed sets each Deployment to 1 one last time.

To add a service, give its container `resources.requests` and remove `replicas`. Copy `kubernetes/orders/hpa.yaml` into the service's folder, rename `orders` inside it, and add the file to `kubernetes/kustomization.yaml`.

## Things to know

- Memory rarely brings the pod count down, because Node.js keeps memory it has used. If pods stay up for that reason, raise the memory request or drop the memory metric.
- There is one node, so more pods only help while the laptop has free CPU. Pods that do not fit stay Pending, with "Insufficient cpu" or "Insufficient memory". At max, the ten services request about 3.7 CPU and 8.9Gi. Docker Desktop, Settings, Resources sets the node's size.
- The databases and RabbitMQ have no requests, so under memory pressure Kubernetes evicts them first.
- The HPA only scales on CPU and memory here. Scaling payment and notif on RabbitMQ queue length would need KEDA, which brings CRDs that `kubectl apply -k` cannot install in one run.

## Turn it off

- **Fix one service's size.** Set `minReplicas` and `maxReplicas` to the same number and apply.
- **Stop all autoscaling until the next apply.** Run `kubectl delete hpa --all`, then `kubectl scale deployment gateway auth search catalog orders users messaging payment notif frontend --replicas=1`. The next `kubectl apply -k kubernetes` creates the HPAs again. To keep them off, remove the `hpa.yaml` lines from `kubernetes/kustomization.yaml`.

## If something is wrong

| Symptom | Cause |
|---|---|
| `kubectl top pods` says "Metrics API not available" for more than 2 minutes | Read `kubectl -n kube-system logs deployment/metrics-server`. "x509" means the insecure-tls patch is missing, so apply `kubernetes/metrics-server` again |
| HPA target stays `<unknown>` | `kubectl describe hpa <service>`: "missing request for cpu" means the Deployment has no `resources.requests`. "unable to get metrics" means metrics-server is not ready |
| `kubectl describe hpa <service>` says FailedGetScale, "deployments/scale.apps ... not found" | The Deployment is not applied (often gateway or frontend) |
| Pods never scale down | Memory is above 80% while CPU is low. See the first item under Things to know |
