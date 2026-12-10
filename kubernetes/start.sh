#!/usr/bin/env bash
# Starts the local cluster and prints the URLs, logins and useful commands.
# macOS / Linux, from anywhere:  ./kubernetes/start.sh      Windows: kubernetes\start.ps1
#   ./kubernetes/start.sh                    fake providers (kubectl apply -k kubernetes)
#   ./kubernetes/start.sh --real-providers   real Stripe, Supabase and Resend (kubectl apply -k kubernetes-real-providers),
#                                            then forwards Stripe webhooks to the cluster until Ctrl+C
set -euo pipefail

cd "$(dirname "$0")/.."

overlay=kubernetes
real=0
case "${1:-}" in
  "") ;;
  --real-providers) real=1; overlay=kubernetes-real-providers ;;
  *) echo "usage: $0 [--real-providers]" >&2; exit 2 ;;
esac

providers_env=kubernetes-real-providers/providers.env
env_value() { grep -E "^$1=" "$providers_env" | tail -n 1 | cut -d= -f2- | tr -d '\r' | sed -E 's/^"(.*)"$/\1/' || true; }

stripe_key=""
if [ "$real" = 1 ]; then
  if [ ! -f "$providers_env" ]; then
    echo "Missing $providers_env: copy providers.env.example next to it and fill it in (kubernetes/setupguide.md)." >&2
    exit 1
  fi
  stripe_key=$(env_value STRIPE_SECRET_KEY)
  case "$stripe_key" in
    sk_test_*|rk_test_*) ;;
    *) echo "STRIPE_SECRET_KEY in $providers_env must be a test-mode key (sk_test_...)." >&2; exit 1 ;;
  esac

  if command -v stripe >/dev/null 2>&1; then
    # stripe listen signs the forwarded events with a secret tied to the key's account. Keep providers.env on it
    # before applying, so Payment accepts them; the secretGenerator hash then restarts payment if it changed.
    whsec=$(STRIPE_API_KEY="$stripe_key" stripe listen --print-secret --skip-update 2>/dev/null | grep -Eo 'whsec_[A-Za-z0-9]+' | head -n 1 || true)
    if [ -z "$whsec" ]; then
      echo "stripe listen --print-secret failed: check STRIPE_SECRET_KEY in $providers_env." >&2
      exit 1
    fi
    if [ "$whsec" != "$(env_value STRIPE_WEBHOOK_SECRET)" ]; then
      tmp=$(mktemp)
      awk -v s="$whsec" '/^STRIPE_WEBHOOK_SECRET=/ { if (!done) print "STRIPE_WEBHOOK_SECRET=" s; done = 1; next }
                         { print } END { if (!done) print "STRIPE_WEBHOOK_SECRET=" s }' "$providers_env" > "$tmp"
      cat "$tmp" > "$providers_env"
      rm -f "$tmp"
      echo "Updated STRIPE_WEBHOOK_SECRET in $providers_env to the secret stripe listen signs with."
    fi
  fi
fi

kubectl apply -k "$overlay"

missing_secret=0
[ "$real" = 1 ] || kubectl get secret gateway-supabase-jwt >/dev/null 2>&1 || missing_secret=1

cat <<EOF

================================================================================
 Local cluster applied ($overlay). The first start takes a few minutes while images download.
================================================================================
EOF
cat <<'EOF'

 Wait until every pod is Running and ready:
   kubectl get pods -w

 Open
   Frontend     http://localhost:30100
   RabbitMQ     http://localhost:31672    guest / guest
   Grafana      http://localhost:30300    admin / admin
   Prometheus   http://localhost:30090

 Test admin (created by the seed Job, already admin)
   testadmin@example.com / Abcd1234_     log in at http://localhost:30100/login

 k6 load test, fake providers only (results in Grafana > DLS > k6 load test; settings in kubernetes/loadtest/settings.env)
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

if [ "$real" = 1 ]; then
  if ! command -v stripe >/dev/null 2>&1; then
    cat <<'EOF'
 WARNING: the Stripe CLI is not installed, so Stripe's webhooks can't reach the cluster and paid orders stay
 RESERVED. Install it (macOS: brew install stripe/stripe-cli/stripe; https://docs.stripe.com/stripe-cli),
 then run this script again.

EOF
    exit 0
  fi
  echo " Waiting for the gateway and payment to be ready before forwarding Stripe webhooks..."
  kubectl rollout status deployment/gateway --timeout=10m
  kubectl rollout status deployment/payment --timeout=10m
  cat <<'EOF'

 Forwarding Stripe webhooks to http://localhost:30080/webhooks/stripe. Test card 4242 4242 4242 4242.
 Ctrl+C stops the forwarding; the cluster keeps running. Run this script again to resume it.

EOF
  # the key goes in the environment, not the command line, so it doesn't show in the process list
  STRIPE_API_KEY="$stripe_key" exec stripe listen --skip-update --forward-to localhost:30080/webhooks/stripe
fi
