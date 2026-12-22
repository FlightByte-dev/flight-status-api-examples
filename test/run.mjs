// Runs every example against a local stub of the API: node test/run.mjs
// The lookups it answers are real ones recorded on December 22, 2026; the
// tracked flight's earlier states are made from the last one.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf8"));
const arrived = fixture("BA178.arrived");
const inAir = structuredClone(arrived);
inAir.status.phase = "en_route";
inAir.arrival.baggage = null;
inAir.arrival.times.estimatedGate = { ...arrived.arrival.times.actualGate, local: "2026-12-21T19:57:00.000" };
inAir.arrival.times.actualGate = null;

const polls = new Map();
const subscriptions = [];
const server = createServer(async (req, res) => {
  const send = (status, body, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
  if (req.headers["x-api-key"] !== "test_key") return send(401, { statusCode: 401, message: "Invalid API key" });
  const url = new URL(req.url, "http://stub");
  const origin = url.searchParams.get("origin");
  if (req.method === "POST" && url.pathname === "/subscriptions") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    if (body.flightNumber === "65" && !body.origin) {
      return send(400, {
        statusCode: 400,
        message: 'AS65 operates 5 legs on 2026-12-21. Pass "origin" to choose one.',
        legs: fixture("AS65.default-leg").alternates.map((leg) => ({ origin: leg.departureIata, destination: leg.arrivalIata, scheduledDepartureLocal: leg.scheduledDepartureLocal })),
      });
    }
    subscriptions.push({ body, idempotencyKey: req.headers["idempotency-key"] });
    return send(201, { id: "sub_test", status: "active", flightKey: "AS65:2026-12-21@SEA-KTN", secret: "whsec_test" });
  }
  if (url.pathname === "/flights/AS/65/2026-12-21") return send(200, fixture(origin === "SEA" ? "AS65.origin-SEA" : "AS65.default-leg"));
  if (url.pathname === "/flights/TK/1/2026-12-22" && !origin) return send(200, fixture("TK1.en-route"));
  if (url.pathname === "/flights/TK/1/2026-12-22") return send(404, { statusCode: 404, message: `TK1 on 2026-12-22 has no leg matching origin=${origin}. Available: IST-JFK.` });
  if (url.pathname === "/flights/BA/178/2026-12-21") {
    // One client per language: in the air, then a full quota window, then arrived.
    const client = req.headers["user-agent"];
    const n = (polls.get(client) ?? 0) + 1;
    polls.set(client, n);
    if (n === 1) return send(200, inAir);
    if (n === 2) return send(429, { statusCode: 429, message: "Quota" }, { "retry-after": "0" });
    return send(200, arrived);
  }
  return send(404, { statusCode: 404, message: "No such flight" });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const env = { ...process.env, FLIGHTBYTE_KEY: "test_key", FLIGHTBYTE_API_URL: `http://127.0.0.1:${server.address().port}` };

const run = (file, args, extra = {}) =>
  new Promise((resolve) => execFile(file, args, { cwd: root, env: { ...env, ...extra }, timeout: 20_000 }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr })));
const both = async (name, args, check) => {
  const [node, python] = await Promise.all([
    run("node", [`node/${name}.mjs`, ...args]),
    run("python3", [`python/${name.replace("-", "_")}.py`, ...args]),
  ]);
  assert.equal(python.stdout, node.stdout, `${name}: Python and Node.js print the same`);
  assert.equal(python.stderr, node.stderr, `${name}: and the same errors`);
  assert.equal(python.code, node.code);
  check(node);
  console.log(`ok  ${name} ${args.join(" ")}`);
};

try {
  await Promise.all([
    both("flight-status", ["AS65", "2026-12-21"], (r) => {
      assert.match(r.stdout, /AS65 Alaska Airlines, JNU to ANC: Cancelled/);
      assert.match(r.stdout, /flies 5 legs on 2026-12-21/);
      assert.match(r.stdout, /\* JNU to ANC {2}13:13/);
    }),
    both("flight-status", ["as 65", "2026-12-21", "--origin", "SEA"], (r) => assert.match(r.stdout, /SEA to KTN: At the gate/)),
    both("flight-status", ["TK1", "2026-12-22"], (r) => assert.match(r.stdout, /In the air[\s\S]*Arrival {3}JFK {2}2026-12-22 18:36 local, 16 min late, terminal 1/)),
    both("flight-status", ["TK1", "2026-12-22", "--origin", "LHR"], (r) => {
      assert.equal(r.code, 1);
      assert.match(r.stderr, /404: .*Available: IST-JFK/);
    }),
    both("track-flight", ["BA178", "2026-12-21", "--interval", "0"], (r) => {
      assert.match(r.stdout, /status: en_route -> arrived\narrival time: 19:57 -> 20:02\nbaggage belt: none -> 10\nDone after 3 lookups/);
    }),
    both("watch-flight", ["AS65", "https://yourapp.com/hooks/flights", "2026-12-21"], (r) => {
      assert.equal(r.code, 1);
      assert.match(r.stderr, /--origin SEA {2}to KTN, 07:00/);
    }),
    both("watch-flight", ["AS65", "https://yourapp.com/hooks/flights", "2026-12-21", "--origin", "SEA"], (r) => assert.match(r.stdout, /Watching AS65:2026-12-21@SEA-KTN \(active\)[\s\S]*whsec_test/)),
    run("sh", ["curl/flight-status.sh", "AS", "65", "2026-12-21", "SEA"]).then((r) => {
      assert.equal(JSON.parse(r.stdout).flightKey, "AS65:2026-12-21@SEA-KTN");
      console.log("ok  curl/flight-status.sh AS 65 2026-12-21 SEA");
    }),
  ]);
  assert.equal(subscriptions.length, 2);
  assert.deepEqual(subscriptions[0], subscriptions[1], "both send the same subscription and Idempotency-Key");
  console.log("All examples passed.");
} finally {
  server.close();
}
