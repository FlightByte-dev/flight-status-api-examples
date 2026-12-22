// Follow one flight by polling and print what changes: node node/track-flight.mjs AS65 [YYYY-MM-DD] [--origin SEA]
// Node.js 20+, no dependencies. Every poll is one lookup; watch-flight.mjs does the same job with one request.
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const API = process.env.FLIGHTBYTE_API_URL ?? "https://api.flightbyte.dev/v1";
const KEY = process.env.FLIGHTBYTE_KEY;
const OVER = new Set(["arrived", "cancelled", "diverted", "redirected"]);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { origin: { type: "string" }, interval: { type: "string" } },
});
const match = positionals[0]?.toUpperCase().replace(/\s/g, "").match(/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
if (!match || !KEY) {
  console.error("usage: FLIGHTBYTE_KEY=... node node/track-flight.mjs AS65 [YYYY-MM-DD] [--origin SEA] [--interval SECONDS]");
  process.exit(2);
}
const date = positionals[1] ?? new Date().toLocaleDateString("en-CA");
const url = new URL(`${API}/flights/${match[1]}/${match[2]}/${date}`);
if (values.origin) url.searchParams.set("origin", values.origin);

// Asking more often than the answer is refreshed only spends lookups.
function waitSeconds(flight) {
  if (values.interval) return Number(values.interval);
  const hours = (Date.parse(flight.departure.bestTimeUtc) - Date.now()) / 3_600_000;
  return hours > 24 ? 1800 : hours > 3 ? 300 : 60;
}

const local = (end) => (end.times.actualGate ?? end.times.estimatedGate ?? end.times.scheduledGate)?.local.slice(11, 16);
const watched = (flight) => ({
  status: flight.status.phase,
  "departure time": local(flight.departure),
  "departure terminal": flight.departure.terminal,
  "departure gate": flight.departure.gate,
  "arrival time": local(flight.arrival),
  "arrival terminal": flight.arrival.terminal,
  "arrival gate": flight.arrival.gate,
  "baggage belt": flight.arrival.baggage,
});

let last;
let lookups = 0;
for (;;) {
  const response = await fetch(url, { headers: { "x-api-key": KEY } });
  lookups += 1;
  if ([429, 502, 503].includes(response.status)) {
    await sleep(1000 * Number(response.headers.get("retry-after") ?? 5));
    continue;
  }
  const flight = await response.json();
  if (!response.ok) {
    console.error(`${response.status}: ${[flight.message].flat().join("; ")}`);
    process.exit(1);
  }
  const now = watched(flight);
  for (const [field, value] of Object.entries(now)) {
    if (!last ? value : value !== last[field]) console.log(`${field}: ${last ? `${last[field] ?? "none"} -> ` : ""}${value ?? "none"}`);
  }
  last = now;
  if (OVER.has(flight.status.phase)) break;
  await sleep(1000 * waitSeconds(flight));
}
console.log(`Done after ${lookups} lookup${lookups === 1 ? "" : "s"}.`);
