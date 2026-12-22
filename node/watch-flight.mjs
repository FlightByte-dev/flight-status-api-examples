// Be told instead of asking: node node/watch-flight.mjs AS65 https://yourapp.com/hooks/flights [YYYY-MM-DD] [--origin SEA]
// Node.js 20+, no dependencies. One request; every change then arrives at the URL as a signed webhook.
import { parseArgs } from "node:util";

const API = process.env.FLIGHTBYTE_API_URL ?? "https://api.flightbyte.dev/v1";
const KEY = process.env.FLIGHTBYTE_KEY;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { origin: { type: "string" } } });
const match = positionals[0]?.toUpperCase().replace(/\s/g, "").match(/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
const webhookUrl = positionals[1];
if (!match || !webhookUrl || !KEY) {
  console.error("usage: FLIGHTBYTE_KEY=... node node/watch-flight.mjs AS65 https://yourapp.com/hooks/flights [YYYY-MM-DD] [--origin SEA]");
  process.exit(2);
}
const [, carrier, flightNumber] = match;
const date = positionals[2] ?? new Date().toLocaleDateString("en-CA");

const response = await fetch(`${API}/subscriptions`, {
  method: "POST",
  headers: {
    "x-api-key": KEY,
    "content-type": "application/json",
    // The same key returns the same subscription, so a retry never watches the flight twice.
    "idempotency-key": [carrier + flightNumber, date, values.origin ?? "", webhookUrl].join("|"),
  },
  body: JSON.stringify({ carrier, flightNumber, date, webhookUrl, ...(values.origin ? { origin: values.origin } : {}) }),
});
const body = await response.json();
if (!response.ok) {
  console.error(`${response.status}: ${[body.message].flat().join("; ")}`);
  // A number with several legs is refused rather than guessed, and the answer lists them.
  for (const leg of body.legs ?? []) console.error(`  --origin ${leg.origin}  to ${leg.destination}, ${leg.scheduledDepartureLocal}`);
  process.exit(1);
}
console.log(`Watching ${body.flightKey} (${body.status}), subscription ${body.id}`);
if (body.secret) console.log(`Signing secret, shown once: ${body.secret}`);
