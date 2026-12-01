#!/usr/bin/env bash
# Local development only. Keep the Codespaces port private.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
export EVENTHUB_DATA="${EVENTHUB_DATA:-$PWD/data/demo}"
mkdir -p "$EVENTHUB_DATA"
if [[ ! -s "$EVENTHUB_DATA/admin-password" ]]; then
  openssl rand -hex 18 > "$EVENTHUB_DATA/admin-password"
fi
export ADMIN_EMAIL=admin@example.test
ADMIN_PASSWORD=$(cat "$EVENTHUB_DATA/admin-password")
export ADMIN_PASSWORD ASPNETCORE_ENVIRONMENT=Development
echo "Administrator: $ADMIN_EMAIL"
echo "Private password file: $EVENTHUB_DATA/admin-password"
exec dotnet run --project src/EventHub --urls http://0.0.0.0:5080
