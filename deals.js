import { clean, distanceKm } from "./engine.js";

export const DEAL_KINDS = ["food", "beer", "wine", "cocktail", "spirits", "nonalcoholic", "other"];
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DEAL_MAX_AGE = 90;
const safeUrl = (v) => {
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
};
const dateValid = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const minute = v => {
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return null;
  const [h,m] = v.split(":").map(Number);
  return h*60+m;
};
export function torontoClock(now = new Date()) {
  const f = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone:"America/Toronto", year:"numeric",month:"2-digit",day:"2-digit",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).map(x=>[x.type,x.value]));
  return { date: `${f.year}-${f.month}-${f.day}`, day: DAY_NAMES.indexOf(f.weekday), time: `${f.hour}:${f.minute}` };
}
export function validWindow(w) {
  if (!w || !Array.isArray(w.days) || !w.days.length || new Set(w.days).size !== w.days.length || w.days.some(d=>!Number.isInteger(d)||d<0||d>6)) return false;
  const start = minute(w.start), end = minute(w.end);
  return (w.start == null && w.end == null) ||
    ((start !== null || w.start === "open") && (end !== null || w.end === "close") && (start === null || end === null || start !== end));
}
export function validItem(x) {
  if(!x || !DEAL_KINDS.includes(x.kind) || typeof x.name !== "string" || !x.name.trim()) return false;
  if(x.price != null) return Number.isFinite(x.price) && x.price >= 0 && x.currency === "CAD" && !x.discount && (!x.qualifier || x.qualifier==="from");
  if(x.discount != null) return typeof x.discount === "string" && x.discount.trim() && !x.qualifier;
  return x.price == null && x.discount == null;
}
export function validOffer(o, today) {
  return !!(o?.id && o.title && ["happy-hour","weekly","prix-fixe","lunch","other"].includes(o.type) && safeUrl(o.source) && dateValid(o.checked) && o.checked<=today &&
  (!o.starts || dateValid(o.starts)) && (!o.expires || dateValid(o.expires)) && (!o.starts || !o.expires || o.starts<=o.expires) &&
  ["official","venue-listing","secondary"].includes(o.evidence) && Array.isArray(o.windows) && o.windows.length && o.windows.every(validWindow) &&
  Array.isArray(o.items) && o.items.length && o.items.every(validItem));
}
export function offerState(o, date) {
  if (!validOffer(o,date)) return "invalid";
  if (o.starts && date<o.starts) return "future";
  if (o.expires && date>o.expires) return "expired";
  if ((Date.parse(date)-Date.parse(o.checked))/86400000>DEAL_MAX_AGE) return "stale";
  return "recent";
}
// Date and time filters are published schedules, not live seating/open status.
// Unknown open/close is never expanded into the following calendar day.
export function matchesWindow(w, day, time) {
  const hasDay = Number.isInteger(day) && day>=0 && day<=6;
  if (!validWindow(w)) return false;
  const t=minute(time);
  const start=minute(w.start), end=minute(w.end);
  const onDay = !hasDay || w.days.includes(day);
  if(t===null) return onDay;
  if(w.start==null && w.end==null) return onDay;
  if(start!==null && end!==null && end<start) {
    return (onDay && t>=start) || ((!hasDay || w.days.includes((day+6)%7)) && t<end);
  }
  // An open/close boundary is unknown; include in scheduled results only within
  // the known side, and keep the "to close"/"from open" wording visible.
  return onDay && (start===null || t>=start) && (end===null || t<end);
}
export function clockLabel(value) {
  if(value==="open" || value==="close") return value;
  const t=minute(value);
  if(t===null) return "";
  const h=Math.floor(t/60), m=t%60;
  return `${h%12||12}${m?":"+String(m).padStart(2,"0"):""} ${h>=12?"PM":"AM"}`;
}
export function windowLabel(w) {
  const days=new Set(w.days);
  const day=days.size===7?"Daily":days.size===5&&[1,2,3,4,5].every(d=>days.has(d))?"Mon–Fri":days.size===2&&days.has(0)&&days.has(6)?"Sat–Sun":w.days.map(d=>DAY_NAMES[d]).join(", ");
  return day+" · "+(w.start==null?"Time not specified":clockLabel(w.start)+"–"+clockLabel(w.end));
}
export function itemLabel(item) {
  if(item.price!=null) return (item.qualifier==="from"?"From ":"")+"$"+item.price.toLocaleString("en-CA",{maximumFractionDigits:2,minimumFractionDigits:item.price%1?2:0});
  return item.discount || "Price not published";
}
export function filterDeals(data, rows, origin, filter={}, now = new Date()) {
  const today=torontoClock(now).date, byId=new Map();
  for(const row of rows||[]) for(const id of [row.id,...(row.aliases||[])]) byId.set(id,row);
  const result=[];
  const q=clean(filter.query).trim(), budget=Number(filter.budget), hasBudget=filter.budget!==""&&filter.budget!=null&&Number.isFinite(budget)&&budget>=0;
  const radius=Number(filter.radius)||40;
  for(const v of data?.venues||[]) {
    if(!v?.id||!v.name||!v.address||!Array.isArray(v.offers)) continue;
    const row=byId.get(v.restaurantId);
    if(v.restaurantId&&!row) continue; // deleted, closed, or no longer in directory
    if(row?.manualEvidence?.status==="verify" || row?.ratingIdentityUncertain) continue;
    const lat=row?.lat??v.lat, lng=row?.lng??v.lng;
    if(!Number.isFinite(lat)||!Number.isFinite(lng)) continue;
    const km=distanceKm(origin.lat,origin.lng,lat,lng);
    if(km>radius) continue;
    const offers=[];
    for(const o of v.offers) {
      const state=offerState(o,today);
      if(state!=="recent"&&!(filter.archive&&state==="stale")) continue;
      if(filter.type&&o.type!==filter.type) continue;
      if(!o.windows.some(w=>matchesWindow(w,filter.day,filter.time))) continue;
      if(filter.officialOnly&&o.evidence!=="official") continue;
      const venueText=clean([v.name,v.address,o.title,o.note].join(" "));
      const items=o.items.filter(x=>(!filter.kind||x.kind===filter.kind)
        &&(!hasBudget||(x.price!=null&&x.price<=budget))
        &&(!q||venueText.includes(q)||clean(x.name+" "+(x.unit||"")).includes(q)));
      if(!items.length)continue;
      offers.push({...o,items,state});
    }
    if(!offers.length)continue;
    const numeric=offers.flatMap(o=>o.items).filter(i=>i.price!=null).map(i=>i.price);
    result.push({...v,restaurant:row,lat,lng,km,offers,minPrice:numeric.length?Math.min(...numeric):null});
  }
  return result.sort((a,b)=>filter.sort==="price"?(a.minPrice??Infinity)-(b.minPrice??Infinity)||a.km-b.km:a.km-b.km||a.name.localeCompare(b.name));
}

// Compare actual listed prices only; never infer savings or meal size.
export function dealComparisons(venues, nearKm=10) {
 const candidates=venues.filter(v=>v.km<=nearKm);
 const best=(kind)=>candidates.flatMap(v=>v.offers.filter(o=>o.state==="recent"&&o.evidence==="official").flatMap(o=>o.items.filter(x=>x.kind===kind&&x.price!=null&&!x.qualifier).map(item=>({venue:v,offer:o,item})))).sort((a,b)=>a.item.price-b.item.price||a.venue.km-b.venue.km);
 return ["food","nonalcoholic","beer","wine","cocktail"].map(kind=>({kind,entries:best(kind).filter((v,index,all)=>all.findIndex(x=>x.venue.id===v.venue.id)===index).slice(0,3)})).filter(x=>x.entries.length);
}
