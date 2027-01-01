import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import {applyMunicipalities,mergeCivic,civicCoverage} from "./civic.js";
import {mergeDirectory} from "./intel.js";
const row={id:"osm-1",name:"Sample Cafe",lat:43.6,lng:-79.6,address:"12 King St",city:""};
const fact={...row,id:"city-1",city:"Toronto",eligibleNew:false,civic:{inspection:{recordId:"1",date:"2026-12-01",status:"Pass"}}};
test("municipal enrichment matches exact name and street but not different branch",()=>{
 const rows=applyMunicipalities([row],{"osm-1":"Toronto"});
 assert.equal(rows[0].city,"Toronto");
 assert.equal(mergeCivic(rows,[fact])[0].civic.inspection.status,"Pass");
 assert.equal(mergeCivic(rows,[{...fact,address:"14 King St"}])[0].civic,undefined);
 assert.equal(mergeCivic(rows,[{...fact,address:"12 Queen St"}])[0].civic,undefined);
 assert.equal(mergeCivic(rows,[{...fact,name:"Not Sample Cafe",eligibleNew:true}]).length,2);
});
test("bundled civic snapshots provide thousands of real matches without replacing existing identities",()=>{
 const gz=n=>JSON.parse(zlib.gunzipSync(fs.readFileSync("public/"+n+".json.gz")));
 const j=n=>JSON.parse(fs.readFileSync("public/"+n+".json"));
 const initial=mergeDirectory([...j("guide").rows,...j("local")],applyMunicipalities(gz("directory").rows,gz("municipalities").cities));
 const enriched=mergeCivic(initial,gz("civic").rows);
 const coverage=civicCoverage(enriched);
 assert.ok(enriched.length>initial.length && coverage.inspections>3000 && coverage.directory>1000 && coverage.websites>3000);
 const ids=new Set(enriched.map(r=>r.id));assert.ok(initial.every(r=>ids.has(r.id)));
 assert.equal(ids.size,enriched.length);
 console.log(JSON.stringify({before:initial.length,after:enriched.length,...coverage}));
});
