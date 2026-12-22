"""Flight status by flight number: python3 python/flight_status.py AS65 [YYYY-MM-DD] [--origin SEA]

Python 3.10+, standard library only.
"""

import argparse
import json
import os
import re
import sys
from datetime import date
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API = os.environ.get("FLIGHTBYTE_API_URL", "https://api.flightbyte.dev/v1")

LABELS = {
    "scheduled": "Scheduled", "boarding": "Boarding", "departed": "Left the gate", "en_route": "In the air",
    "landed": "Landed", "arrived": "At the gate", "cancelled": "Cancelled", "diverted": "Diverted",
    "redirected": "Diverted", "unknown": "Unknown",
}


def get_flight(carrier: str, number: str, day: str, origin: str | None = None) -> dict:
    query = f"?{urlencode({'origin': origin})}" if origin else ""
    request = Request(
        f"{API}/flights/{carrier}/{number}/{day}{query}",
        headers={"x-api-key": os.environ["FLIGHTBYTE_KEY"], "user-agent": "flight-status-api-examples"},
    )
    with urlopen(request, timeout=20) as response:
        return json.load(response)


def line(label: str, end: dict, cancelled: bool) -> str:
    times = end["times"]
    # The best time known now: actual, else estimated, else scheduled.
    best = times.get("actualGate") or times.get("estimatedGate") or times.get("scheduledGate")
    late = end.get("delayMinutes") or 0
    delay = "on time" if late == 0 else f"{late} min late" if late > 0 else f"{-late} min early"
    parts = [f"{best['local'][:16].replace('T', ' ')} local" if best else "no time yet"]
    if not cancelled:
        parts.append(delay)
        parts += [f"{name} {end[key]}" for name, key in (("terminal", "terminal"), ("gate", "gate"), ("belt", "baggage")) if end.get(key)]
    return f"{label:<10}{end['airport']['iata']}  {', '.join(parts)}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Flight status by flight number")
    parser.add_argument("flight", help="for example AS65")
    # The date is the local departure date at the origin, not UTC.
    parser.add_argument("date", nargs="?", default=date.today().isoformat())
    parser.add_argument("--origin", help="departure airport, when the number flies several legs")
    args = parser.parse_args()
    match = re.fullmatch(r"([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)", args.flight.upper().replace(" ", ""))
    if not match or "FLIGHTBYTE_KEY" not in os.environ:
        parser.error("set FLIGHTBYTE_KEY and pass a flight number such as AS65")
    carrier, number = match.groups()

    try:
        flight = get_flight(carrier, number, args.date, args.origin)
    except HTTPError as error:
        # Every error has the same shape; `message` says what to change.
        message = json.load(error).get("message")
        print(f"{error.code}: {'; '.join(message) if isinstance(message, list) else message}", file=sys.stderr)
        return 1

    status, departure, arrival = flight["status"], flight["departure"], flight["arrival"]
    route = f"{departure['airport']['iata']} to {arrival['airport']['iata']}"
    label = LABELS.get(status["phase"], status["phase"])
    print(f"{flight['carrier']['iata']}{flight['flightNumber']} {flight['carrier']['name']}, {route}: {label}")
    print(line("Departure", departure, status["cancelled"]))
    print(line("Arrival", arrival, status["cancelled"]))
    equipment = flight.get("equipment") or {}
    if equipment.get("name"):
        print(f"{'Aircraft':<10}{', '.join(filter(None, [equipment['name'], equipment.get('tailNumber')]))}")

    # One number can fly several legs a day. Without --origin you get the default one.
    legs = flight.get("alternates") or []
    if not args.origin and len(legs) > 1:
        print(f"\n{carrier}{number} flies {len(legs)} legs on {args.date}; pick one with --origin:")
        for leg in legs:
            print(f"  {'*' if leg['selected'] else ' '} {leg['departureIata']} to {leg['arrivalIata']}  {leg['scheduledDepartureLocal']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
