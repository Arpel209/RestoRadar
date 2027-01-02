import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const script = fileURLToPath(new URL("./import-ratings.mjs",import.meta.url));
test("authorized rating import rejects conflicts without changing archive and replays without writes",()=>{
  const cwd=mkdtempSync(join(tmpdir(),"rating-import-"));
  const save=(p,value)=>writeFileSync(join(cwd,p),JSON.stringify(value,null,2)+"\n");
  try {
    mkdirSync(join(cwd,"public"));
    save("public/guide.json",{rows:[{id:"a"}]});save("public/local.json",[]);
    writeFileSync(join(cwd,"public/directory.json.gz"),gzipSync(JSON.stringify({rows:[]})));
    save("public/ratings.json",{records:[]});
    const row={id:"a",provider:"Fixture",url:"https://example.org/a",rights:"Synthetic fixture",date:new Date().toISOString().slice(0,10),rating:4.5,count:30,reliability:1};
    const invoke=rows=>{save("input.json",{records:rows});return spawnSync(process.execPath,[script,"input.json"],{cwd,encoding:"utf8"})};
    let result=invoke([row,row]);assert.equal(result.status,0,result.stderr);
    const target=join(cwd,"public/ratings.json"),original=readFileSync(target,"utf8"),stamp=statSync(target).mtimeMs;
    assert.equal(JSON.parse(original).records.length,1);
    result=invoke([row]);assert.equal(result.status,0,result.stderr);
    assert.equal(statSync(target).mtimeMs,stamp);
    result=invoke([row,{...row,rating:2}]);assert.notEqual(result.status,0);assert.match(result.stderr,/Conflicting rating/);
    assert.equal(readFileSync(target,"utf8"),original);
    result=invoke([{...row,dimensions:["invalid"]}]);assert.notEqual(result.status,0);
    assert.equal(readFileSync(target,"utf8"),original);
    writeFileSync(join(cwd,"public/civic.json.gz"),gzipSync(JSON.stringify({rows:[
      {id:"civic-restaurant",name:"Civic Restaurant",lat:43.54,lng:-79.61,eligibleNew:true},
      {id:"inspection-only",name:"Inspection Only",lat:43.54,lng:-79.61,eligibleNew:false},
    ]})));
    result=invoke([{...row,id:"civic-restaurant"}]);assert.equal(result.status,0,result.stderr);
    const withCivic=readFileSync(target,"utf8");
    assert(JSON.parse(withCivic).records.some(record=>record.id==="civic-restaurant"));
    result=invoke([{...row,id:"inspection-only"}]);assert.notEqual(result.status,0);
    assert.equal(readFileSync(target,"utf8"),withCivic);
  } finally {rmSync(cwd,{recursive:true,force:true})}
});
