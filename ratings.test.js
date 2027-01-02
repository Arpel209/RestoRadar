import test from "node:test";
import assert from "node:assert/strict";
import {
  scoreRatings,
  addRatingGems, rankGems,
  googleReviewUrl,
  validRating,
} from "./ratings.js";
import { classifyRankings, groups } from "./rankings.js";
import { index } from "./engine.js";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { mergeDirectory } from "./intel.js";
import { mergeCivic, applyMunicipalities } from "./civic.js";
import { applyResearch, LORNE_PARK_ORIGIN } from "./research.js";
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
  assert.equal(scored[1].score, scored[1].customerScore);
  assert.equal(scored[1].coverage, 100);
});
test("optional dimensions are reported independently and do not change the Radar score", () => {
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
  assert.equal(r.score, scoreRatings(rows,[{...source,dimensions:undefined}],now)[0].score);
  assert.equal(r.value,90);
  assert.equal(scoreRatings(rows,[{...source,dimensions:undefined}],now)[0].value,null);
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

test("public seed has matched IDs, no duplicate pools, and at least ten actual gem candidates",()=>{
  const research=JSON.parse(readFileSync("public/local-research.json"));
  const sources=JSON.parse(readFileSync("public/ratings.json")).records;
  const directory=JSON.parse(gunzipSync(readFileSync("public/directory.json.gz"))).rows;
  const {rows:guide}=JSON.parse(readFileSync("public/guide.json"));
  const civic=JSON.parse(gunzipSync(readFileSync("public/civic.json.gz")));
  const municipalities=JSON.parse(gunzipSync(readFileSync("public/municipalities.json.gz")));
  const local=JSON.parse(readFileSync("public/local.json"));
  const combined=applyResearch(mergeCivic(mergeDirectory([...guide,...local],applyMunicipalities(directory,municipalities.cities),research,"2027-01-02"),civic.rows),research,"2027-01-02");
  const mapped=index(combined,Date.parse("2027-01-02"),LORNE_PARK_ORIGIN);
  const scored=addRatingGems(scoreRatings(mapped,sources,Date.parse("2027-01-02")));
  assert(sources.length>=135);
  assert(new Set(sources.map(x=>[x.id,x.upstream,x.date].join("|"))).size===sources.length);
  assert(sources.every(x=>validRating(x,Date.parse("2027-01-02"))));
  const gems=rankGems(scored,40);
  assert(gems.length>=10, "Only "+gems.length+" gems");
  assert(gems.every(x=>x.ratingCount>=30&&x.gemReason&&x.score!=null));
  assert(scored.filter(r=>r.score!=null).length>=70);
  assert(gems.filter(r=>r.km<=5).length>=10);
  assert(!scored.find(r=>r.name==="Hexagon"&&r.score!=null));
});
test("tiny conflicting sample is downweighted; supported disagreement is flagged",()=>{
  const a={...base,id:"a",upstream:"Google",rating:4.8,count:400};
  const b={...base,id:"a",upstream:"Tripadvisor",rating:1,count:1};
  const [r]=scoreRatings(rows,[a,b],now);
  assert(r.consensusRating>4.7);
  assert.notEqual(r.confidence,"Conflicting sources");
  assert.equal(scoreRatings(rows,[a,{...b,count:100}],now)[0].confidence,"Conflicting sources");
});

test("Google Maps and Google aliases cannot double-count",()=>{
  const a={...base,id:"a",upstream:"google-maps",rating:4.5,count:300};
  const b={...a,upstream:"Google",date:"2026-12-25",url:"https://mirror.example/a",rating:4.6};
  assert.equal(scoreRatings(rows,[a,b],now)[0].ratingSources.length,1);
});
