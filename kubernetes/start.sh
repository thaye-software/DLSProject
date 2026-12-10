#!/usr/bin/env bash
# Starts the local cluster (kubectl apply -k kubernetes) and prints the URLs, logins and useful commands.
# macOS / Linux, from anywhere:  ./kubernetes/start.sh      Windows: kubernetes\start.ps1
set -euo pipefail

cd "$(dirname "$0")/.."

kubectl apply -k kubernetes

missing_secret=0
kubectl get secret gateway-supabase-jwt >/dev/null 2>&1 || missing_secret=1

cat <<'EOF'

================================================================================
 Local cluster applied. The first start takes a few minutes while images download.
================================================================================

 Wait until every pod is Running and ready:
   kubectl get pods -w

 Open
   Frontend     http://localhost:30100
   RabbitMQ     http://localhost:31672    guest / guest
   Grafana      http://localhost:30300    admin / admin
   Prometheus   http://localhost:30090

 Test admin (created by the seed Job, already admin)
   testadmin@example.com / Abcd1234_     log in at http://localhost:30100/login

 k6 load test (results in Grafana > DLS > k6 load test; settings in kubernetes/loadtest/settings.env)
   kubectl delete -k kubernetes/loadtest --ignore-not-found
   kubectl apply -k kubernetes/loadtest
   kubectl logs -f job/k6-loadtest

 Newest images after CI published them:  kubectl rollout restart deployment/<name>
 Remove everything, stored data included: kubectl delete -k kubernetes
 More: kubernetes/setupguide.md
EOF

if [ "$missing_secret" = 1 ]; then
  cat <<'EOF'

 WARNING: the gateway-supabase-jwt Secret is missing, so every login is refused (401).
 Create it once with the dev Supabase project's SUPABASE_JWT_SECRET, then restart the gateway:
   kubectl create secret generic gateway-supabase-jwt --from-literal=SUPABASE_JWT_SECRET='<the secret>'
   kubectl rollout restart deployment/gateway
EOF
fi
echo
