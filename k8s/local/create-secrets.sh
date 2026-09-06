#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

[ -f .env ] || { echo "Missing .env (copy .env.example)"; exit 1; }
set -a; . ./.env; set +a

: "${POSTGRES_USER:?}" "${POSTGRES_PASSWORD:?}" "${SMTP_USER:?}" "${SMTP_PASS:?}"

kubectl apply -f namespace.yaml

kubectl create secret generic postgres-secret -n chatty \
  --from-literal=POSTGRES_DB=chat_app \
  --from-literal=POSTGRES_USER="$POSTGRES_USER" \
  --from-literal=POSTGRES_PASSWORD="$POSTGRES_PASSWORD" \
  --dry-run=client -o yaml | kubectl apply -f -

kubectl create secret generic smtp-secret -n chatty \
  --from-literal=SMTP_USER="$SMTP_USER" \
  --from-literal=SMTP_PASS="$SMTP_PASS" \
  --dry-run=client -o yaml | kubectl apply -f -
