// Dated, source-linked numerical observations. No review text or reviewer identities.
import { evidenceDate, evidenceUrl, canonicalIds } from "./evidence.js";
import { validPlaceId } from "./research.js";
export const OPTIONAL_DIMENSIONS = Object.freeze(["value","specialty","consistency","discovery","service"]);
const DAY = 86400000;
const finite = (x) => Number.isFinite(x);
const clamp = (x, min = 0, max = 100) => Math.max(min, Math.min(max, x));
function host(url) {
  try {
    const u = new URL(url);
    return evidenceUrl(url) ? u.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}
const validDate = (d, now) =>
  evidenceDate(d) &&
  Date.parse(d) <= now;
export function googleReviewUrl(r) {
  return (
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(
      [
        r.name,
        r.address || r.city,
        "Ontario Canada",
        Number.isFinite(r.lat) && Number.isFinite(r.lng)
          ? r.lat + "," + r.lng
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    ) + (validPlaceId(r.googlePlaceId) ? "&query_place_id=" + encodeURIComponent(r.googlePlaceId) : "")
  );
}
export function validRating(x, now = Date.now()) {
  return !!(
    typeof x?.id === "string" && x.id.trim() &&
    typeof x.provider === "string" && x.provider.trim() &&
    (x.upstream == null || (typeof x.upstream === "string" && /^[a-z0-9][a-z0-9 ._-]{0,79}$/i.test(x.upstream))) &&
    host(x.url) &&
    typeof x.rights === "string" &&
    x.rights.trim() &&
    validDate(x.date, now) &&
    (now - Date.parse(x.date)) / DAY <= 730 &&
    finite(x.rating) &&
    x.rating >= 1 &&
    x.rating <= 5 &&
    Number.isInteger(x.count) &&
    x.count > 0 &&
    finite(x.reliability) &&
    x.reliability > 0 &&
    x.reliability <= 1
  );
}
// Source weights are relative, renormalized over observed sources only.
// Direct and mirrored copies of the same review pool are never added together.
export const SOURCE_WEIGHTS = Object.freeze({google:60, opentable:20, tripadvisor:10, yelp:10});
export const sourceKey = x => {
  const key=(x.upstream || host(x.url)).toLowerCase().trim();
  if (/^google(?:[ ._-]*maps)?$/.test(key)) return "google";
  if (/^trip[ ._-]*advisor$/.test(key)) return "tripadvisor";
  if (/^open[ ._-]*table$/.test(key)) return "opentable";
  return key;
};
const sourceWeight = x => SOURCE_WEIGHTS[sourceKey(x)] ?? 10;
const ageDays = (x, now) => (now-Date.parse(x.date))/DAY;
const observationWeight = (x, now) => sourceWeight(x)*x.reliability*(x.count/(x.count+50))*Math.exp(-ageDays(x,now)/365);
export function scoreRatings(rows, data = [], now = Date.now()) {
  const byId = new Map(), canonical = canonicalIds(rows);
  const ambiguous = new Set(rows.filter(r=>r.ratingIdentityUncertain || r.manualEvidence?.status==="verify").map(r=>r.id));
  for (const x of data) {
    if (!validRating(x, now)) continue;
    const id = canonical.get(String(x.id));
    if (id == null || ambiguous.has(id)) continue;
    if (!byId.has(id)) byId.set(id, new Map());
    const records = byId.get(id), publisher = sourceKey(x), previous = records.get(publisher);
    if (!previous || previous.date < x.date || (previous.date===x.date && (previous.reliability < x.reliability || (previous.reliability===x.reliability && previous.count<x.count)))) records.set(publisher,x);
  }
  return rows.map(r=>{
    const sources=[...(byId.get(r.id)?.values() || [])];
    const weights=sources.map(x=>observationWeight(x,now));
    const total=weights.reduce((a,b)=>a+b,0);
    const consensus=total ? sources.reduce((a,x,i)=>a+x.rating*weights[i],0)/total : null;
    // Effective sample is conservative: assume audiences may overlap and use
    // the largest age/reliability-adjusted sample, capped at 1,000.
    const effective=sources.length?Math.max(...sources.map(x=>Math.min(x.count,1000)*x.reliability*Math.exp(-ageDays(x,now)/365))):0;
    const adjusted=consensus==null?null:(consensus*effective+4*30)/(effective+30);
    const score=adjusted==null?null:Math.round(clamp(adjusted*20));
    const dimensions={customer:score};
    for(const k of OPTIONAL_DIMENSIONS){
      const good=sources.map((x,i)=>({value:x.dimensions?.[k],weight:weights[i]})).filter(x=>finite(x.value)&&x.value>=0&&x.value<=100&&x.weight>0);
      dimensions[k]=good.length?good.reduce((a,x)=>a+x.value*x.weight,0)/good.reduce((a,x)=>a+x.weight,0):null;
    }
    const supported=sources.filter(x=>x.count>=30);
    const conflict=supported.length>1&&Math.max(...supported.map(x=>x.rating))-Math.min(...supported.map(x=>x.rating))>=0.7;
    const confidence=!sources.length?"No customer evidence":conflict?"Conflicting sources":effective>=150?"High":effective>=30?"Moderate":"Low";
    const count=sources.length?Math.max(...sources.map(x=>x.count)):0;
    return {...r,score,customerScore:score,dimensions,coverage:sources.length?100:0,confidence,ratingSources:sources,ratingCount:count,adjustedRating:adjusted,consensusRating:consensus,
      ...Object.fromEntries(Object.entries(dimensions).filter(([k])=>k!=="customer").map(([k,v])=>[k,v==null?null:Math.round(v)])),
      ratingStatus:score!=null?"Radar rating":r.guideScore!=null?"Guide selection":"Unrated"};
  });
}

// A gem is high satisfaction with a modest observed audience. Count is an
// attention proxy, never a claim of actual foot traffic. Compare on a single
// upstream pool (Google preferred); no missing review counts are imputed.
export function rankGems(rows, radius=Infinity) {
  return rows.filter(r=>r.km<=radius && r.gem).sort((a,b)=>b.gemScore-a.gemScore || a.km-b.km || a.name.localeCompare(b.name));
}
export function addRatingGems(rows) {
  return rows.map(r=>{
    const x=r.ratingSources?.find(s=>sourceKey(s)==="google") || r.ratingSources?.find(s=>sourceKey(s)==="opentable");
    const google=x&&sourceKey(x)==="google";
    const cap=google?750:300;
    const eligible=!!(x && x.count>=30 && x.count<=cap && x.rating>=4.5 && r.consensusRating>=4.4 && r.confidence!=="Conflicting sources" && !r.ratingIdentityUncertain);
    const gemScore=eligible?Math.round(70*(r.consensusRating-4.4)/0.6+30*(1-Math.log(x.count/30)/Math.log(cap/30))):null;
    return {...r,gem:eligible,gemScore,gemReason:eligible?`${x.rating.toFixed(1)}/5 · ${x.count.toLocaleString()} ${x.upstream || x.provider} ratings · modest review footprint`:null};
  });
}
