"""Follow one flight by polling and print what changes: python3 python/track_flight.py AS65 [YYYY-MM-DD] [--origin SEA]

Python 3.10+, standard library only. Every poll is one lookup; watch_flight.py
does the same job with one request.
"""

import argparse
import json
import os
import re
import sys
import time
from datetime import date, datetime, timezone
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API = os.environ.get("FLIGHTBYTE_API_URL", "https://api.flightbyte.dev/v1")
OVER = {"arrived", "cancelled", "diverted", "redirected"}


def wait_seconds(flight: dict) -> int:
    """Asking more often than the answer is refreshed only spends lookups."""
    departs = datetime.fromisoformat(flight["departure"]["bestTimeUtc"].replace("Z", "+00:00"))
    hours = (departs - datetime.now(timezone.utc)).total_seconds() / 3600
    return 1800 if hours > 24 else 300 if hours > 3 else 60


def local(end: dict) -> str | None:
    times = end["times"]
    best = times.get("actualGate") or times.get("estimatedGate") or times.get("scheduledGate")
    return best["local"][11:16] if best else None


def watched(flight: dict) -> dict:
    departure, arrival = flight["departure"], flight["arrival"]
    return {
        "status": flight["status"]["phase"],
        "departure time": local(departure),
        "departure terminal": departure.get("terminal"),
        "departure gate": departure.get("gate"),
        "arrival time": local(arrival),
        "arrival terminal": arrival.get("terminal"),
        "arrival gate": arrival.get("gate"),
        "baggage belt": arrival.get("baggage"),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Follow one flight by polling")
    parser.add_argument("flight", help="for example AS65")
    parser.add_argument("date", nargs="?", default=date.today().isoformat())
    parser.add_argument("--origin", help="departure airport, when the number flies several legs")
    parser.add_argument("--interval", type=float, help="seconds between lookups, instead of the built-in schedule")
    args = parser.parse_args()
    match = re.fullmatch(r"([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)", args.flight.upper().replace(" ", ""))
    if not match or "FLIGHTBYTE_KEY" not in os.environ:
        parser.error("set FLIGHTBYTE_KEY and pass a flight number such as AS65")
    query = f"?{urlencode({'origin': args.origin})}" if args.origin else ""
    request = Request(
        f"{API}/flights/{match[1]}/{match[2]}/{args.date}{query}",
        headers={"x-api-key": os.environ["FLIGHTBYTE_KEY"], "user-agent": "flight-status-api-examples"},
    )

    last: dict | None = None
    lookups = 0
    while True:
        lookups += 1
        try:
            with urlopen(request, timeout=20) as response:
                flight = json.load(response)
        except HTTPError as error:
            if error.code in (429, 502, 503):
                time.sleep(float(error.headers.get("retry-after") or 5))
                continue
            message = json.load(error).get("message")
            print(f"{error.code}: {'; '.join(message) if isinstance(message, list) else message}", file=sys.stderr)
            return 1
        now = watched(flight)
        for field, value in now.items():
            if last is None and value:
                print(f"{field}: {value}", flush=True)
            elif last is not None and value != last[field]:
                print(f"{field}: {last[field] or 'none'} -> {value or 'none'}", flush=True)
        last = now
        if flight["status"]["phase"] in OVER:
            break
        time.sleep(args.interval if args.interval is not None else wait_seconds(flight))
    print(f"Done after {lookups} lookup{'' if lookups == 1 else 's'}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
