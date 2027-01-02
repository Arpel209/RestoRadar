import { evidenceDate } from "./evidence.js";
import { clean } from "./engine.js";
export const LORNE_PARK_ORIGIN = Object.freeze({name:"Lorne Park (approx.)",lat:43.53528,lng:-79.61861});
const nameKey = value => clean(value).replace(/[^a-z0-9]/g,"");
const safeUrl = value => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
};
export const validPlaceId = value => typeof value === "string" && /^ChI[A-Za-z0-9_-]{16,}$/.test(value);
export function validResearch(record, now = new Date().toISOString().slice(0,10)) {
  return !!(record?.id && record.expectedName && safeUrl(record.source) &&
    evidenceDate(record.date) &&
    record.date <= now && (!record.status || ["closed","exclude","verify"].includes(record.status)));
}
export function validReportedGoogle(record) {
  const x=record?.reportedGoogle;
  // Restaurant's own public statement; not a licensed rating feed or a ranking input.
  if(!x || record.referenceType && record.referenceType!=="website")return false;
  if(!safeUrl(x.source)||!Number.isFinite(x.rating)||x.rating<1||x.rating>5||
    !Number.isInteger(x.count)||x.count<=0||!["exact","at least"].includes(x.qualifier))return false;
  try{return new URL(x.source).hostname.replace(/^www\./,"")===new URL(record.source).hostname.replace(/^www\./,"");}catch{return false}
}
export function applyResearch(rows, data, now) {
  const byId=new Map();
  for(const r of data?.records||[]) {
    if(!validResearch(r,now))continue;
    const existing=byId.get(r.id);
    if(!existing||existing.date<r.date)byId.set(r.id,r);
  }
  return rows.flatMap(row=>{
    const candidates=[row.id,...(row.aliases||[])].map(id=>byId.get(id)).filter(r=>r&&nameKey(r.expectedName)===nameKey(row.name)).sort((a,b)=>b.date.localeCompare(a.date));
    const e=candidates[0];
    if(!e)return [row];
    if(["closed","exclude"].includes(e.status))return [];
    const fields={};
    for(const k of ["name","address","cuisine","category","hours"])if(typeof e[k]==="string" && e[k].trim())fields[k]=e[k];
    if(safeUrl(e.site))fields.site=e.site;
    if(validPlaceId(e.googlePlaceId))fields.googlePlaceId=e.googlePlaceId;
    const highlights=Array.isArray(e.highlights)?e.highlights.filter(x=>typeof x==="string"&&x.trim()).slice(0,8):[];
    const features=[...new Set([...(row.features||[]),...(Array.isArray(e.features)?e.features.filter(x=>typeof x==="string"):[])])];
    return [{...row,...fields,features,menuHighlights:highlights,ratingIdentityUncertain:e.ratingIdentityUncertain===true,
      manualEvidence:{...e,menu:safeUrl(e.menu)?e.menu:null,reservation:safeUrl(e.reservation)?e.reservation:null,reviewReference:safeUrl(e.reviewReference)?e.reviewReference:null,secondarySource:safeUrl(e.secondarySource)?e.secondarySource:null,reportedGoogle:validReportedGoogle(e)?e.reportedGoogle:null}}];
  });
}
