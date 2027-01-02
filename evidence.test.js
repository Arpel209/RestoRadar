import test from "node:test";
import assert from "node:assert/strict";
import { evidenceDate, evidenceUrl, canonicalIds, sourceStatus, coveragePercent } from "./evidence.js";
import { loadEdition } from "./edition.js";
import { scoreRatings, validRating } from "./ratings.js";
import { validResearch } from "./research.js";
import { sanitizeMaps } from "./maps-evidence.js";
const now=Date.parse("2027-01-02");
const rating={id:"alias",provider:"Fixture",url:"https://example.org/rating",rights:"Test only",date:"2027-01-01",rating:4.8,count:400,reliability:1};
test("strict dates and credential-free provenance",()=>{
  assert(!evidenceDate("2026-02-30"));
  assert(!evidenceDate("2027-01-32"));
  assert(evidenceDate("2024-02-29"));
  assert(!evidenceUrl("https://secret@example.org/"));
  assert(!validRating({...rating,date:"2026-02-30"},now));
  assert(!validRating({...rating,url:"https://secret@example.org"},now));
  assert(!validResearch({id:"a",expectedName:"Example",date:"2026-02-30",source:"https://example.org"},"2027-01-02"));
  assert.equal(sanitizeMaps({placeId:"ChIabcdefghijklmnop",featureId:"0x1:0x2"},"2026-02-30"),null);
});
test("conflicting aliases never attach ratings to either branch",()=>{
  const rows=[{id:"a",aliases:["alias"]},{id:"b",aliases:["alias"]}];
  assert(!canonicalIds(rows).has("alias"));
  assert(scoreRatings(rows,[rating],now).every(r=>r.customerScore===null));
  assert(scoreRatings(rows.slice(0,1),[rating],now)[0].customerScore!==null);
});
test("optional feed degradation is explicit; required source failure is fatal",async()=>{
  const read=async n=>{if(n==="guide")return {rows:[]};throw Error("offline")};
  const result=await loadEdition(["guide","ratings","deals"],read);
  assert.deepEqual(result,{values:[{rows:[]},{records:[]},{venues:[]}],unavailable:["deals","ratings"]});
  await assert.rejects(loadEdition(["directory"],read),/Required edition source unavailable/);
});
test("source age and coverage have honest empty states",()=>{
  assert.equal(sourceStatus("2027-01-01","2027-01-02",14),"Recent snapshot");
  assert.equal(sourceStatus("2026-01-01","2027-01-02",14),"Older snapshot");
  assert.equal(sourceStatus(null,"2027-01-02",14),"Unknown");
  assert.equal(coveragePercent(0,0),0);
  assert.equal(coveragePercent(10,40),25);
});
