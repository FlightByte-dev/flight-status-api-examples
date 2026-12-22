#!/bin/sh
# Flight status with curl: ./curl/flight-status.sh TK 1848 [YYYY-MM-DD] [ORIGIN]
# The date is the local departure date at the origin; it defaults to today.
set -eu
: "${FLIGHTBYTE_KEY:?Set FLIGHTBYTE_KEY to your API key}"
[ $# -ge 2 ] || { echo "usage: $0 CARRIER NUMBER [YYYY-MM-DD] [ORIGIN]" >&2; exit 2; }

api="${FLIGHTBYTE_API_URL:-https://api.flightbyte.dev/v1}"
url="$api/flights/$1/$2/${3:-$(date +%F)}"
[ $# -lt 4 ] || url="$url?origin=$4"

curl -sS --fail-with-body "$url" -H "x-api-key: $FLIGHTBYTE_KEY"
echo
