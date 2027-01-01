import {clean,distanceKm} from "./engine.js";
const normalize=s=>clean(s).replace(/[^a-z0-9]/g,"");
export const civicName=s=>normalize(String(s||"").replace(/\s+#\s*\d+.*$/i,"").trim().replace(/\s+(restaurant|restaurants|inc\.?|ltd\.?|limited)$/i,""));
const streetNum=s=>String(s||"").trim().match(/^\d+[a-z]?\b/i)?.[0].toLowerCase()||"";
const streetKey=s=>normalize(String(s||"").replace(/,.*|\b(?:unit|suite|none)\b.*|\b[A-Z]\d[A-Z]\s*\d[A-Z]\d\b/gi,"").replace(/\b(street|avenue|road|drive|boulevard|court|crescent|place)\b/gi,x=>({street:"st",avenue:"ave",road:"rd",drive:"dr",boulevard:"blvd",court:"ct",crescent:"cres",place:"pl"})[x.toLowerCase()]).replace(/\b(north|south|east|west)\b/gi,x=>x[0]));
function addressCompatible(a,b){
  const x=streetNum(a),y=streetNum(b);
  return !x||!y||(x===y&&streetKey(a)===streetKey(b));
}
export function applyMunicipalities(rows,cities={}){
  return rows.map(r=>r.city||!cities[r.id]?r:{...r,city:cities[r.id],area:r.area||cities[r.id],municipalityDerived:true});
}
export function mergeCivic(rows,civic=[]){
  const byName=new Map();
  const result=rows.map(r=>({...r,aliases:[...(r.aliases||[])]}));
  const index=r=>{const key=civicName(r.name);if(!key)return;if(!byName.has(key))byName.set(key,[]);byName.get(key).push(r);};
  result.forEach(index);
  for(const fact of civic){
    if(!fact.id||!fact.name||!Number.isFinite(fact.lat)||!Number.isFinite(fact.lng))continue;
    const candidates=(byName.get(civicName(fact.name))||[]).map(r=>({r,km:distanceKm(r.lat,r.lng,fact.lat,fact.lng)})).filter(({r,km})=>km<=0.12&&addressCompatible(r.address,fact.address)).sort((a,b)=>a.km-b.km);
    const exact=candidates.filter(({r})=>streetKey(r.address)&&streetKey(r.address)===streetKey(fact.address));
    // Allow close exact-name matches only if unique and not contradicted by street number.
    const match=exact.length===1?exact[0].r:exact.length>1?null:candidates.length===1&&candidates[0].km<=0.075?candidates[0].r:null;
    if(!match){
      // Ambiguous near branches are never added as another duplicate or linked to an inspection.
      if(candidates.length||!fact.eligibleNew)continue;
      result.push({...fact,aliases:[],civicMatch:"source listing"});index(result.at(-1));continue;
    }
    match.aliases=[...new Set([...match.aliases,fact.id])];
    match.city ||= fact.city;
    match.area ||= fact.area;
    match.address ||= fact.address;
    match.site ||= fact.site;
    match.phone ||= fact.phone;
    match.civicMatch=exact.length===1?"name and street":"unique close mapped name";
    match.civic??={};
    for(const [kind,value] of Object.entries(fact.civic||{})){
      const prev=match.civic[kind];
      if(kind==="inspection"&&prev&&prev.recordId!==value.recordId){
        // Exact address and newer dated inspection can supersede an older source ID.
        // Same-day conflicts or unconfirmed addresses are withheld.
        if(exact.length===1 && prev.date!==value.date){
          if(value.date>prev.date)match.civic.inspection=value;
          continue;
        }
        match.civicInspectionConflict=true;delete match.civic.inspection;continue;
      }
      if(kind==="inspection"&&match.civicInspectionConflict)continue;
      if(!prev||String(value.date||value.issued||value.edition)>String(prev.date||prev.issued||prev.edition))match.civic[kind]=value;
    }
  }
  return result;
}
export function civicCoverage(rows){
 return {inspections:rows.filter(r=>r.civic?.inspection).length,licences:rows.filter(r=>r.civic?.licence).length,directory:rows.filter(r=>r.civic?.directory).length,websites:rows.filter(r=>r.site).length,cities:rows.filter(r=>r.city).length};
}
export function recentLicenceLeads(rows, now=new Date()){
 const cutoff=new Date(now.getTime()-180*86400000).toISOString().slice(0,10);
 return rows.filter(r=>r.civic?.licence?.issued>=cutoff).sort((a,b)=>b.civic.licence.issued.localeCompare(a.civic.licence.issued));
}
