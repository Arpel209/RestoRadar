/** Convert authorized Alexandria Maps results to RestoRadar's existing rating format.
 * Never expose a Firecrawl key or raw review author/text in a public artifact. */
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { validPlaceId } from "./research.js";
import { sanitizeMaps } from "./maps-evidence.js";

const readJSON = async p => JSON.parse(await readFile(p, "utf8"));
const norm = s => String(s || "").normalize("NFKD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/['’.]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const name = s => norm(s).replace(/^the /,"");
const street = s => norm(String(s||"").split(",")[0]).replace(/\broad\b/g,"rd").replace(/\bstreet\b/g,"st").replace(/\bavenue\b/g,"ave").replace(/\b(east|west|north|south)\b/g,m=>m[0]);
const tokensMatch = (a,b) => a===b || (Math.min(a.length,b.length)>=8 && (a.startsWith(b+" ") || b.startsWith(a+" ")));
const meters = (a,b) => {
  if (![a.lat,a.lng,b.latitude,b.longitude].every(Number.isFinite)) return Infinity;
  const dlat=(a.lat-b.latitude)*Math.PI/180, dlon=(a.lng-b.longitude)*Math.PI/180;
  const h=Math.sin(dlat/2)**2+Math.cos(a.lat*Math.PI/180)*Math.cos(b.latitude*Math.PI/180)*Math.sin(dlon/2)**2;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));
};
export function matchMaps(place, rows) {
  if (!validPlaceId(place.place_id)) return null;
  const usable=rows.filter(r=>!r.ratingIdentityUncertain && !["closed","exclude","verify"].includes(r.status));
  const byPlace=usable.filter(r=>r.googlePlaceId===place.place_id);
  if (byPlace.length===1) return byPlace[0];
  if (byPlace.length>1) return null;
  const matched=usable.filter(r=>!r.googlePlaceId && tokensMatch(name(r.name),name(place.name)) &&
    /^\d+\s/.test(street(r.address)) && street(r.address)===street(place.address) &&
    meters(r,place)<=100);
  return matched.length===1?matched[0]:null;
}
const day = ms => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).format(ms);
export function buildRecords(results, rows, rights, now=Date.now()) {
  if (typeof rights!=="string" || !rights.trim()) throw Error("Document authorization for published and derived Maps data first");
  const matches = new Map(), ambiguous = new Set(), unmatched = [];
  for (const call of results) {
    if (call.provider!=="firecrawl-maps" || call.capability!=="businesses/search" || call.error) continue;
    const data=call.data;
    if (!Array.isArray(data?.results) || !Number.isFinite(data.observed_at_ms) || data.observed_at_ms>now) throw Error("Invalid search response");
    for (const place of data.results) {
      const row=matchMaps(place,rows);
      if (!row) {unmatched.push(place.place_id);continue;}
      if (!Number.isFinite(place.rating) || place.rating<1 || place.rating>5 || !Number.isInteger(place.review_count)||place.review_count<=0) continue;
      if (matches.has(row.id) && matches.get(row.id).maps.placeId!==place.place_id) {ambiguous.add(row.id);continue;}
      const url="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(row.name)+"&query_place_id="+encodeURIComponent(place.place_id);
      const maps=sanitizeMaps({placeId:place.place_id,featureId:place.feature_id, status:place.business_status, categories:place.categories,address:place.address, hours:place.opening_hours},day(data.observed_at_ms));
      if (!maps) continue;
      const date=day(data.observed_at_ms);
      if (matches.get(row.id)?.date>date) continue;
      matches.set(row.id,{id:row.id,provider:"Firecrawl Maps",upstream:"google-maps",url,rights,date,rating:place.rating,count:place.review_count,reliability:1,maps});
    }
  }
  for (const id of ambiguous) matches.delete(id);
  const details=new Map();
  for(const call of results) {
    if(call.provider!=="firecrawl-maps"||call.error || !["businesses/rating_trend","businesses/reviews"].includes(call.capability))continue;
    const data=call.data;
    if(!data||!Number.isFinite(data.observed_at_ms)||data.observed_at_ms>now)continue;
    const previous=details.get(data.feature_id)||{};
    const sampleDate=day(data.observed_at_ms);
    if(previous.sampleDate && previous.sampleDate>sampleDate)continue;
    const summary=data.summary||{};
    details.set(data.feature_id,{...previous,sampleDate,
      ...(call.capability==="businesses/rating_trend"?{trend:data.months}:{}),
      ...(Number.isFinite(summary.sample_average_rating)?{sample:{size:summary.sample_size,average:summary.sample_average_rating,withText:summary.with_text}}:{})});
  }
  for(const record of matches.values()){
    const detail=details.get(record.maps.featureId);
    if(detail)record.maps=sanitizeMaps({...record.maps,...detail},record.date)||record.maps;
  }
  return {records:[...matches.values()],unmatched:unmatched.length,ambiguous:ambiguous.size};
}
export async function callMaps(capability, options, key, fetcher=fetch) {
  const response=await fetcher("https://api.firecrawl.dev/v2/scrape",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({alexandria:{provider:"firecrawl-maps",capability,options}}),signal:AbortSignal.timeout(45000)});
  if(!response.ok)throw Error("Firecrawl Maps HTTP "+response.status);
  const payload=await response.json();
  const call=payload.data?.alexandria?.[0];
  if(payload.success===false||!call||call.error||!call.data||call.provider!=="firecrawl-maps"||call.capability!==capability)throw Error("Firecrawl Maps response unavailable: "+capability);
  return call;
}
async function cli() {
  const rights=process.env.FIRECRAWL_MAPS_RIGHTS;
  if(!rights?.trim()) throw Error("No publishing authorization configured (FIRECRAWL_MAPS_RIGHTS)");
  const [mode,arg,...rest]=process.argv.slice(2);
  const directory=JSON.parse(gunzipSync(await readFile("public/directory.json.gz")));
  const research=await readJSON("public/local-research.json");
  const byId=new Map(research.records.map(r=>[r.id,r]));
  const rows=[...(await readJSON("public/guide.json")).rows,...await readJSON("public/local.json"),...directory.rows].map(row=>{
    const extra=byId.get(row.id);
    return extra&&name(extra.expectedName)===name(row.name)?{...row,googlePlaceId:extra.googlePlaceId||row.googlePlaceId,ratingIdentityUncertain:extra.ratingIdentityUncertain,status:extra.status,address:extra.address||row.address}:row;
  });
  let calls=[];
  if(mode==="--input") {
    const input=await readJSON(arg);
    calls=input.data?.alexandria||input.alexandria;
    if(!Array.isArray(calls))throw Error("Expected an Alexandria response export");
  } else if(mode==="--query") {
    const key=process.env.FIRECRAWL_API_KEY;
    if(!key)throw Error("FIRECRAWL_API_KEY not configured");
    const pages=Number(rest[0]||1), reviewLimit=Number(rest[1]||0);
    if(!arg||!Number.isInteger(pages)||pages<1||pages>10||!Number.isInteger(reviewLimit)||reviewLimit<0||reviewLimit>5)throw Error("Usage: --query 'restaurants in ...' [pages 1-10] [review sample venues 0-5]");
    let cursor;
    for(let i=0;i<pages;i++){
      const call=await callMaps("businesses/search",{query:arg,country:"ca",limit:20,include_opening_hours:true,...(cursor?{cursor}:{})},key);
      calls.push(call); const next=call.data.next_cursor;
      if(!call.data.has_more||!next||next===cursor)break;cursor=next;
    }
    const matched=buildRecords(calls,rows,rights).records.sort((a,b)=>b.count-a.count).slice(0,reviewLimit);
    for(const r of matched){
      calls.push(await callMaps("businesses/reviews",{feature_id:r.maps.featureId,count:60,sort:"newest"},key));
      calls.push(await callMaps("businesses/rating_trend",{feature_id:r.maps.featureId},key));
    }
  }else throw Error("Use --input path or --query 'restaurants in ...' [pages] [review venues]");
  const output=buildRecords(calls,rows,rights);
  if(!output.records.length)throw Error("No verified matches; existing ratings retained");
  const tmp=await mkdtemp(join(tmpdir(),"restoradar-maps-"));
  try{
    const path=join(tmp,"ratings.json");await writeFile(path,JSON.stringify({records:output.records}));
    const result=spawnSync(process.execPath,["import-ratings.mjs",path],{stdio:"inherit"});
    if(result.status!==0)throw Error("Rating import failed");
  }finally{await rm(tmp,{recursive:true,force:true})}
  console.log("Imported "+output.records.length+" matched venues; "+output.unmatched+" unmatched, "+output.ambiguous+" ambiguous.");
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])cli().catch(e=>{console.error(e.message);process.exitCode=1;});
