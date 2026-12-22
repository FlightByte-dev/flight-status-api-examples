<p align="center">
  <a href="https://flightbyte.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
      <img src="assets/logo-light.svg" alt="FlightByte" width="340">
    </picture>
  </a>
</p>

<h1 align="center">Flight status API examples</h1>

<p align="center">
  Get live flight status by flight number in curl, Python and Node.js:<br>
  delays, gates, terminals, baggage belts, cancellations and diversions.<br>
  Look a flight up, track it, or get a webhook when it changes. No dependencies.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.10%2B-121212?style=flat-square&logo=python&logoColor=white" alt="Python 3.10+">
  <img src="https://img.shields.io/badge/Node.js-20%2B-121212?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 20+">
  <img src="https://img.shields.io/badge/dependencies-none-EF6A1A?style=flat-square" alt="No dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-121212?style=flat-square" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://flightbyte.dev/docs/flights"><b>Flight docs</b></a> ·
  <a href="https://app.flightbyte.dev/signup?utm_source=github&utm_medium=readme&utm_campaign=flight-status-api-examples"><b>Get a free key</b></a> ·
  <a href="https://flightbyte.dev/docs/reference"><b>API reference</b></a> ·
  <a href="https://t.me/flightbyte"><b>Support</b></a>
</p>

---

