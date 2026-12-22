// Flight status by flight number: node node/flight-status.mjs AS65 [YYYY-MM-DD] [--origin SEA]
// Node.js 20+, no dependencies.
import { parseArgs } from "node:util";

const API = process.env.FLIGHTBYTE_API_URL ?? "https://api.flightbyte.dev/v1";
const KEY = process.env.FLIGHTBYTE_KEY;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { origin: { type: "string" } } });
const match = positionals[0]?.toUpperCase().replace(/\s/g, "").match(/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
if (!match || !KEY) {
  console.error("usage: FLIGHTBYTE_KEY=... node node/flight-status.mjs AS65 [YYYY-MM-DD] [--origin SEA]");
  process.exit(2);
}
const [, carrier, number] = match;
// The date is the local departure date at the origin, not UTC.
const date = positionals[1] ?? new Date().toLocaleDateString("en-CA");

const url = new URL(`${API}/flights/${carrier}/${number}/${date}`);
if (values.origin) url.searchParams.set("origin", values.origin);
const response = await fetch(url, { headers: { "x-api-key": KEY } });
const flight = await response.json();
if (!response.ok) {
  // Every error has the same shape; `message` says what to change.
  console.error(`${response.status}: ${[flight.message].flat().join("; ")}`);
  process.exit(1);
}

const LABELS = {
  scheduled: "Scheduled", boarding: "Boarding", departed: "Left the gate", en_route: "In the air", landed: "Landed",
  arrived: "At the gate", cancelled: "Cancelled", diverted: "Diverted", redirected: "Diverted", unknown: "Unknown",
};

function line(label, end) {
  const t = end.times;
  // The best time known now: actual, else estimated, else scheduled.
  const best = t.actualGate ?? t.estimatedGate ?? t.scheduledGate;
  const where = [end.terminal && `terminal ${end.terminal}`, end.gate && `gate ${end.gate}`, end.baggage && `belt ${end.baggage}`];
  const late = end.delayMinutes;
  const delay = !late ? "on time" : late > 0 ? `${late} min late` : `${-late} min early`;
  const time = best ? `${best.local.slice(0, 16).replace("T", " ")} local` : "no time yet";
  const parts = flight.status.cancelled ? [time] : [time, delay, ...where];
  console.log(`${label.padEnd(10)}${end.airport.iata}  ${parts.filter(Boolean).join(", ")}`);
}

const route = `${flight.departure.airport.iata} to ${flight.arrival.airport.iata}`;
console.log(`${flight.carrier.iata}${flight.flightNumber} ${flight.carrier.name}, ${route}: ${LABELS[flight.status.phase] ?? flight.status.phase}`);
line("Departure", flight.departure);
line("Arrival", flight.arrival);
if (flight.equipment?.name) console.log(`${"Aircraft".padEnd(10)}${[flight.equipment.name, flight.equipment.tailNumber].filter(Boolean).join(", ")}`);

// One number can fly several legs a day. Without --origin you get the default one.
if (!values.origin && flight.alternates?.length > 1) {
  console.log(`\n${carrier}${number} flies ${flight.alternates.length} legs on ${date}; pick one with --origin:`);
  for (const leg of flight.alternates) {
    console.log(`  ${leg.selected ? "*" : " "} ${leg.departureIata} to ${leg.arrivalIata}  ${leg.scheduledDepartureLocal}`);
  }
}
