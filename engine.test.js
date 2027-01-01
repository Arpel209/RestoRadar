import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { index, filter } from "./engine.js";
import { summarize, addSignals } from "./signals.js";
const load = (name) => JSON.parse(readFileSync("public/" + name + ".json"));
const data = [...load("guide").rows, ...load("local")];
const rows = index(data);
test("regional bounds, unique ids and source URLs", () => {
  assert(rows.length >= 80);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  for (const r of rows) {
    assert(r.km >= 0 && r.km <= 40);
    assert.equal(new URL(r.url).protocol, "https:");
    if (r.award) assert.match(r.price, /^[$]{1,4}$/);
    else assert.equal(r.score, null);
  }
});
test("accent folding and cumulative radius/city filters", () => {
  assert(
    filter(rows, { query: "pho", radius: 40 }).some(
      (r) => r.name === "Pho Tien Thanh",
    ),
  );
  assert.equal(
    filter(rows, { city: "Mississauga", radius: 15, query: "dosa" })[0].name,
    "Guru Lukshmi",
  );
  assert.equal(filter(rows, { radius: 10, query: "dosa" }).length, 0);
});
test("stale and conflicting source data reduce confidence", () => {
  const r = { ...rows.find((r) => r.award), date: "2025-01-01" };
  const score = (days, flags = []) =>
    index([{ ...r, flags }], Date.parse(r.date) + 86400000 * days)[0].score;
  assert(score(1) > score(1000));
  assert(score(1) > score(1, ["diff"]));
});
test("events deduplicate titles on each date and carry a source", () => {
  const events = load("events");
  assert.equal(
    new Set(events.map((e) => e.date + e.title.toLowerCase())).size,
    events.length,
  );
  for (const e of events)
    assert(e.url.startsWith("https://") && Number.isFinite(Date.parse(e.date)));
});
const now = Date.parse("2026-03-01");
const sample = (domain, food, date, count = 100) => ({
  url: "https://" + domain + ".example",
  date,
  food,
  count,
  credibility: 0.9,
});
test("trends require two distinct publishers with comparable samples", () => {
  const pair = (d) => [
    sample(d, 95, "2026-02-20"),
    sample(d, 75, "2026-01-20"),
  ];
  assert.equal(summarize([...pair("a"), ...pair("a")], now).trend, "");
  assert.equal(summarize([...pair("a"), ...pair("b")], now).trend, "Improving");
  assert.equal(summarize([sample("a", 95, "2020-01-01")], now).weight, 0);
});
test("gem candidates require credible evidence and a peer cohort", () => {
  const peers = [1, 2, 3, 4, 5].map((id) => ({ ...rows[0], id }));
  const obs = peers.flatMap(({ id }) =>
    ["a", "b"].map((d) => ({
      ...sample(d, 95, "2026-02-20", id === 1 ? 25 : 100),
      id,
    })),
  );
  assert.deepEqual(
    addSignals(peers, obs, now)
      .filter((r) => r.gem)
      .map((r) => r.id),
    [1],
  );
});
