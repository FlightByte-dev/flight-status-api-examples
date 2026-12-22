"""Be told instead of asking: python3 python/watch_flight.py AS65 https://yourapp.com/hooks/flights [YYYY-MM-DD] [--origin SEA]

Python 3.10+, standard library only. One request; every change then arrives
at the URL as a signed webhook.
"""

import argparse
import json
import os
import re
import sys
from datetime import date
from urllib.error import HTTPError
from urllib.request import Request, urlopen

API = os.environ.get("FLIGHTBYTE_API_URL", "https://api.flightbyte.dev/v1")


def main() -> int:
    parser = argparse.ArgumentParser(description="Watch one flight with a webhook")
    parser.add_argument("flight", help="for example AS65")
    parser.add_argument("webhook_url")
    parser.add_argument("date", nargs="?", default=date.today().isoformat())
    parser.add_argument("--origin", help="departure airport, when the number flies several legs")
    args = parser.parse_args()
    match = re.fullmatch(r"([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)", args.flight.upper().replace(" ", ""))
    if not match or "FLIGHTBYTE_KEY" not in os.environ:
        parser.error("set FLIGHTBYTE_KEY and pass a flight number such as AS65")

    body = {"carrier": match[1], "flightNumber": match[2], "date": args.date, "webhookUrl": args.webhook_url}
    if args.origin:
        body["origin"] = args.origin
    request = Request(
        f"{API}/subscriptions",
        data=json.dumps(body).encode(),
        headers={
            "x-api-key": os.environ["FLIGHTBYTE_KEY"],
            "content-type": "application/json",
            "user-agent": "flight-status-api-examples",
            # The same key returns the same subscription, so a retry never watches the flight twice.
            "idempotency-key": "|".join([match[0], args.date, args.origin or "", args.webhook_url]),
        },
    )
    try:
        with urlopen(request, timeout=20) as response:
            created = json.load(response)
    except HTTPError as error:
        refused = json.load(error)
        message = refused.get("message")
        print(f"{error.code}: {'; '.join(message) if isinstance(message, list) else message}", file=sys.stderr)
        # A number with several legs is refused rather than guessed, and the answer lists them.
        for leg in refused.get("legs", []):
            print(f"  --origin {leg['origin']}  to {leg['destination']}, {leg['scheduledDepartureLocal']}", file=sys.stderr)
        return 1
    print(f"Watching {created['flightKey']} ({created['status']}), subscription {created['id']}")
    if created.get("secret"):
        print(f"Signing secret, shown once: {created['secret']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
