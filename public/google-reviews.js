// On-demand official Google Places UI Kit. No review data is extracted or archived.
const byId = (id) => document.getElementById(id);
const priority = [
  {
    "id": "kaiseki-yu-zen-hashimoto",
    "name": "Kaiseki Yu-zen Hashimoto",
    "address": "6 Garamond Ct., Toronto, M3C 1Z5, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/north-york/kaiseki-yu-zen-hashimoto"
  },
  {
    "id": "kappo-sato",
    "name": "Kappo Sato",
    "address": "575 Mount Pleasant Rd., Toronto, M4S 2M5, Canada",
    "source": "https://restaurantguru.com/Kappo-Sato-Toronto"
  },
  {
    "id": "hexagon",
    "name": "Hexagon",
    "address": "210 Lakeshore Rd. E., Oakville, L6M 3R7, Canada",
    "source": "https://wanderlog.com/place/details/1975232/hexagon-restaurant"
  },
  {
    "id": "alo",
    "name": "Alo",
    "address": "3rd Floor, 163 Spadina Ave., Toronto, M5V 2L6, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/chinatown/alo"
  },
  {
    "id": "akin-1212180",
    "name": "aKin",
    "address": "51 Colborne St., Toronto, M5E 1E3, Canada",
    "source": "https://torontolocal.biz/business/akin/"
  },
  {
    "id": "enigma-yorkville",
    "name": "Enigma Yorkville",
    "address": "23 St. Thomas St., Toronto, M5S 3E7, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/yorkville/enigma-yorkville"
  },
  {
    "id": "sushi-masaki-saito",
    "name": "Sushi Masaki Saito",
    "address": "88 Avenue Rd., Toronto, M5R 2H2, Canada",
    "source": "https://streetsoftoronto.com/streats/sushi-masaki-saito/"
  },
  {
    "id": "shoushin",
    "name": "Shoushin",
    "address": "3328 Yonge St., Toronto, M4N 2M4, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/midtown/shoushin"
  },
  {
    "id": "danico",
    "name": "DaNico",
    "address": "440 College St., Toronto, M5T 1T3, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/little-italy/danico"
  },
  {
    "id": "edulis",
    "name": "Edulis",
    "address": "169 Niagara St., Toronto, M5V 1C9, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/king-west/edulis"
  },
  {
    "id": "osteria-giulia",
    "name": "Osteria Giulia",
    "address": "134 Avenue Rd., Toronto, M5R 2H6, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/yorkville/osteria-giulia"
  },
  {
    "id": "don-alfonso-1890-toronto",
    "name": "Don Alfonso 1890",
    "address": "1 Harbour Sq., Toronto, M5J 1A6, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/waterfront/don-alfonso-1890"
  },
  {
    "id": "quetzal",
    "name": "Quetzal",
    "address": "419 College St., Toronto, M5T 1T1, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/little-italy/quetzal"
  },
  {
    "id": "aburi-hana",
    "name": "Aburi Hana",
    "address": "102 Yorkville Ave., Toronto, M5R 1B9, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/yorkville/aburi-hana"
  },
  {
    "id": "restaurant-20-victoria",
    "name": "Restaurant 20 Victoria",
    "address": "20 Victoria St., Unit 100, Toronto, M5C 2A1, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/financial-district/restaurant-20-victoria"
  }
];
const query = byId("query");
const key = byId("key");
const status = byId("status");
const loadButton = byId("load");
const results = byId("results");
const detail = byId("detail");
const maps = byId("maps");
let libraryPromise;
let configuredKey;
let activeRequest = 0;
let selectedPlaceId = '';
const validPlaceId = value => typeof value==='string' && /^ChI[A-Za-z0-9_-]{16,}$/.test(value);
function updateMapLink() {
  maps.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query.value.trim() || "restaurants Ontario Canada") + (selectedPlaceId ? "&query_place_id="+encodeURIComponent(selectedPlaceId) : "");
}
function choose(text, placeId) {
  selectedPlaceId=validPlaceId(placeId)?placeId:'';
  query.value = text;
  updateMapLink();
  activeRequest++;
  results.replaceChildren();
  detail.replaceChildren();
  status.textContent = "";
}
function loadPlaces(apiKey) {
  if (libraryPromise) {
    if (apiKey !== configuredKey) return Promise.reject(new Error("Reload the page to use a different API key."));
    return libraryPromise;
  }
  configuredKey = apiKey;
  // Load asynchronously, only after a user's explicit request.
  libraryPromise = new Promise((resolve, reject) => {
    const callback = "__restoGoogleReady";
    let finished = false;
    const finish = (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      delete window[callback];
      if (err) reject(err); else resolve();
    };
    const timeout = setTimeout(() => finish(new Error("Google Maps did not respond.")), 20000);
    window[callback] = () => finish();
    window.gm_authFailure = () => {
      finish(new Error("Google rejected the API key."));
      status.textContent = "Google rejected the API key. Check API activation, allowed referrers and billing, or open Google Maps.";
    };
    const script = document.createElement("script");
    const params = new URLSearchParams({ key: apiKey, callback, loading: "async", v: "weekly" });
    script.src = "https://maps.googleapis.com/maps/api/js?" + params.toString();
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.onerror = () => finish(new Error("Google Maps could not load."));
    document.head.append(script);
  }).then(() => google.maps.importLibrary("places"));
  return libraryPromise;
}
function showPlaces(text, requestId) {
  if (requestId !== activeRequest) return;
  const search = document.createElement("gmp-place-search");
  search.setAttribute("selectable", "");
  const all = document.createElement("gmp-place-all-content");
  const request = document.createElement("gmp-place-text-search-request");
  request.setAttribute("max-result-count", "5");
  request.textQuery = text;
  search.append(all, request);
  search.addEventListener("gmp-load", () => {
    if (requestId === activeRequest) status.textContent = "Select the matching restaurant and verify its street address.";
  });
  search.addEventListener("gmp-error", () => {
    if (requestId === activeRequest) status.textContent = "Google could not return results. Check your key or use the Google Maps link.";
  });
  search.addEventListener("gmp-select", (event) => {
    if (requestId !== activeRequest || !event.place) return;
    const widget = document.createElement("gmp-place-details");
    const selection = document.createElement("gmp-place-details-place-request");
    selection.place = event.place;
    widget.append(selection, document.createElement("gmp-place-all-content"));
    detail.replaceChildren(widget);
    widget.addEventListener("gmp-load", () => widget.scrollIntoView({block:"start",behavior:"smooth"}));
  });
  results.replaceChildren(search);
}
query.addEventListener("input", () => { selectedPlaceId=""; activeRequest++; results.replaceChildren(); detail.replaceChildren(); status.textContent=""; updateMapLink(); });
byId("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = query.value.trim(), apiKey = key.value.trim(), placeId=selectedPlaceId;
  if (!text || !apiKey) {
    status.textContent = "Enter a browser API key to view reviews here, or use the free Google Maps link above.";
    return;
  }
  const requestId = ++activeRequest;
  results.replaceChildren(); detail.replaceChildren();
  loadButton.disabled = true;
  status.textContent = "Requesting live results from Google…";
  try {
    await loadPlaces(apiKey);
    if(placeId && requestId===activeRequest) {
      const widget=document.createElement("gmp-place-details"), request=document.createElement("gmp-place-details-place-request");
      request.setAttribute("place",placeId);
      widget.append(request,document.createElement("gmp-place-all-content"));
      widget.addEventListener("gmp-load",()=>{if(requestId===activeRequest)status.textContent="Verify the branch address in the live Google result.";});
      widget.addEventListener("gmp-error",()=>showPlaces(text,requestId));
      detail.replaceChildren(widget);
    } else showPlaces(text, requestId);
  } catch {
    if (requestId === activeRequest) status.textContent = "Google Maps could not load. Check your restricted key and enabled APIs, or open Google Maps. Reload to try a different key.";
  } finally {
    loadButton.disabled = false;
  }
});
for (const item of priority) {
  const li = document.createElement("li"), button = document.createElement("button");
  button.type = "button"; button.textContent = item.name;
  button.addEventListener("click", () => { choose(item.name + " " + item.address); query.focus(); window.scrollTo({top:0,behavior:"smooth"}); });
  const address = document.createElement("small"); address.textContent = item.address;
  const source = document.createElement("a"); source.href = item.source; source.target = "_blank"; source.rel = "noopener noreferrer"; source.textContent = "Research reference ↗";
  li.append(button,address,source); byId("priority").append(li);
}
const params=new URLSearchParams(location.search);
choose(params.get("q")?.slice(0,300) || "",params.get("place"));
const origin={lat:43.53528,lng:-79.61861}, rings=[0,2,5,10,20,40];
let queueOrigin={...origin}, queue=[], queueLimit=25, queuePromise;
const nm=s=>String(s||"").normalize("NFKD").replace(/[^a-z0-9]/gi,"").toLowerCase();
const distance=(a,b)=>{
  const rad=x=>x*Math.PI/180, d=rad(b.lat-a.lat), l=rad(b.lng-a.lng);
  return 6371*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(d/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(l/2)**2)));
};
async function readDirectory(){
  const response=await fetch("./directory.json.gz");
  if(!response.ok)throw Error("Directory unavailable");
  const bytes=new Uint8Array(await response.arrayBuffer());
  return bytes[0]===31&&bytes[1]===139?new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json():JSON.parse(new TextDecoder().decode(bytes));
}
async function loadQueue(){
  if(!queuePromise)queuePromise=Promise.all([readDirectory(),fetch("./local-research.json").then(r=>{if(!r.ok)throw Error("Research unavailable");return r.json();})]).then(([directory,research])=>{
    const manual=new Map(research.records.map(r=>[r.id,r]));
    queue=directory.rows.filter(r=>Number.isFinite(r.lat)&&Number.isFinite(r.lng)).flatMap(r=>{
      const e=manual.get(r.id);
      const evidence=e&&nm(e.expectedName)===nm(r.name)?e:null;
      if(evidence&&["closed","exclude"].includes(evidence.status))return [];
      return [{...r,name:evidence?.name||r.name,address:evidence?.address||r.address,evidence}];
    });
  }).catch(e=>{queuePromise=null;throw e;});
  await queuePromise;
}
function renderQueue(){
  const entries=queue.map(r=>({...r,distance:distance(queueOrigin,r)})).filter(r=>r.distance<=40).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name));
  const coverage=byId("coverage"), list=byId("nearby"), filter=byId("queue-filter").value;
  coverage.replaceChildren();
  for(let i=1;i<rings.length;i++){
    const ring=entries.filter(r=>r.distance>=rings[i-1]&&(i===rings.length-1?r.distance<=rings[i]:r.distance<rings[i]));
    const done=ring.filter(r=>r.evidence).length;
    const li=document.createElement("li");li.textContent=rings[i-1]+"–"+rings[i]+" km: "+done+" / "+ring.length+" researched";coverage.append(li);
  }
  const hasReference=e=>!!(e?.reviewReference||validPlaceId(e?.googlePlaceId));
  const claims=entries.filter(r=>r.evidence?.reportedGoogle).length;
  byId("review-coverage").textContent=claims+" restaurant-published Google rating claims · "+entries.filter(r=>hasReference(r.evidence)).length+" exact place IDs or external review references. Claims are historical, not live ratings.";
  const matches=entries.filter(r=>filter==="all"||(filter==="researched"?!!r.evidence:filter==="claims"?!!r.evidence?.reportedGoogle:filter==="references"?hasReference(r.evidence):!r.evidence));
  list.replaceChildren();
  for(const r of matches.slice(0,queueLimit)){
    const li=document.createElement("li"), button=document.createElement("button");
    button.type="button";button.textContent=r.name;
    const search=[r.name,r.address||r.city,"Ontario Canada",r.lat+","+r.lng].filter(Boolean).join(" ");
    button.addEventListener("click",()=>{choose(search.slice(0,300),r.evidence?.googlePlaceId);query.focus();window.scrollTo({top:0,behavior:"smooth"});});
    const small=document.createElement("small");small.textContent=[r.distance.toFixed(2)+" km",r.address||r.city||"Address not verified",r.evidence?r.evidence.status==="verify"?"Check operating status":"Researched":"Not yet researched"].join(" · ");
    const direct=document.createElement("a");direct.href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(search)+(validPlaceId(r.evidence?.googlePlaceId)?"&query_place_id="+encodeURIComponent(r.evidence.googlePlaceId):"");direct.target="_blank";direct.rel="noopener noreferrer";direct.textContent="Open Google Maps ↗";
    li.append(button,small,direct);
    const claim=r.evidence?.reportedGoogle;
    if(claim){
      const note=document.createElement("small");
      note.textContent=claim.rating.toFixed(1)+"/5 · "+(claim.count==null?"review count unavailable":claim.count.toLocaleString()+(claim.qualifier==="at least"?"+":"")+" reviews")+" · restaurant-published, observed "+r.evidence.date;
      const source=document.createElement("a");source.href=claim.source;source.target="_blank";source.rel="noopener noreferrer";source.textContent="Published claim ↗";
      li.append(note,source);
    }
    if(r.evidence?.statusNote){const note=document.createElement("small");note.textContent=r.evidence.statusNote;li.append(note);}
    if(r.evidence?.source){const source=document.createElement("a");source.href=r.evidence.source;source.target="_blank";source.rel="noopener noreferrer";source.textContent=" · Research source ↗";li.append(source);}
    if(r.evidence?.reviewReference){const a=document.createElement("a");a.href=r.evidence.reviewReference;a.target="_blank";a.rel="noopener noreferrer";a.textContent=" · Review reference ↗";li.append(a);}
    list.append(li);
  }
  byId("queue-status").textContent="Showing "+Math.min(queueLimit,matches.length)+" of "+matches.length+" listings within 40 km.";
  if(filter==="claims"&&!matches.length)byId("queue-status").textContent+=" No restaurant-published claims found from this origin."
  byId("more-nearby").hidden=matches.length<=queueLimit;
}
async function refreshQueue(){
  byId("queue-status").textContent="Loading directory…";
  try{await loadQueue();renderQueue();}catch{byId("queue-status").textContent="Could not load the directory. Try again.";}
}
byId("load-nearby").addEventListener("click",()=>{queueLimit=25;refreshQueue();});
byId("queue-filter").addEventListener("change",()=>{queueLimit=25;refreshQueue();});
byId("more-nearby").addEventListener("click",()=>{queueLimit+=25;renderQueue();});
byId("nearby-location").addEventListener("click",()=>{
  if(!navigator.geolocation){byId("queue-status").textContent="Location is unavailable; using Lorne Park.";return;}
  navigator.geolocation.getCurrentPosition(p=>{
    queueOrigin={lat:p.coords.latitude,lng:p.coords.longitude};queueLimit=25;byId("queue-origin").textContent="Your device location (local sorting only)";refreshQueue();
  },()=>{byId("queue-status").textContent="Location permission unavailable; using the current origin.";},{timeout:12000,maximumAge:60000});
});
byId("reset-location").addEventListener("click",()=>{queueOrigin={...origin};queueLimit=25;byId("queue-origin").textContent="Lorne Park neighbourhood centre";refreshQueue();});
