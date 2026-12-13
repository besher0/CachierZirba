#!/bin/sh
# Read-only probe. Use a local HTTPS or loopback API URL and send no credentials.
set -eu
if [ "$#" -ne 1 ]; then echo "Usage: check-readiness.sh <api-base-url>" >&2; exit 2; fi
base=${1%/}
case "$base" in
  https://*|http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "Use HTTPS or a loopback HTTP address." >&2; exit 2 ;;
esac
for route in health ready; do
  curl --fail --silent --show-error --connect-timeout 3 --max-time 8 \
    --output /dev/null --write-out "$route status=%{http_code} total_seconds=%{time_total}\n" \
    "$base/$route"
done
