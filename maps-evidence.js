import { validPlaceId } from "./research.js";

const validDay=s=>typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s));
const text=s=>typeof s==="string"&&s.length<=200?s:null;
const average=x=>Number.isFinite(x)&&x>=1&&x<=5;
const count=x=>Number.isInteger(x)&&x>=0&&x<=60;
export function sanitizeMaps(x, date){
  if(!x||!validDay(date)||!validPlaceId(x.placeId)||!/^0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}$/i.test(x.featureId||""))return null;
  const result={placeId:x.placeId,featureId:x.featureId,
    status:["operational","temporarily_closed","permanently_closed"].includes(x.status)?x.status:null,
    address:text(x.address),categories:Array.isArray(x.categories)?x.categories.map(text).filter(Boolean).slice(0,12):[],
    hours:Array.isArray(x.hours)?x.hours.filter(h=>validDay(h?.date)&&h.date>=date&&Array.isArray(h.hours)).slice(0,7).map(h=>({date:h.date,hours:h.hours.map(text).filter(Boolean).slice(0,5)})):[]};
  if(validDay(x.sampleDate)&&x.sampleDate>=date){
    result.sampleDate=x.sampleDate;
    if(x.sample&&count(x.sample.size)&&x.sample.size>0&&average(x.sample.average)&&count(x.sample.withText)&&x.sample.withText<=x.sample.size)
      result.sample={size:x.sample.size,average:x.sample.average,withText:x.sample.withText};
    if(Array.isArray(x.trend)){
      const trend=x.trend.filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m?.month||"")&&count(m.review_count)&&m.review_count>0&&average(m.average_rating)).map(m=>({month:m.month,review_count:m.review_count,average_rating:m.average_rating})).sort((a,b)=>a.month.localeCompare(b.month));
      if(new Set(trend.map(m=>m.month)).size===trend.length&&trend.reduce((n,m)=>n+m.review_count,0)<=60)result.trend=trend;
    }
  }
  return result;
}
