import {filterDeals, itemLabel, windowLabel, torontoClock, DAY_NAMES, DEAL_KINDS, dealComparisons} from "./deals.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const money = x=>x==null?"Check menu":"$"+x.toLocaleString("en-CA",{maximumFractionDigits:2,minimumFractionDigits:x%1?2:0});
const labels={food:"Food",beer:"Beer",wine:"Wine",cocktail:"Cocktails",spirits:"Spirits",nonalcoholic:"Zero-proof",other:"Other"};
const evidence={official:"Venue menu", "venue-listing":"Venue-managed listing",secondary:"External lead"};
const types={"happy-hour":"Happy hour",weekly:"Weekly special","prix-fixe":"Set menu",lunch:"Lunch special",other:"Other"};
export const dealFilters={day:"",time:"",query:"",kind:"",type:"",budget:"",sort:"distance",officialOnly:true,archive:false};
const href=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
const options=(values,chosen)=>values.map(([k,label])=>`<option value="${esc(k)}"${String(chosen)===String(k)?" selected":""}>${esc(label)}</option>`).join("");
const renderItem=x=>`<li><div><span>${esc(x.name)}</span>${x.unit?`<small>${esc(x.unit)}</small>`:""}</div><b>${esc(itemLabel(x))}</b></li>`;
const renderOffer=o=>`<div class="deal-block"><h3>${esc(o.title)}</h3><div class="deal-windows">${o.windows.map(w=>`<span>${esc(windowLabel(w))}</span>`).join("")}</div>
<ul class="deal-items">${o.items.map(renderItem).join("")}</ul>
${o.note?`<p class="deal-terms">${esc(o.note)}</p>`:""}${o.expires?`<p class="deal-terms">Listed through ${esc(o.expires)}</p>`:""}
<div class="deal-source">${href(o.source,evidence[o.evidence])}<span>${o.state==="stale"?"Stale · ":""}Checked ${esc(o.checked)}</span></div></div>`;
const renderVenue=v=>{
 const profile=v.restaurant?`<button data-id="${esc(v.restaurant.id)}" class="deal-name">${esc(v.name)}</button>`:esc(v.name);
 const first=v.offers[0];
 const hide=v.offers.length>1;
 const more=hide?`<details><summary>${v.offers.length-1} more offer${v.offers.length===2?"":"s"}</summary>${v.offers.slice(1).map(renderOffer).join("")}</details>`:"";
 return `<section class="deal-card"><header><div><h2>${profile}</h2><p>${esc(v.address)} · ${v.km.toFixed(1)} km</p></div><div class="deal-from"><small>${v.minPrice==null?"":"Listed from"}</small><b>${esc(money(v.minPrice))}</b></div></header>${renderOffer(first)}${more}</section>`;
};
export function renderDeals(container,{data,rows,origin,radius,filter,legacy=[]}) {
 const clock=torontoClock();
 const f={...filter,day:filter.day===""?undefined:Number(filter.day),radius};
 const results=filterDeals(data,rows,origin,f);
 const counts=results.reduce((acc,v)=>({offers:acc.offers+v.offers.length,items:acc.items+v.offers.reduce((n,o)=>n+o.items.length,0)}),{offers:0,items:0});
 const comparisons=dealComparisons(results,Math.min(radius,10));
 const countText=`${results.length} venues · ${counts.offers} offers · ${counts.items} menu entries`;
 container.innerHTML=`<section class="deal-hero"><div><p class="deal-kicker">Source-checked specials</p><h2>Find the right deal for your day.</h2><p>Browse food and drink prices, weekly offers and published happy hour schedules. All prices CAD. Confirm availability and holiday hours with the venue.</p></div><div class="deal-totals"><b>${results.length}</b><small>matching venues</small></div></section>
 <div class="deal-controls">
 <label class="deal-search">Search<input data-deal-filter="query" type="search" value="${esc(filter.query)}" placeholder="Restaurant, dish or drink"></label>
 <label>Day<select data-deal-filter="day">${options([["","Any day"],...DAY_NAMES.map((d,i)=>[String(i),d])],filter.day)}</select></label>
 <label>Time (ET)<input data-deal-filter="time" type="time" value="${esc(filter.time)}"></label>
 <label>Category<select data-deal-filter="kind">${options([["","All items"],...DEAL_KINDS.map(k=>[k,labels[k]])],filter.kind)}</select></label>
 <label>Offer<select data-deal-filter="type">${options([["","All offers"],...Object.entries(types)],filter.type)}</select></label>
 <label>Listed price<select data-deal-filter="budget">${options([["","Any price"],["5","$5 or less"],["10","$10 or less"],["15","$15 or less"],["20","$20 or less"],["30","$30 or less"]],filter.budget)}</select></label>
 <label>Sort<select data-deal-filter="sort">${options([["distance","Closest first"],["price","Lowest listed price"]],filter.sort)}</select></label>
 <div class="deal-quick"><button type="button" data-deal-now>Today, this time</button><button type="button" data-deal-today>Today</button><button type="button" data-deal-reset>Clear</button></div>
 <label class="deal-toggle"><input type="checkbox" data-deal-filter="officialOnly" ${filter.officialOnly?"checked":""}> Only venue-published menus</label>
 <label class="deal-toggle"><input type="checkbox" data-deal-filter="archive" ${filter.archive?"checked":""}> Include stale research (&gt;90 days)</label>
 </div><p class="deal-scope">${esc(countText)} · Within ${radius} km of ${esc(origin.name)}. ${filter.time?"Schedule match only; not live opening status. ":""}Discounts without a final price are not included in price filters.</p>
 ${comparisons.length?`<section class="deal-compare"><h2>Local price leaders</h2><p>Within ${Math.min(radius,10)} km · exact listed prices, one entry per venue in each category. Portion sizes vary; no assumed savings.</p><div class="deal-compare-grid">${comparisons.map(c=>`<div><h3>${esc(labels[c.kind])}</h3>${c.entries.map(e=>`<div class="deal-compare-row"><div><strong>${esc(e.item.name)}</strong><small>${esc(e.venue.name)} · ${e.venue.km.toFixed(1)} km ${e.item.unit? "· "+esc(e.item.unit):""}</small><small>${href(e.offer.source,"Menu")}</small></div><b>${esc(money(e.item.price))}</b></div>`).join("")}</div>`).join("")}</div></section>`:""}
 <div class="deal-grid">${results.map(renderVenue).join("")||`<section class="deal-empty"><h2>No matching researched offers</h2><p>Try a different day, time, category or radius. New offers are added as venues are checked.</p></section>`}</div>
 ${legacy.length?`<details class="deal-archive"><summary>Historical archive · ${legacy.length} old leads (not current)</summary><p>These records are not comparable to the current venue menus.</p>${legacy.map(d=>`<p>${esc(d[0])} · ${esc(d[3])} · ${href(d[7],"Archive source")}</p>`).join("")}</details>`:""}`;
 container.querySelectorAll("[data-deal-filter]").forEach(el=>{
  el.onchange=()=>{filter[el.dataset.dealFilter]=el.type==="checkbox"?el.checked:el.value;renderDeals(container,{data,rows,origin,radius,filter,legacy});};
 });
 container.querySelector("[data-deal-now]").onclick=()=>{filter.day=String(clock.day);filter.time=clock.time;renderDeals(container,{data,rows,origin,radius,filter,legacy});};
 container.querySelector("[data-deal-today]").onclick=()=>{filter.day=String(clock.day);filter.time="";renderDeals(container,{data,rows,origin,radius,filter,legacy});};
 container.querySelector("[data-deal-reset]").onclick=()=>{Object.assign(filter,dealFilters);renderDeals(container,{data,rows,origin,radius,filter,legacy});};
}
