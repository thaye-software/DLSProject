# Starts the local cluster and prints the URLs, logins and useful commands.
# Windows, from anywhere:  kubernetes\start.ps1      macOS / Linux: ./kubernetes/start.sh
#   kubernetes\start.ps1                   fake providers (kubectl apply -k kubernetes)
#   kubernetes\start.ps1 -RealProviders    real Stripe, Supabase and Resend (kubectl apply -k kubernetes-real-providers),
#                                          then forwards Stripe webhooks to the cluster until Ctrl+C
param([switch]$RealProviders)
$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

$overlay = if ($RealProviders) { "kubernetes-real-providers" } else { "kubernetes" }
$providersEnv = "kubernetes-real-providers/providers.env"
$hasStripe = [bool](Get-Command stripe -ErrorAction SilentlyContinue)

function Get-EnvValue([string]$name) {
  $line = Get-Content $providersEnv | Where-Object { $_ -match "^$name=" } | Select-Object -Last 1
  if (-not $line) { return "" }
  return ($line.Substring($name.Length + 1).Trim() -replace '^"(.*)"$', '$1')
}

$stripeKey = ""
if ($RealProviders) {
  if (-not (Test-Path $providersEnv)) {
    Write-Error "Missing ${providersEnv}: copy providers.env.example next to it and fill it in (kubernetes/setupguide.md)."
  }
  $stripeKey = Get-EnvValue "STRIPE_SECRET_KEY"
  if ($stripeKey -notmatch '^(sk|rk)_test_') {
    Write-Error "STRIPE_SECRET_KEY in $providersEnv must be a test-mode key (sk_test_...)."
  }

  if ($hasStripe) {
    # stripe listen signs the forwarded events with a secret tied to the key's account. Keep providers.env on it
    # before applying, so Payment accepts them; the secretGenerator hash then restarts payment if it changed.
    $env:STRIPE_API_KEY = $stripeKey
    try {
      $whsec = (stripe listen --print-secret --skip-update 2>$null | Select-String -Pattern 'whsec_[A-Za-z0-9]+' |
        Select-Object -First 1).Matches.Value
    } finally { Remove-Item Env:STRIPE_API_KEY -ErrorAction SilentlyContinue }
    if (-not $whsec) { Write-Error "stripe listen --print-secret failed: check STRIPE_SECRET_KEY in $providersEnv." }
    if ($whsec -ne (Get-EnvValue "STRIPE_WEBHOOK_SECRET")) {
      $lines = @(Get-Content $providersEnv)
      if ($lines -match '^STRIPE_WEBHOOK_SECRET=') {
        $lines = $lines -replace '^STRIPE_WEBHOOK_SECRET=.*$', "STRIPE_WEBHOOK_SECRET=$whsec"
      } else {
        $lines += "STRIPE_WEBHOOK_SECRET=$whsec"
      }
      [IO.File]::WriteAllLines((Resolve-Path $providersEnv), [string[]]$lines)
      Write-Host "Updated STRIPE_WEBHOOK_SECRET in $providersEnv to the secret stripe listen signs with."
    }
  }
}

kubectl apply -k $overlay
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$missingSecret = $false
if (-not $RealProviders) {
  kubectl get secret gateway-supabase-jwt 2>$null | Out-Null
  $missingSecret = $LASTEXITCODE -ne 0
}

@"

================================================================================
 Local cluster applied ($overlay). The first start takes a few minutes while images download.
================================================================================
"@ | Write-Host

@'

 Wait until every pod is Running and ready:
   kubectl get pods -w

 Open
   Frontend     http://localhost:30100
   Gateway      http://localhost:30080/health
   RabbitMQ     http://localhost:31672    guest / guest
   Grafana      http://localhost:30300    admin / admin   (Dashboards > DLS)
   Prometheus   http://localhost:30090

 Test admin (created by the seed Job, already admin)
   testadmin@example.com / Abcd1234_     log in at http://localhost:30100/login

 Seed Job (14 sample watches + the test admin)
   kubectl logs job/seed -c catalog
   kubectl logs job/seed -c users

 k6 load test, fake providers only (results in Grafana > DLS > k6 load test; settings in kubernetes/loadtest/settings.env)
   kubectl delete -k kubernetes/loadtest --ignore-not-found
   kubectl apply -k kubernetes/loadtest
   kubectl logs -f job/k6-loadtest

 Newest images after CI published them:  kubectl rollout restart deployment/<name>
 Remove everything, stored data included: kubectl delete -k kubernetes
 More: kubernetes/setupguide.md
'@ | Write-Host

if ($missingSecret) {
@'

 WARNING: the gateway-supabase-jwt Secret is missing, so every login is refused (401).
 Create it once with the dev Supabase project's SUPABASE_JWT_SECRET, then restart the gateway:
   kubectl create secret generic gateway-supabase-jwt --from-literal=SUPABASE_JWT_SECRET='<the secret>'
   kubectl rollout restart deployment/gateway
'@ | Write-Host -ForegroundColor Yellow
}
Write-Host ""

if ($RealProviders) {
  if (-not $hasStripe) {
@'
 WARNING: the Stripe CLI is not installed, so Stripe's webhooks can't reach the cluster and paid orders stay
 RESERVED. Install it (scoop install stripe; https://docs.stripe.com/stripe-cli), then run this script again.
'@ | Write-Host -ForegroundColor Yellow
    exit 0
  }
  Write-Host " Waiting for the gateway and payment to be ready before forwarding Stripe webhooks..."
  kubectl rollout status deployment/gateway --timeout=10m
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  kubectl rollout status deployment/payment --timeout=10m
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
@'

 Forwarding Stripe webhooks to http://localhost:30080/webhooks/stripe. Test card 4242 4242 4242 4242.
 Ctrl+C stops the forwarding; the cluster keeps running. Run this script again to resume it.

'@ | Write-Host
  # the key goes in the environment, not the command line, so it doesn't show in the process list;
  # finally clears it from this PowerShell session when Ctrl+C stops the forwarding
  $env:STRIPE_API_KEY = $stripeKey
  try {
    stripe listen --skip-update --forward-to localhost:30080/webhooks/stripe
  } finally { Remove-Item Env:STRIPE_API_KEY -ErrorAction SilentlyContinue }
}
