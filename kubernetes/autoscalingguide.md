# Autoscaling with KEDA and the HPA

Each app Deployment gets more pods when its pods use more CPU or memory, and fewer again when the load is gone.

```
metrics-server --> CPU and memory per pod
KEDA ScaledObject (kubernetes/autoscaling/<service>.yaml) --> creates the HPA keda-hpa-<service>
HPA --> sets the Deployment's replicas
```

KEDA owns the HPA, so you change the ScaledObject and never the HPA. KEDA overwrites a hand-made HPA change on its next sync.

The ten app Deployments scale: gateway, auth, search, catalog, orders, users, messaging, payment, notif and frontend. They are safe to run as several pods. Their RabbitMQ queues are shared, so each message goes to one pod, and the outbox relays and Orders' expiry sweeper use `SKIP LOCKED`. The databases, search-cache, rabbitmq and the monitoring stay at one pod. Each database has one ReadWriteOnce volume, and a second Postgres or MongoDB pod would not replicate the first.

## Turn it on

`.\kubernetes\start.ps1` does all of this. The steps by hand, once per cluster:

```powershell
kubectl apply -k kubernetes/autoscaling/metrics-server
kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml
kubectl -n keda rollout status deployment/keda-operator
kubectl -n keda rollout status deployment/keda-metrics-apiserver
kubectl -n keda rollout status deployment/keda-admission
kubectl apply -k kubernetes/autoscaling
```

- **metrics-server v0.9.1.** The overlay adds `--kubelet-insecure-tls`, because Docker Desktop's kubelet has a self-signed certificate. Only do that in a local cluster.
- **KEDA v2.21.1** is built for Kubernetes 1.36. It needs `--server-side`, because its CRDs are too large for a normal apply. The script holds the version in `$kedaVersion`.
- **`kubernetes/autoscaling`** is not part of `kubectl apply -k kubernetes`, because kubectl rejects a ScaledObject until KEDA is installed. Apply it again after every change to its files.

## The numbers

| Rule | Value | Why |
|---|---|---|
| CPU target | 70% of the CPU request | The usual starting point. The 30% left covers the load while a new pod starts. Near 100% scales too late, and 50% runs pods you do not need |
| Memory target | 80% of the memory request | Memory grows more slowly than CPU. A pod over its limit is OOMKilled, not slowed |
| Replicas | min 1. Max 4 for gateway, auth, search and catalog, 3 for the rest | gateway and auth answer every protected request. search and catalog get 40% of the browsing |
| Scale up | At once, at most doubling the pods every 15 s | A slow site is worse than one pod too many |
| Scale down | After 5 min below target, then 1 pod per minute | 5 min is the Kubernetes default, and it stops short bursts from flapping the pod count |

Every 15 s the HPA computes `desired = ceil(current pods * current utilisation / target)` for each trigger. It uses the larger result, kept between min and max, and does nothing within 10% of the target. For example, 2 search pods at 140% CPU give `ceil(2 * 140 / 70) = 4`.

Utilisation is a percentage of the container's request, so every app container has `resources` in its `deployment.yaml`:

| Containers | Requests | Limits |
|---|---|---|
| Node services | cpu 100m, memory 256Mi | cpu 500m, memory 512Mi |
| frontend | cpu 200m, memory 384Mi | cpu 1, memory 768Mi |

These values are a starting point, not a measurement. Check them with `kubectl top pods`. If an idle pod sits above 80% of its memory request (205Mi), it scales up for nothing and never comes back down, so raise its request.

## Check and watch

```powershell
kubectl get scaledobject
kubectl get hpa
kubectl top pods
```

Every ScaledObject should be READY True. ACTIVE only matters for scaling to 0, which CPU and memory triggers never do. gateway and frontend stay READY False until their Deployments exist. The HPA targets read like `cpu: 3%/70%, memory: 35%/80%`, and show `<unknown>` for the first minute.

