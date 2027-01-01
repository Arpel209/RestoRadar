import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { index, filter, distanceKm, foodTier } from "./engine.js";
import { summarize, addSignals } from "./signals.js";
const load = (name) => JSON.parse(readFileSync("public/" + name + ".json"));
const data = [...load("guide").rows, ...load("local")];
const rows = index(data);

test("regional bounds, unique clean ids, features and source URLs", () => {
  assert(rows.length >= 80);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  for (const r of rows) {
    assert(r.km >= 0 && r.km <= 40);
    assert.match(r.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(new URL(r.url).protocol, "https:");
    assert(r.features.every((f) => f && f === f.trim()));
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

test("Michelin star tiers are differentiated and outrank Bib Gourmand", () => {
  assert(foodTier("3 Stars") > foodTier("2 Stars"));
  assert(foodTier("2 Stars") > foodTier("1 Star"));
  assert(foodTier("1 Star") > foodTier("Bib Gourmand"));
  assert(foodTier("Bib Gourmand") > foodTier("Selected"));
  const sameDate = Date.parse("2025-09-20");
  const dated = index(
    rows.filter((r) => r.award && r.date === "2025-09-18"),
    sameDate,
  );
  const minStar = Math.min(
    ...dated.filter((r) => r.award.includes("Star")).map((r) => r.score),
  );
  const maxBib = Math.max(
    ...dated.filter((r) => r.award === "Bib Gourmand").map((r) => r.score),
  );
  assert(minStar > maxBib, `expected ${minStar} > ${maxBib}`);
});

test("custom origin recalculates distances accurately", () => {
  const toronto = { name: "Downtown Toronto", lat: 43.6532, lng: -79.3832 };
  const reindexed = index(data, Date.now(), toronto);
  const alo = reindexed.find((r) => r.name === "Alo");
  assert(alo.km < 3);
  assert(distanceKm(43.5515, -79.5868, 43.5515, -79.5868) === 0);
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

test("signals normalize www. hostnames consistently and handle even medians", () => {
  const peers = [1, 2, 3, 4, 5, 6].map((id) => ({ ...rows[0], id }));
  const counts = { 1: 45, 2: 80, 3: 100, 4: 120, 5: 140, 6: 160 };
  const obs = peers.flatMap(({ id }) => [
    {
      ...sample(id === 1 ? "www.a" : "a", 95, "2026-02-20", counts[id]),
      id,
    },
    {
      ...sample("b", 95, "2026-02-20", counts[id]),
      id,
    },
  ]);
  // Median of [45, 80, 100, 120, 140, 160] is (100 + 120) / 2 = 110; half is 55.
  assert.deepEqual(
    addSignals(peers, obs, now)
      .filter((r) => r.gem)
      .map((r) => r.id),
    [1],
  );
});
