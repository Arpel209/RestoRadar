import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {validWindow,validItem,validOffer,offerState,matchesWindow,filterDeals,windowLabel,torontoClock,itemLabel,dealComparisons} from "./deals.js";
const source="https://example.com/menu";
const daily=[0,1,2,3,4,5,6], weekdays=[1,2,3,4,5];
const offer={id:"happy",title:"Happy hour",type:"happy-hour",source,checked:"2027-01-01",evidence:"official",windows:[{days:weekdays,start:"14:00",end:"17:00"}],items:[{name:"Sliders",kind:"food",price:5,currency:"CAD"},{name:"Wine",kind:"wine",discount:"Half price"}]};
test("schedule follows Toronto time and excludes endpoint",()=>{
 const w=offer.windows[0]; assert(matchesWindow(w,5,"14:00"));assert(!matchesWindow(w,5,"17:00"));assert(!matchesWindow(w,6,"14:00"));assert(!matchesWindow(w,0));assert.equal(windowLabel(w),"Mon–Fri · 2 PM–5 PM");
 assert.deepEqual(torontoClock(new Date("2027-01-02T02:30:00Z")),{date:"2027-01-01",day:5,time:"21:30"});
});
test("explicit midnight crossover uses previous service day; unknown closing is not invented",()=>{
 const w={days:[5],start:"21:00",end:"02:00"};assert(matchesWindow(w,6,"01:30"));assert(!matchesWindow(w,6,"02:00"));assert(!matchesWindow(w,5,"01:30"));
 assert(!matchesWindow({days:[5],start:"21:00",end:"close"},6,"01:00"));
});
test("validates price/discount, source, date, stale and seasonal records",()=>{
 assert(validOffer(offer,"2027-01-01"));assert.equal(offerState(offer,"2027-04-02"),"stale");
 assert.equal(offerState({...offer,expires:"2027-01-02"},"2027-01-03"),"expired");assert.equal(offerState({...offer,starts:"2027-01-02"},"2027-01-01"),"future");
 assert(!validItem({name:"Beer",kind:"beer",price:5,currency:"USD"}));assert(!validWindow({days:[8],start:"15:00",end:"16:00"}));
 assert.equal(itemLabel({price:5.5,qualifier:"from"}),"From $5.50");
});
test("filters distance, day, category and exact listed price; omits closed identities",()=>{
 const venues=[{id:"a",name:"Pub",address:"123 Street",restaurantId:"one",offers:[offer]},{id:"b",name:"Missing",address:"456 Street",restaurantId:"closed",offers:[offer]}];
 const rows=[{id:"one",lat:43.53,lng:-79.61}],origin={lat:43.53,lng:-79.61},now=new Date("2027-01-01T15:00:00Z");
 assert.equal(filterDeals({venues},rows,origin,{day:5,time:"15:00",kind:"food",budget:5},now).length,1);
 assert.equal(filterDeals({venues},rows,origin,{kind:"wine",budget:5},now).length,0);
 assert.equal(filterDeals({venues},rows,origin,{day:6},now).length,0);
});
test("every bundled deal has valid evidence, unique IDs and branch data",()=>{
 const data=JSON.parse(fs.readFileSync("public/deals.json","utf8")), ids=new Set();
 for(const venue of data.venues){assert(venue.id&&venue.name&&venue.address);assert(venue.restaurantId||Number.isFinite(venue.lat)&&Number.isFinite(venue.lng));assert(!ids.has(venue.id));ids.add(venue.id);const offerIds=new Set();for(const o of venue.offers){assert(validOffer(o,"2027-01-02"),venue.name+" "+o.title);assert(!offerIds.has(o.id));offerIds.add(o.id);}}
});

test("Tavily-reviewed branch offers enforce location-specific schedules",()=>{
 const data=JSON.parse(fs.readFileSync("public/deals.json","utf8"));
 const branch=data.venues.find(x=>x.id==="osm-way-32993178");
 const offer=branch.offers[0];
 assert(offer.items.some(x=>x.name==="Original Bellini"&&x.price===5&&x.unit==="2 oz"));
 assert(!offer.windows.some(w=>matchesWindow(w,0,"21:30")));
 assert(offer.windows.some(w=>matchesWindow(w,6,"21:30")));
 const moxies=data.venues.find(x=>x.id==="osm-node-6551293305").offers[0];
 assert(moxies.items.some(x=>x.name==="Espresso martini"&&x.price===5));
 assert(moxies.windows.some(w=>matchesWindow(w,0,"15:00")));
 const keg=data.venues.find(x=>x.id==="osm-way-184016078").offers[0];
 assert(keg.items.every(x=>x.price==null));
 assert(!keg.windows.some(w=>matchesWindow(w,6,"16:30")));
});

test("local prices exclude stale, discounts, from prices and distant offers",()=>{
 const item=(n,p,qualifier)=>({name:n,kind:"food",price:p,currency:"CAD",qualifier});
 const make=(id,km,state,items)=>({id,km,offers:[{...offer,state,items}]});
 const r=dealComparisons([make("one",2,"recent",[item("A",8),item("B",9),item("from",2,"from")]),make("two",1,"recent",[item("C",7)]),make("far",12,"recent",[item("F",1)]),make("stale",1,"stale",[item("S",1)])]);
 assert.deepEqual(r[0].entries.map(e=>e.item.name),["C","A"]);
});

test("Papa Giuseppe weekly deal records preserve official schedules and exact listed terms",()=>{
 const data=JSON.parse(fs.readFileSync("public/deals.json","utf8"));
 const venue=data.venues.find(x=>x.id==="osm-node-1313004755");
 assert.equal(venue.name,"Papa Giuseppe's");
 assert.equal(venue.offers.length,7);
 const offer=Object.fromEntries(venue.offers.map(x=>[x.id,x]));
 assert.equal(offer["mon-prosecco"].items[0].price,7);
 assert.deepEqual(offer["tue-wed-wine"].windows[0].days,[2,3]);
 assert.equal(offer["thu-date-night"].items[0].price,75);
 assert.equal(offer["thu-date-night"].items[0].unit,"for two");
 assert.equal(offer["sun-sangria"].items[0].discount,"$5 off");
 assert.equal(offer["lunch-daily"].items[0].price,16);
 assert.equal(offer["lunch-two"].items[0].price,41);
 assert.deepEqual(offer["lunch-two"].windows[0],{days:[0,1,2,3,4,5,6],start:"11:00",end:"15:00"});
 assert(venue.offers.every(x=>x.source==="https://papagiuseppes.com/menu/"&&x.evidence==="official"));
});