To make it scale, set `CUSTOMER_VUS=150` and `THINK_TIME_SCALE=0.2` in `kubernetes/loadtest/settings.env` and run the load test ([loadtestguide.md](loadtestguide.md)). Watch with `kubectl get hpa -w` and `kubectl get pods -w`. The busiest services gain pods within a minute or two. They drop back about 5 minutes after the test, one pod per minute. k6 skips the gateway, so gateway and frontend stay at 1 pod. To see why a service scaled, run `kubectl describe hpa keda-hpa-search` and read the Events ("New size: 3; reason: cpu resource utilization ... above target"). Lens shows the HPAs under Config, Horizontal Pod Autoscalers. Afterwards, put `settings.env` back.

## Configure

Edit `kubernetes/autoscaling/<service>.yaml`, then run `kubectl apply -k kubernetes/autoscaling`. KEDA updates the HPA within seconds.

| Field | Meaning |
|---|---|
| `triggers[].metadata.value` | Target as a string: `"70"` for CPU, `"80"` for memory. With `metricType: AverageValue` instead of `Utilization`, it is an amount per pod, such as `"200m"` or `"300Mi"`. Delete the memory trigger to scale on CPU only |
| `minReplicaCount` / `maxReplicaCount` | Pod limits. CPU and memory triggers cannot scale to 0, so min is 1 or more |
| `behavior.scaleUp.stabilizationWindowSeconds` | How long the load must stay high before pods are added (0) |
| `behavior.scaleDown.stabilizationWindowSeconds` | How long it must stay low before pods are removed (300) |
| `behavior.*.policies` | How fast: `Percent 100 per 15s` up, `Pods 1 per 60s` down |

Requests and limits are in `kubernetes/<service>/deployment.yaml` under `resources`, and changing them restarts the pods. A lower request makes the same load a higher percentage, so the service scales sooner. Keep the memory limit about twice the request.

The Deployments have no `replicas` field, because the HPA sets it. With `replicas: 1` in the file, every `kubectl apply -k kubernetes` would push a scaled-up service back to one pod. The first apply after the field was removed sets each Deployment to 1 one last time.

To add a service, give its container `resources.requests` and remove `replicas`. Copy `kubernetes/autoscaling/orders.yaml`, rename `orders` inside it, add the file to `kubernetes/autoscaling/kustomization.yaml`, and apply.

## Things to know

- Memory rarely brings the pod count down, because Node.js keeps memory it has used. If pods stay up for that reason, raise the memory request or drop the memory trigger.
- There is one node, so more pods only help while the laptop has free CPU. Pods that do not fit stay Pending, with "Insufficient cpu" or "Insufficient memory". At max, the ten services request about 3.7 CPU and 8.9Gi. Docker Desktop, Settings, Resources sets the node's size.
- The databases and RabbitMQ have no requests, so under memory pressure Kubernetes evicts them first.
- KEDA can also scale on other signals, such as RabbitMQ queue length (trigger `rabbitmq`). That would suit payment and notif, but only CPU and memory are set up.

## Turn it off

- **Pause one service** at its current size: `kubectl annotate scaledobject search autoscaling.keda.sh/paused=true`. Remove the annotation with `autoscaling.keda.sh/paused-` to resume.
- **Remove all ScaledObjects and their HPAs.** Run `kubectl delete -k kubernetes/autoscaling`, then `kubectl scale deployment gateway auth search catalog orders users messaging payment notif frontend --replicas=1`.
- **Remove KEDA and metrics-server.** Run `kubectl delete -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml` and `kubectl delete -k kubernetes/autoscaling/metrics-server`.

## If something is wrong

| Symptom | Cause |
|---|---|
| `no matches for kind "ScaledObject"` | KEDA is not installed |
| `kubectl top pods` says "Metrics API not available" for more than 2 minutes | Read `kubectl -n kube-system logs deployment/metrics-server`. "x509" means the insecure-tls patch is missing, so apply the overlay again |
| HPA target stays `<unknown>` | `kubectl describe hpa keda-hpa-<service>`: "missing request for cpu" means the Deployment has no `resources.requests`. "unable to get metrics" means metrics-server is not ready |
| ScaledObject READY False | `kubectl describe scaledobject <service>`: "Target resource doesn't exist" means the Deployment is not applied. There is more in `kubectl -n keda logs deployment/keda-operator` |
| Pods never scale down | Memory is above 80% while CPU is low. See the first item under Things to know |
