import test from "node:test";
import assert from "node:assert/strict";
import {
  scoreRatings,
  WEIGHTS,
  googleReviewUrl,
  validRating,
} from "./ratings.js";
import { classifyRankings, groups } from "./rankings.js";
import { index } from "./engine.js";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { mergeDirectory } from "./intel.js";
const now = Date.parse("2027-01-01");
const base = {
  provider: "Licensed source",
  url: "https://reviews.example/venue",
  rights: "Test fixture only",
  date: "2026-12-20",
  reliability: 1,
};
const rows = [
  { id: "a", name: "Restaurant A", cuisine: "Italian" },
  { id: "b", name: "Restaurant B", guideScore: 90, cuisine: "Italian" },
  { id: "c", name: "Restaurant C", cuisine: "Italian" },
  { id: "d", name: "Restaurant D", cuisine: "Italian" },
];
test("unknown listings have no fabricated scores; guide evidence is separate", () => {
  const scored = scoreRatings(rows, [], now);
  assert(scored.every((r) => r.score === null && r.customerScore === null));
  assert.equal(scored[1].guideScore, 90);
  assert.equal(scored[0].ratingStatus, "Unrated");
  assert.match(
    googleReviewUrl({ ...rows[0], lat: 43.5, lng: -79.6 }),
    /google\.com\/maps\/search/,
  );
});
test("higher review volume and recent source support increase confidence", () => {
  const a = { ...base, id: "a", rating: 4.9, count: 30 };
  const b = { ...base, id: "b", rating: 4.7, count: 2000 };
  const c = { ...base, id: "c", rating: 4.9, count: 30, date: "2025-08-01" };
  const scored = scoreRatings(rows, [a, b, c], now);
  assert(scored[1].customerScore > scored[0].customerScore);
  assert(scored[0].customerScore > scored[2].customerScore);
  assert.equal(scored[1].score, null);
  assert.equal(scored[1].coverage, 40);
});
test("complete evidence applies six exact weights, missing evidence stays missing", () => {
  assert.equal(
    Object.values(WEIGHTS).reduce((a, b) => a + b),
    100,
  );
  const source = {
    ...base,
    id: "a",
    rating: 4.7,
    count: 500,
    dimensions: {
      value: 90,
      specialty: 95,
      consistency: 80,
      discovery: 70,
      service: 85,
    },
  };
  const [r] = scoreRatings(rows, [source], now);
  assert.equal(r.coverage, 100);
  assert.equal(
    r.score,
    Math.round(
      Object.entries(WEIGHTS).reduce(
        (sum, [k, w]) => sum + (r.dimensions[k] * w) / 100,
        0,
      ),
    ),
  );
  assert(!validRating({ ...source, rights: "" }, now));
  assert(!validRating({ ...source, date: "2030-01-01" }, now));
});
test("cuisine leaderboards separate independently rated, guide selections and directory leads", () => {
  const guide = JSON.parse(readFileSync("public/guide.json")).rows;
  const data = JSON.parse(gunzipSync(readFileSync("public/directory.json.gz")));
  const scored = scoreRatings(
    index(mergeDirectory(guide, data.rows), now),
    [],
    now,
  );
  assert(scored.length > 10000);
  assert.equal(scored.filter((r) => r.customerScore != null).length, 0);
  const omakase = classifyRankings(scored, "Omakase");
  assert(omakase.guides.length > 0);
  assert.equal(omakase.ranked.length, 0);
  assert(classifyRankings(scored, "Smokehouse & BBQ").total > 0);
  const names = groups.flatMap((g) => g.lists.map((l) => l[0]));
  assert.equal(names.length, new Set(names).size);
});

test("authorized mirrors sharing an upstream review pool are counted once",()=>{
  const a={...base,id:"a",rating:4.8,count:450,upstream:"Example Reviews"};
  const mirror={...a,url:"https://mirror.example/venue",provider:"Mirror",date:"2026-12-25"};
  const separate={...a,url:"https://independent.example/venue",upstream:"Independent",rating:3.8};
  const [result]=scoreRatings(rows,[a,mirror,separate],now);
  assert.equal(result.ratingSources.length,2);
  assert(result.ratingSources.includes(mirror));
  assert.equal(result.confidence,"Conflicting sources");
  assert(!validRating({...a,upstream:"!"},now));
});
