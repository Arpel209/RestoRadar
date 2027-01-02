import { test } from "node:test";
import assert from "node:assert/strict";
import { matchMaps, buildRecords, callMaps } from "./firecrawl-maps.mjs";
import { sanitizeMaps } from "./maps-evidence.js";
import { scoreRatings } from "./ratings.js";
const date="2027-01-02",now=Date.parse(date+"T14:00:00Z"), observed_at_ms=now-1000;
const place={place_id:"ChIJexamplefixture0123456789",feature_id:"0xabc:0x123",name:"The Sample Cafe",address:"14 Sample Rd E, Mississauga, Ontario",latitude:43.55,longitude:-79.58,rating:4.6,review_count:190,business_status:"operational",categories:["Cafe"],opening_hours:[{date,hours:["9 AM–5 PM"]}],price_level:null};
const row={id:"branch-a",name:"Sample Cafe",address:"14 Sample Road East, Mississauga",lat:43.5501,lng:-79.58,cuisine:"Cafe"};
const search={provider:"firecrawl-maps",capability:"businesses/search",data:{observed_at_ms,results:[place]}};
const trend={provider:"firecrawl-maps",capability:"businesses/rating_trend",data:{observed_at_ms,feature_id:place.feature_id,months:[{month:"2026-12",average_rating:4.7,review_count:40},{month:"2027-01",average_rating:4.4,review_count:20}],summary:{sample_average_rating:4.6,sample_size:60,with_text:32}}};
const reviews={provider:"firecrawl-maps",capability:"businesses/reviews",data:{observed_at_ms,feature_id:place.feature_id,reviews:[{text:"PRIVATE EXAMPLE",author_name:"Sample Name"}],summary:{sample_average_rating:4.6,sample_size:60,with_text:32}}};
test("match only the same branch, require address and distance when no place ID",()=>{
  assert.equal(matchMaps(place,[row]).id,row.id);
  assert.equal(matchMaps(place,[{...row,address:"15 Sample Road East"}]),null);
  assert.equal(matchMaps(place,[{...row,lat:44}]),null);
  assert.equal(matchMaps(place,[row,{...row,id:"duplicate"}]),null);
  assert.equal(matchMaps(place,[{...row,ratingIdentityUncertain:true}]),null);
  assert.equal(matchMaps(place,[{...row,googlePlaceId:place.place_id}]).id,row.id);
});
test("licensed import retains aggregate, dated hours, review sample and trend; no review text or author",()=>{
  assert.throws(()=>buildRecords([search],[row],"",now),/authorization/);
  const output=buildRecords([search,reviews,trend],[row],"Synthetic license fixture",now);
  assert.equal(output.records.length,1);
  const r=output.records[0]; assert.equal(r.count,190); assert.equal(r.rating,4.6);
  assert.equal(r.maps.sample.size,60); assert.equal(r.maps.trend.length,2);
  assert.equal(r.maps.hours[0].date,date);
  assert.equal(r.upstream,"google-maps");
  assert.doesNotMatch(JSON.stringify(output),/PRIVATE EXAMPLE|Sample Name/);
  assert.equal(scoreRatings([row],[r],now)[0].ratingStatus,"Customer only");
});
test("invalid observations cannot create bogus sample trends or rating records",()=>{
  const bad={...place,rating:8};
  assert.equal(buildRecords([{...search,data:{...search.data,results:[bad]}}],[row],"fixture",now).records.length,0);
  const invalid=sanitizeMaps({placeId:place.place_id,featureId:place.feature_id,sampleDate:date,trend:[{month:"2026-12",average_rating:4.7,review_count:40},{month:"2027-01",average_rating:4.4,review_count:40}]},date);
  assert.equal(invalid.trend,undefined);
});
test("API client checks provider error even when HTTP succeeds",async()=>{
  await assert.rejects(callMaps("businesses/search",{},"fixture",async()=>({ok:true,json:async()=>({success:true,data:{alexandria:[{provider:"firecrawl-maps",capability:"businesses/search",error:{code:"terms_required"}}]}})})),/unavailable/);
});
