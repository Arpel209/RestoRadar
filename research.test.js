import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {applyResearch,validResearch,validReportedGoogle,validPlaceId} from "./research.js";
import {scoreRatings,googleReviewUrl} from "./ratings.js";
const now="2027-01-02", source="https://example.org/menu";
const base={id:"a",name:"Same Restaurant",address:"1 Main St",features:[]};
const data=(extra={})=>({records:[{id:"a",expectedName:"Same Restaurant",date:"2027-01-01",source,...extra}]});
test("verified manual data improves exact identity without inventing a score",()=>{
  const [row]=applyResearch([base],data({address:"10 Main St",cuisine:"Thai",highlights:["Pad Thai"],name:"New Name",reportedGoogle:{rating:4.6,count:500,qualifier:"exact",source}}),now);
  assert.equal(row.name,"New Name");
  assert.equal(row.address,"10 Main St");
  assert.deepEqual(row.menuHighlights,["Pad Thai"]);
  assert.equal(row.manualEvidence.reportedGoogle.rating,4.6);
  assert.equal(scoreRatings([row],[],Date.parse(now))[0].customerScore,null);
});
test("negative status applies only to the matching restaurant, and aliases are supported",()=>{
  assert.equal(applyResearch([base],data({status:"closed"}),now).length,0);
  assert.equal(applyResearch([{...base,name:"Different Restaurant"}],data({status:"closed"}),now).length,1);
  assert.equal(applyResearch([{...base,id:"canonical",aliases:["a"]}],data({status:"closed"}),now).length,0);
  assert.equal(applyResearch([base],data({status:"verify"}),now).length,1);
});
test("source validation and place identifiers",()=>{
  assert(!validResearch(data({source:"http://example.org/"}).records[0],now));
  assert(!validResearch(data({date:"2028-01-01"}).records[0],now));
  assert(!validReportedGoogle(data({referenceType:"directory",reportedGoogle:{rating:4.6,count:500,qualifier:"exact",source}}).records[0]));
  const googlePlaceId="ChIJ8RnZesdFK4gRS2MRLZitX0Q";
  assert(validPlaceId(googlePlaceId));
  assert.equal(new URL(googleReviewUrl({...base,googlePlaceId})).searchParams.get("query_place_id"),googlePlaceId);
  assert.equal(new URL(googleReviewUrl({...base,googlePlaceId:"untrusted"})).searchParams.get("query_place_id"),null);
});
test("every bundled manual record matches the source directory ID and expected original name",()=>{
  const sourceRows=JSON.parse(gunzipSync(readFileSync("public/directory.json.gz"))).rows;
  const map=new Map(sourceRows.map(x=>[x.id,x]));
  const all=JSON.parse(readFileSync("public/local-research.json"));
  assert.equal(new Set(all.records.map(x=>x.id)).size,all.records.length);
  for(const x of all.records){
    assert(validResearch(x,now),x.id);
    assert.equal(map.get(x.id)?.name,x.expectedName,x.id);
    if(x.reportedGoogle)assert(validReportedGoogle(x),x.id);
  }
  const patched=applyResearch(sourceRows,all,now);
  assert.equal(sourceRows.length-patched.length,all.records.filter(x=>["closed","exclude"].includes(x.status)).length);
});

test("restaurant claims without sample counts are labelled and rebrands cannot inherit rating evidence",()=>{
  const [r]=applyResearch([base],data({ratingIdentityUncertain:true,reportedGoogle:{rating:4.8,count:null,qualifier:"unknown",source}}),now);
  assert.equal(r.manualEvidence.reportedGoogle.count,null);
  const [scored]=scoreRatings([r],[{id:"a",provider:"Authorized",url:source,rights:"Test fixture",date:"2027-01-01",rating:4.8,count:1000,reliability:1}],Date.parse(now));
  assert.equal(scored.customerScore,null);
});

test("confirmed Hexagon closure is removed from live and Michelin listings and future refreshes",()=>{
  const records=JSON.parse(readFileSync("public/local-research.json","utf8"));
  const closure=records.records.find(x=>x.id==="osm-node-300469794");
  assert.equal(closure?.expectedName,"Hexagon");
  assert.equal(closure?.status,"closed");
  const guide=JSON.parse(readFileSync("public/guide.json","utf8"));
  assert(!guide.rows.some(x=>x.name==="Hexagon"));
  const closures=JSON.parse(readFileSync("closures.json","utf8"));
  assert(closures.includes("Hexagon"));
});

test("Capra's Kitchen profile includes official menu highlights and branch hours",()=>{
  const directory=JSON.parse(gunzipSync(readFileSync("public/directory.json.gz")));
  const source=directory.rows.find(x=>x.id==="osm-node-2140248503");
  const research=JSON.parse(readFileSync("public/local-research.json","utf8"));
  const [row]=applyResearch([source],research,"2027-01-02");
  assert.equal(row.name,"Capra's Kitchen");
  assert.equal(row.manualEvidence.address,"1834 Lakeshore Rd W, Mississauga, ON L5J 1J7");
  assert.deepEqual(row.menuHighlights.slice(0,3),["Tagliatelle al Ragù","Spaghetti & Gamberetti","Tortelli"]);
  assert.match(row.manualEvidence.hours,/Tuesday–Wednesday 5–10 PM/);
  assert.match(row.manualEvidence.hours,/Thursday–Friday 11:30 AM–3 PM and 5–10 PM/);
});