These are short, complete programs for the [FlightByte flight status API](https://flightbyte.dev), a REST API that answers with JSON for one flight on one date. Each is one file that uses only the standard library, so you can copy it into your own project.

| | Python | Node.js |
| --- | --- | --- |
| **Look up a flight** | [`python/flight_status.py`](python/flight_status.py) | [`node/flight-status.mjs`](node/flight-status.mjs) |
| **Track it by polling** | [`python/track_flight.py`](python/track_flight.py) | [`node/track-flight.mjs`](node/track-flight.mjs) |
| **Get webhooks instead** | [`python/watch_flight.py`](python/watch_flight.py) | [`node/watch-flight.mjs`](node/watch-flight.mjs) |

## Flight status with curl

[Sign up](https://app.flightbyte.dev/signup?utm_source=github&utm_medium=readme&utm_campaign=flight-status-api-examples) for a key; the free plan needs no card. Then ask for a flight by airline, number and date:

```bash
export FLIGHTBYTE_KEY=your_key

curl "https://api.flightbyte.dev/v1/flights/TK/1/$(date +%F)" -H "x-api-key: $FLIGHTBYTE_KEY"
```

The date is the **local departure date at the origin**, the one printed on the ticket. The answer, shortened:

```json
{
  "flightKey": "TK1:2026-12-22@IST-JFK",
  "status": { "phase": "en_route", "delayed": false, "cancelled": false, "diverted": false },
  "departure": { "airport": { "iata": "IST" }, "gate": "D14", "bestTimeUtc": "2026-12-22T12:21:00.000Z", "delayMinutes": 1 },
  "arrival": { "airport": { "iata": "JFK" }, "terminal": "1", "bestTimeUtc": "2026-12-22T23:36:00.000Z", "delayMinutes": 16 },
  "equipment": { "tailNumber": "TC-LJH", "name": "Boeing 777-300ER" }
}
```

[`curl/flight-status.sh`](curl/flight-status.sh) wraps the same request: `./curl/flight-status.sh TK 1`.

## What the API returns

| Field | What it tells you |
| --- | --- |
| `status.phase` | Where the flight is in its day: `scheduled`, `boarding`, `departed`, `en_route`, `landed`, `arrived`, `cancelled`, `diverted`, `redirected` or `unknown`. Branch on this. |
| `departure`, `arrival` | Airport, terminal and gate on each side, and the baggage belt on arrival |
| `times` | Scheduled, estimated and actual times for the gate and the runway, each in UTC and in the airport's local time |
| `bestTimeUtc` | The best time known now: actual, else estimated, else scheduled |
| `delayMinutes` | Delay at the gate, negative when the flight is early |
| `codeshares`, `operatedBy` | The other flight numbers on the same aircraft, and who flies it |
| `equipment` | Aircraft type and tail number |
| `alternates` | Every leg this flight number flies that day |

A whole recorded answer is in [`test/fixtures/TK1.en-route.json`](test/fixtures/TK1.en-route.json), and every field is in the [flight docs](https://flightbyte.dev/docs/flights#the-snapshot).

## Flight status in Python

```bash
python3 python/flight_status.py AS65 2026-12-21
```

```text
AS65 Alaska Airlines, JNU to ANC: Cancelled
Departure JNU  2026-12-21 15:15 local
Arrival   ANC  2026-12-21 17:08 local
Aircraft  Boeing 737-700 (winglets) Passenger/BBJ1, N644AS

AS65 flies 5 legs on 2026-12-21; pick one with --origin:
    SEA to KTN  07:00
    KTN to WRG  08:59
    WRG to PSG  10:28
    PSG to JNU  11:36
  * JNU to ANC  13:13
```

That is a real answer from December 21, 2026, and it shows an easy mistake to make. **One flight number can fly several legs in a day.** AS65 hops from Seattle to Anchorage in five; the last one was cancelled while the first one landed. Ask for the leg your passenger is on:

```bash
python3 python/flight_status.py AS65 2026-12-21 --origin SEA
```

```text
AS65 Alaska Airlines, SEA to KTN: At the gate
Departure SEA  2026-12-21 07:31 local, 31 min late, gate N9
Arrival   KTN  2026-12-21 08:22 local, 10 min late, gate D1, belt 1
Aircraft  Boeing 737-700 (winglets) Passenger/BBJ1, N644AS
```

Leave the date out for today. Lookups cover a few days back to about two days ahead.

## Flight status in Node.js

The same program with the built-in `fetch`, and the same output:

```bash
node node/flight-status.mjs AS65 --origin SEA
```

## Flight tracking by polling

```bash
node node/track-flight.mjs BA178
```

It prints the flight once, then only what changes:

```text
status: en_route -> arrived
arrival time: 19:57 -> 20:02
baggage belt: none -> 10
```

The script waits as long as the API caches an answer: 30 minutes when departure is more than a day away, 5 minutes until three hours before, then 60 seconds. It also honours `Retry-After` on a `429`. At that pace a three-hour flight takes about 360 lookups from three hours before departure to the gate, and the free plan has 120 a month. That is why the next example exists.

## Flight status webhooks

```bash
node node/watch-flight.mjs AS65 https://yourapp.com/hooks/flights --origin SEA
```

One request, and every gate change, delay, departure, landing, cancellation and baggage belt arrives at your URL as a signed webhook with the old and the new value. A number with several legs and no `--origin` is refused with the list of legs, because watching the wrong aircraft is worse than an error.

For the receiving side, with signature checks in Node.js, Python and Go, see [flightbyte-webhook-examples](https://github.com/FlightByte-dev/flightbyte-webhook-examples). No endpoint yet? The [dashboard](https://app.flightbyte.dev/subscriptions?watch=1&to=receiver) has a test receiver you can point a flight at.

## Errors and rate limits

| Status | What it means | What to do |
| --- | --- | --- |
| `400` | The request is malformed, or a subscription needs `origin` | Read `message`; for legs, read `legs` |
| `401` | The key is missing, wrong or revoked | Check the `x-api-key` header |
| `404` | No such flight on that date, or no leg from that origin | Check the local departure date; the message lists the legs that exist |
| `429` | A quota is used up | Wait for `Retry-After` |
| `502`, `503` | A temporary failure | Retry after a few seconds |

The full list is in the [error docs](https://flightbyte.dev/docs/errors).

## Is there a free flight status API?

Yes, within limits. FlightByte's free plan answers 120 lookups and watches 3 flights a month, webhooks included, with no card and with commercial use allowed. That is enough to build and test an integration, not to run a busy product. The [free flight API comparison](https://flightbyte.dev/free-flight-api) sets it beside the other free tiers and their terms.

## What this API is not for

FlightByte tracks a flight by what the airline and the airport say about it: times, gates, terminals, belts, delays, cancellations. It has no live aircraft positions, no airport departure boards, no fares and no history beyond a few days. If you need one of those, [this comparison of flight data APIs](https://flightbyte.dev/guides/best-flight-data-apis) says which one has it.

## Flight status SDKs

Typed clients for the same API: [Node.js and TypeScript](https://github.com/FlightByte-dev/flightbyte-node), [Python](https://github.com/FlightByte-dev/flightbyte-python), [Go](https://github.com/FlightByte-dev/flightbyte-go), [Ruby](https://github.com/FlightByte-dev/flightbyte-ruby) and [Dart](https://github.com/FlightByte-dev/flightbyte-dart). For Claude, Cursor and other assistants there is an [MCP server](https://github.com/FlightByte-dev/flightbyte-mcp).

## Run the tests

```bash
node test/run.mjs
```

It runs every example in both languages against a local stub of the API and checks that they print the same thing. It needs Node.js and Python, but no key. The stub answers with lookups recorded on December 22, 2026.

## License

[MIT](LICENSE)

<br>

<p align="center">
  <a href="https://flightbyte.dev"><img src="assets/icon.svg" alt="FlightByte" width="36"></a>
  <br>
  <sub><b>FlightByte</b> · Flight intelligence, byte by byte · <a href="https://flightbyte.dev">flightbyte.dev</a></sub>
</p>
