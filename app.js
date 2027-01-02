import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/dm-sans";
import "./style.css";
import "./deals-style.css";
import "./themes.css";
import { initThemes } from "./themes.js";
import {
  createElement,
  Bookmark,
  Search,
  MapPin,
  ChevronDown,
  SlidersHorizontal,
  LayoutGrid,
  Map as MapIcon,
  X,
  Utensils,
  ArrowUpRight,
  ArrowDownUp,
  Check,
  LocateFixed,
} from "lucide";
import { index, filter, DEFAULT_ORIGIN } from "./engine";
import { deals, calendars } from "./special";
import { renderDeals, dealFilters } from "./deals-ui.js";
import { addSignals } from "./signals";
import { mergeDirectory, menuIntelligence, verifiedRecords, todayToronto } from "./intel.js";
import { itemLabel, offerState, windowLabel } from "./deals.js";
import { scoreRatings, googleReviewUrl, WEIGHTS, LABELS } from "./ratings.js";
import { sanitizeMaps } from "./maps-evidence.js";
import { applyResearch, LORNE_PARK_ORIGIN } from "./research.js";
import { mergeCivic, applyMunicipalities } from "./civic.js";
import { loadEdition } from "./edition.js";
import { renderIntel } from "./intelligence-ui.js";
import observations from "./observations.json";
import notes from "./notes.tsv?raw";

const $ = (q) => document.querySelector(q);
const icon = (i, size = 18) =>
  createElement(i, {
    width: size,
    height: size,
    "stroke-width": 1.75,
    "aria-hidden": "true",
  }).outerHTML;
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const link = (url, label) =>
  /^https?:\/\//.test(url)
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon(ArrowUpRight, 15)}</a>`
    : "";

const dialog = $("dialog");
const content = $("#content");
initThemes($("#theme-choice"));
const pages = [
  "Briefing",
  "Discover",
  "Rankings",
  "Dish Atlas",
  "Deal Radar",
  "Upcoming",
  "Signals",
  "Market",
  "Oracle",
];
const intelligencePages = [
  "Briefing",
  "Rankings",
  "Dish Atlas",
  "Signals",
  "Market",
  "Oracle",
];
const pageSlugs = {
  Briefing: "briefing",
  "Dish Atlas": "atlas",
  Signals: "signals",
  Market: "market",
  Oracle: "oracle",
  Discover: "discover",
  Rankings: "rankings",
  "Deal Radar": "deals",
  Upcoming: "upcoming",
  Saved: "saved",
};
const slugToPage = {...Object.fromEntries(Object.entries(pageSlugs).map(([k,v])=>[v,k])),"power-lists":"Rankings"};

const ORIGINS = [
  DEFAULT_ORIGIN,
  LORNE_PARK_ORIGIN,
  { name: "Downtown Toronto", lat: 43.6532, lng: -79.3832 },
  { name: "Oakville", lat: 43.4675, lng: -79.6877 },
  { name: "Burlington", lat: 43.3255, lng: -79.799 },
];

const AMENITIES = [
  "Brunch",
  "Great view",
  "Terrace",
  "Counter dining",
  "Interesting wine list",
  "Notable sake list",
  "Wheelchair access",
  "Restaurant offering vegetarian menus",
];

const defaults = {
  radius: 40,
  query: "",
  pick: "All restaurants",
  sort: "Featured",
  city: "",
  area: "",
  price: "",
  feature: "",
  cuisine: "",
};

function loadSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem("saved") || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function persistSaved() {
  try {
    localStorage.setItem("saved", JSON.stringify([...saved]));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

let agenda = [];
let unavailableSources = [];
let rawRows = [];
let ratingRecords = [];
let manualResearch = {records:[]};
let civicData = {rows:[],stats:{}};
let municipalData = {cities:{}};
let websiteData = {records:[]};
let origin = { ...LORNE_PARK_ORIGIN };
let s = { ...defaults };
let page = "Briefing";
let directoryDate = null,
  intelligence = [],
  historyData = { editions: [] };
let tried = new Set();
try {
  tried = new Set(JSON.parse(localStorage.getItem("tried-dishes") || "[]"));
} catch {}
function toggleSeen(key) {
  tried.has(key) ? tried.delete(key) : tried.add(key);
  try {
    localStorage.setItem("tried-dishes", JSON.stringify([...tried]));
  } catch {}
}
let rows = [];
let saved = loadSaved();
let map = false;
let limit = 12;
let imported;
let visible = [];
let destroy;
let dealData = {venues:[]};
const dealFilter = {...dealFilters};
let activeProfileId = null;

const order = notes
  .trim()
  .split("\n")
  .map((l) => l.split("|")[0]);
const priority = (r) => (order.includes(r.name) ? order.indexOf(r.name) : 999);
const selected = (a, b) => (a === b ? " active" : "");

function syncUrl() {
  const params = new URLSearchParams();
  if (page !== "Briefing") params.set("page", pageSlugs[page]);
  if (s.radius !== defaults.radius) params.set("radius", String(s.radius));
  for (const key of [
    "query",
    "city",
    "area",
    "price",
    "feature",
    "cuisine",
    "pick",
  ]) {
    if (s[key] !== defaults[key]) params.set(key, s[key]);
  }
  const defaultSort = "Featured";
  if (s.sort !== defaultSort) params.set("sort", s.sort);
  if (map) params.set("view", "map");
  if (activeProfileId) params.set("id", activeProfileId);
  const qs = params.toString();
  const next = location.pathname + (qs ? "?" + qs : "");
  if (next !== location.pathname + location.search) {
    history.replaceState(null, "", next);
  }
}

function readUrl() {
  const params = new URLSearchParams(location.search);
  const p = params.get("page");
  if (p && Object.hasOwn(slugToPage,p)) page = slugToPage[p];
  s.sort = "Featured";
  const r = Number(params.get("radius"));
  if ([10, 15, 20, 25, 30, 40].includes(r)) s.radius = r;
  for (const key of [
    "query",
    "city",
    "area",
    "price",
    "feature",
    "cuisine",
    "pick",
    "sort",
  ]) {
    const val = params.get(key);
    if (val !== null) s[key] = val;
  }
  if (params.get("view") === "map") map = true;
  activeProfileId = params.get("id");
}

function modal(html, label = "Details") {
  dialog.setAttribute("aria-label", label);
  dialog.innerHTML = `<button class="close" aria-label="Close">${icon(X)}</button><div class="dialog-body">${html}</div>`;
  if (!dialog.open) dialog.showModal();
  const body = dialog.querySelector(".dialog-body");
  if (body) body.scrollTop = 0;
}

dialog.addEventListener("close", () => {
  if (activeProfileId) {
    activeProfileId = null;
    syncUrl();
  }
});

dialog.onclick = (e) => {
  if (e.target === dialog || e.target.closest(".close")) dialog.close();
};

function neighbourhoodOptions(city = s.city) {
  return [
    ...new Set(
      rows
        .filter(
          (r) => (!city || r.city === city) && r.area && r.area !== r.city,
        )
        .map((r) => r.area),
    ),
  ].sort();
}

function options(key, title, values, cls = "") {
  values ??= [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort();
  return `<label class="select${cls ? " " + cls : ""}"><span>${esc(s[key] || title)}</span>${icon(ChevronDown, 15)}<select aria-label="${esc(title)}" data-key="${key}">${(title ? ["", ...values] : values).map((v) => `<option value="${esc(v)}" ${v === s[key] ? "selected" : ""}>${esc(v || title)}</option>`).join("")}</select></label>`;
}

function header() {
  $("nav").innerHTML = pages
    .map(
      (p) =>
        `<button data-page="${p}" class="${selected(page, p)}"${page === p ? ' aria-current="page"' : ""}>${p}</button>`,
    )
    .join("") + `<button data-action="review-queue">Review research</button>`;
  $(".saved").innerHTML =
    icon(Bookmark, 19) + " Saved" + (saved.size ? " (" + saved.size + ")" : "");
  $(".saved").classList.toggle("active", page === "Saved");
  if (page === "Saved") $(".saved").setAttribute("aria-current", "page");
  else $(".saved").removeAttribute("aria-current");
}

function reindex() {
  const categoryFacts=new Map();
  for(const x of verifiedRecords(intelligence))if(x.kind==="category"&&Array.isArray(x.categories)){
    if(!categoryFacts.has(x.id))categoryFacts.set(x.id,[]);categoryFacts.get(x.id).push(x);
  }
  const webById=new Map((websiteData.records||[]).map(x=>[x.id,x]));
  const enriched=applyResearch(rawRows,manualResearch,todayToronto()).map(r=>{
    const ids=[r.id,...(r.aliases||[])];
    const web=ids.map(id=>webById.get(id)).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date))[0];
    return {...r,websiteEvidence:web,
      cuisine:r.cuisine||(web?.branchVerified?web.cuisines?.[0]:""),
      price:r.price||(web?.branchVerified?web.price:""),
      site:r.site||(web?.source||""),
      categoryEvidence:ids.flatMap(id=>categoryFacts.get(id)||[])};
  });
  rows = scoreRatings(addSignals(index(enriched, Date.now(), origin), observations),ratingRecords);
}

function render() {
  header();
  const notice = $("#edition-warning");
  notice.hidden = unavailableSources.length === 0;
  notice.textContent = unavailableSources.length ? "Some data sources failed to load ("+unavailableSources.join(", ")+"). Related evidence is unavailable in this session; reload to retry." : "";
  const regular = !["Deal Radar", "Upcoming", ...intelligencePages].includes(
    page,
  );
  $("#intro").innerHTML =
    `<div class="title"><h1>${{ Briefing: "Your dining <em>briefing</em>", "Dish Atlas": "The culinary <em>atlas</em>", Signals: "Restaurant <em>signals</em>", Market: "Culinary <em>market</em>", Oracle: "The culinary <em>oracle</em>", Discover: "Discover <em>restaurants</em>", Rankings: "Restaurant <em>rankings</em>", Saved: "Saved <em>places</em>", Upcoming: "Upcoming <em>events</em>", "Deal Radar": "Deal <em>radar</em>" }[page]}<b>.</b></h1>${regular || page === "Deal Radar" || intelligencePages.includes(page) ? `<button data-action="radius" class="location">${icon(MapPin, 19)}${esc(origin.name)} <span>·</span> ${s.radius} km ${icon(ChevronDown, 16)}</button>` : ""}</div>`;
  $("#tools").innerHTML = regular
    ? `<div class="tools"><label class="search">${icon(Search, 21)}<input type="search" placeholder="Search restaurants, dishes, cuisines…" aria-label="Search restaurants" value="${esc(s.query)}">${s.query ? `<button type="button" class="clear-search" data-action="clear-query" aria-label="Clear search">${icon(X, 15)}</button>` : ""}</label>${options("cuisine", "Cuisine")}${options("city", "City")}${options("price", "Price")}<button data-action="filters" class="filters">${icon(SlidersHorizontal)} Filters${s.feature || s.area ? " •" : ""}</button><div class="toggle" role="group" aria-label="View mode"><button aria-label="Grid view" aria-pressed="${!map}" data-action="grid" class="${!map ? "on" : ""}">${icon(LayoutGrid)} Grid</button><button aria-label="Map view" aria-pressed="${map}" data-action="map" class="${map ? "on" : ""}">${icon(MapIcon)} Map</button></div></div>`
    : "";
  if (regular) {
    const input = $("#tools input");
    input.oninput = (e) => {
      s.query = e.target.value;
      limit = 12;
      syncUrl();
      results();
      let clearBtn = $(".clear-search");
      if (s.query && !clearBtn) {
        input.insertAdjacentHTML(
          "afterend",
          `<button type="button" class="clear-search" data-action="clear-query" aria-label="Clear search">${icon(X, 15)}</button>`,
        );
      } else if (!s.query && clearBtn) {
        clearBtn.remove();
      }
    };
  }
  syncUrl();
  results();
}

function photo(n) {
  const big = n < 6;
  const k = big ? n : n - 6;
  const w = big ? 2 : 3;
  const h = big ? 3 : 4;
  return `<div class="photo" role="img" aria-label="Illustrative food image" style="background-image:url(./${big ? "food" : "more"}.webp);background-size:${w * 101}% ${h * 101}%;background-position:${((k % w) * 100) / (w - 1)}% ${(Math.floor(k / w) * 100) / (h - 1)}%"></div>`;
}

const saveButton = (r) =>
  `<button class="mark ${saved.has(r.id) ? "marked" : ""}" data-save="${esc(r.id)}" aria-label="${saved.has(r.id) ? "Unsave" : "Save"} ${esc(r.name)}">${icon(Bookmark, 19)}</button>`;

function activeMetric() {
  return "Radar score";
}
function scoreView(r) {
  const metric = activeMetric();
  if (metric === "Guide") return [r.guideScore, "Guide"];
  if (metric === "Food") return [r.guideFood, "Guide food"];
  if (metric === "Value")
    return r.value != null ? [r.value, "Value"] : [r.guideValue, "Guide value"];
  if (metric === "Customer") return [r.customerScore, "Customer"];
  if (metric === "Specialty") return [r.specialty, "Specialty"];
  if (metric === "Discovery") return [r.discovery, "Discovery"];
  if (metric === "Consistency") return [r.consistency, "Consistency"];
  if (r.score != null) return [r.score, "Overall"];
  if (r.customerScore != null) return [r.customerScore, "Customer"];
  return [r.guideScore, "Guide"];
}
function score(r) {
  const [v, label] = scoreView(r);
  return v != null
    ? `<div class="score-stack"><button data-action="method" class="score" title="${label}: ${v}/100" aria-label="${label} ${v}, see methodology"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="100" stroke-dasharray="${v} 100"/></svg>${v}</button><small>${label}</small></div>`
    : '<span class="rating-missing" title="No review evidence for this listing">Unrated</span>';
}
function civicPanel(r){
  const c=r.civic||{};const i=c.inspection,l=c.licence,d=c.directory;
  const inspectionLink=r.city==="Mississauga"||r.city==="Brampton"?"https://www.peelregion.ca/health/inspections-monitoring/health-inspections":r.city==="Oakville"||r.city==="Burlington"||r.city==="Milton"?"https://www.halton.ca/for-residents/food-safety/dinewise":r.city==="Toronto"?"https://open.toronto.ca/dataset/dinesafe/":"";
  return `<div class="rating-panel"><h3>Independent public records</h3>${i?`<p><b>Latest recorded inspection: ${esc(i.status)}</b> · ${esc(i.date)} · ${link(i.url,"Toronto Public Health")}</p><p>Result applies at the inspection date, not necessarily today. <small>Matched by ${esc(r.civicMatch)}.</small></p>${i.visits.slice(1).map(v=>`<p>${esc(v.date)} · ${esc(v.status)}</p>`).join("")}`:`<p>${r.civicInspectionConflict?"Multiple possible official records; inspection withheld.":"No branch-matched inspection in this edition."} ${link(inspectionLink,"Check public health source")}</p>`}
  ${l?`<p>Historical eating establishment licence record · issued ${esc(l.issued)} · ${esc(l.number)} · ${link(l.url,"Toronto licensing")}. Issued date is not an opening date or proof of current licensing.</p>`:""}
  ${d?`<p>${esc(d.edition)} Mississauga directory · ${esc(d.type)} · ${link(d.url,"Municipal source")} · ${link("https://mississauga.maps.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data","Terms of use")}</p>`:""}
  ${r.municipalityDerived?`<p>Municipality derived from ${link("https://data.ontario.ca/dataset/municipal-boundaries","Ontario municipal boundaries")} (approximate).</p>`:""}
  <p>These records are not consumer reviews or culinary quality scores.</p></div>`;
}
function googleViewerUrl(r) {
  const params=new URLSearchParams({q:[r.name,r.address||r.city,"Ontario Canada"].filter(Boolean).join(" ")});
  if(r.googlePlaceId)params.set("place",r.googlePlaceId);
  return "./google-reviews.html?"+params.toString();
}
function manualPanel(r) {
  const e=r.manualEvidence;
  if(!e)return "";
  const claim=e.reportedGoogle;
  return `<div class="rating-panel"><h3>Local research</h3>
  <p>${esc(e.date)} · ${link(e.source, "Research source")}${e.secondarySource?" · "+link(e.secondarySource,"Second source"):""}</p>
  ${e.statusNote?`<p><b>Check before visiting:</b> ${esc(e.statusNote)}</p>`:""}
  ${e.address?`<p>${esc(e.address)}</p>`:""}
  ${r.menuHighlights?.length?`<p>Documented menu items: ${esc(r.menuHighlights.join(" · "))}</p>`:""}
  ${e.menu?`<p>${link(e.menu,"Restaurant menu")}</p>`:""}
  ${e.reviewReference?`<p>${link(e.reviewReference,"External review reference")}</p>`:""}
  ${claim?`<p><b>${claim.rating.toFixed(1)}/5 · ${claim.count==null?"review count unavailable":claim.count.toLocaleString()+(claim.qualifier==="at least"?"+":"")+" reviews"}</b> (restaurant-published Google claim; not live or used for rankings). ${link(claim.source,"Source")}</p>`:""}
  </div>`;
}
function mapsPanel(r) {
  const source=r.ratingSources.find(x=>x.provider==="Firecrawl Maps"&&x.maps);
  const m=source&&sanitizeMaps(source.maps,source.date);
  if(!m)return "";
  const today=todayToronto();
  const hours=m.hours.filter(h=>h.date>=today);
  return `<div class="rating-panel"><h3>Maps evidence</h3><p>Observed ${esc(source.date)} · ${esc(m.status?.replaceAll("_"," ")||"Status unavailable")}</p>
    ${m.address?`<p>${esc(m.address)}</p>`:""}${m.categories.length?`<p>${esc(m.categories.join(" · "))}</p>`:""}
    ${hours.length?`<details><summary>Dated opening hours</summary>${hours.map(h=>`<p>${esc(h.date)} · ${esc(h.hours.join(", "))}</p>`).join("")}</details>`:""}
    ${m.sample?`<p>Recent sample: <b>${m.sample.average.toFixed(2)}/5</b> · ${m.sample.size} reviews · ${m.sample.withText} with text · ${esc(m.sampleDate)}</p>`:""}
    ${m.trend?.length?`<details><summary>Recent review trend (sample of up to 60)</summary>${m.trend.map(t=>`<p>${esc(t.month)} · ${t.average_rating.toFixed(2)}/5 · ${t.review_count} reviews</p>`).join("")}</details>`:""}
    <p>${link(source.url,"View current source and individual reviews")}</p></div>`;
}
function ratingPanel(r) {
  const dimensions = Object.entries(WEIGHTS).filter(([key]) => r.dimensions[key] != null);
  return `<div class="rating-panel"><h3>Rating evidence</h3><p><b>${esc(r.ratingStatus)}</b>${r.coverage > 0 ? ` · ${r.coverage}% overall evidence coverage · ${esc(r.confidence)}` : ""}</p>
  ${r.adjustedRating != null ? `<p>Adjusted customer score ${r.customerScore}/100 · ${r.ratingCount.toLocaleString()} reviews (largest source sample)</p>` : "<p>No licensed customer-review aggregate currently available.</p>"}
  <div class="rating-dimensions">${dimensions
    .map(
      ([key, weight]) =>
        `<div><span>${LABELS[key]} <small>${weight}%</small></span><div class="rating-track">${r.dimensions[key] != null ? `<i style="width:${r.dimensions[key]}%"></i>` : ""}</div><b>${r.dimensions[key] != null ? Math.round(r.dimensions[key]) : "—"}</b></div>`,
    )
    .join("")}</div>
  ${r.guideScore != null ? `<p>Editorial guide selection: ${r.guideScore}/100 · ${esc(r.award)}. Not a customer rating.</p>` : ""}
  ${r.ratingSources.map((x) => `<p>${link(x.url, x.provider)} · ${x.rating.toFixed(1)}/5 · ${x.count.toLocaleString()} reviews · ${esc(x.date)}</p>`).join("")}
  ${link(googleReviewUrl(r), "Check current Google ratings & reviews")}
  <p><a href="${esc(googleViewerUrl(r))}">View live Google reviews inside RestoRadar</a></p>
  </div>${mapsPanel(r)}`;
}

const cad = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

function profileMenu(records, today) {
  const { latest } = menuIntelligence(records, today);
  if (!latest.length) return "";
  return `<section class="rating-panel"><h3>Menu prices <small>CAD</small></h3><ul class="profile-items">${latest.map(x => `<li><div><b>${esc(x.dish)}</b><strong>${cad.format(x.price)}</strong></div><small>${esc(x.portion)} · ${esc(x.date)} · ${link(x.url, "Source")}</small>${x.note ? `<p>${esc(x.note)}</p>` : ""}</li>`).join("")}</ul></section>`;
}

function profileOffers(ids, today) {
  const offers = dealData.venues.filter(v => ids.has(v.restaurantId)).flatMap(v => v.offers)
    .filter(o => offerState(o, today) === "recent");
  if (!offers.length) return "";
  return `<section class="rating-panel"><h3>Deals & specials</h3>${offers.map(o => `<details><summary>${esc(o.title)}</summary><p>${o.windows.map(w => esc(w.start == null ? windowLabel(w).split(" · ")[0] : windowLabel(w))).join(" · ")}</p><ul>${o.items.map(item => `<li>${esc([item.name, item.price > 0 || item.discount ? itemLabel(item) : "", item.unit].filter(Boolean).join(" · "))}</li>`).join("")}</ul>${o.note ? `<p>${esc(o.note)}</p>` : ""}<p>${esc(o.checked)} · ${link(o.source, "Offer source")}</p></details>`).join("")}</section>`;
}

function card(r, i, forceCompact = false) {
  const compact = forceCompact || r.image < 0;
  return `<article class="${compact ? "compact" : ""}"><div class="pic">${r.image >= 0 ? photo(r.image) : ""}${saveButton(r)}</div><div class="info"><div class="heading"><h2><button data-id="${esc(r.id)}">${esc(r.name)}</button></h2>${score(r)}</div><div class="meta">${esc([r.cuisine, r.price, r.area, r.approx ? "District estimate" : r.km.toFixed(1) + " km"].filter(Boolean).join("   ·   "))}</div>${r.dish ? `<div class="dish">${icon(Utensils, 15)} ${esc(r.dish)}</div>` : ""}${r.manualEvidence?.status==="verify"?`<div class="meta">Operating status / identity needs verification</div>`:""}${r.manualEvidence?.reportedGoogle ? `<div class="meta">${r.manualEvidence.reportedGoogle.rating.toFixed(1)}/5 · ${r.manualEvidence.reportedGoogle.count==null?"review count unavailable":r.manualEvidence.reportedGoogle.count.toLocaleString()+(r.manualEvidence.reportedGoogle.qualifier==="at least"?"+":"")+" reviews"} (restaurant-reported)</div>` : ""}<div class="card-review">${link(googleReviewUrl(r), "Google reviews")} <a href="${esc(googleViewerUrl(r))}">Live review viewer</a></div></div></article>`;
}

function results() {
  destroy?.();
  destroy = null;
  if (intelligencePages.includes(page))
    return renderIntel(page, content, {
      rows,
      agenda,
      records: intelligence,
      civicData,
      municipalData,
      websiteData,
      history: historyData,
      directoryDate,
      imported,
      radius: s.radius,
      seen: tried,
      toggleSeen,
      deals, dealData, origin,
    });
  if (page === "Deal Radar") return offers();
  if (page === "Upcoming") return events();
  visible = filter(rows, s).filter((r) =>
    page === "Saved" ? saved.has(r.id) : true,
  );
  const sort = [
    "Radar score",
    "Customer",
    "Guide",
    "Food",
    "Value",
    "Specialty",
    "Discovery",
    "Consistency",
  ].includes(s.sort);
  const rankTier = (r) =>
    s.sort === "Radar score"
      ? r.score != null
        ? 3
        : r.customerScore != null
          ? 2
          : r.guideScore != null
            ? 1
            : 0
      : s.sort === "Value"
        ? r.value != null
          ? 2
          : r.guideValue != null
            ? 1
            : 0
        : scoreView(r)[0] != null
          ? 1
          : 0;
  visible.sort(
    (a, b) =>
      (sort
        ? rankTier(b) - rankTier(a) ||
          (scoreView(b)[0] ?? -1) - (scoreView(a)[0] ?? -1) ||
          (s.sort==="Customer" ? (b.adjustedRating??-1)-(a.adjustedRating??-1) : 0)
        : s.sort === "Nearest"
          ? a.km - b.km
          : priority(a) - priority(b)) ||
      (b.score ?? b.customerScore ?? b.guideScore ?? -1) -
        (a.score ?? a.customerScore ?? a.guideScore ?? -1) ||
      a.name.localeCompare(b.name),
  );
  const picks = [
    "All restaurants",
    "Signature dishes",
    "Best value",
    "Rare finds",
    "Patios",
  ];
  if (rows.some((r) => r.gem)) picks.push("Hidden gems");
  if (rows.some((r) => r.evidence.trend)) picks.push("Trends");

  const hasFilters = Object.keys(defaults).some(
    (k) => !["pick", "sort"].includes(k) && defaults[k] !== s[k],
  );
  const shown = visible.slice(0, limit);
  const metric = activeMetric();
  let bodyHtml = "";

  if (!visible.length) {
    bodyHtml = `<div class="empty">${page === "Saved" && !saved.size ? "Bookmark restaurants to keep them here." : 'No matches in this guide. <button data-action="reset">Reset filters</button>'}</div>`;
  } else if (map) {
    bodyHtml =
      '<div id="map"></div><p>District estimates are approximate. Use Directions in the profile for the street address. Click a cluster to zoom in.</p>';
  } else {
    const featured = shown.filter((r) => r.image >= 0);
    const plain = shown.filter((r) => r.image < 0);
    bodyHtml =
      (featured.length
        ? `<div class="grid">${featured.map((r, i) => card(r, i, false)).join("")}</div>`
        : "") +
      (plain.length
        ? `${featured.length ? '<h3 class="section-label">More listings in this guide</h3>' : ""}<div class="rows">${plain.map((r, i) => card(r, i, true)).join("")}</div>`
        : "");
  }

  content.innerHTML = `<div class="tabs"><div role="tablist" aria-label="Curated picks">${picks.map((p) => `<button role="tab" aria-selected="${s.pick === p}" class="${selected(s.pick, p)}" data-pick="${p}">${p}</button>`).join("")}</div><div class="sort">${icon(ArrowDownUp, 16)}${options("sort", "", ["Featured", "Radar score", "Nearest"])}</div></div>
 ${s.pick === "Rare finds" ? "<p>Documented dishes from cuisines with four or fewer listings in this guide.</p>" : s.pick === "Best value" ? "<p>Documented value evidence and historical Bib Gourmand selections.</p>" : ""}
 ${hasFilters || page === "Rankings" ? `<div class="result-bar">${hasFilters ? `<p>${visible.length} matches · <button data-action="reset">Clear filters ×</button></p>` : `<p>${visible.length.toLocaleString()} listings · ${visible.filter((r) => r.customerScore != null).length} customer-rated · ${visible.filter((r) => r.guideScore != null).length} guide-rated</p>`}${page === "Rankings" ? `<span class="metric-note">Sorted by ${esc(metric)} · score types labelled</span>` : ""}</div>` : ""}
 ${bodyHtml}${!map && visible.length > limit ? `<button class="more" data-action="more">Show more · ${visible.length - limit} remaining</button>` : ""}`;

  if ($("#map"))
    import("./map").then((m) => {
      if ($("#map") && !$("#map").childElementCount)
        destroy = m.draw($("#map"), visible, profile, origin);
    });
}

function profile(r) {
  if (!r) return;
  activeProfileId = r.id;
  syncUrl();
  const ids = new Set([r.id, ...(r.aliases || [])]);
  const today = todayToronto();
  const facts = verifiedRecords(intelligence, today).filter(x => ids.has(x.id));
  const otherFacts = facts.filter(x => x.kind !== "menu");
  const related = rows
    .filter(
      (o) => o.id !== r.id && o.cuisine && o.cuisine === r.cuisine && o.price,
    )
    .sort((a, b) => a.price.length - b.price.length || b.score - a.score)
    .slice(0, 4);
  modal(
    `${r.image >= 0 ? photo(r.image) : ""}<div class="panel"><div class="heading"><h2>${esc(r.name)}</h2>${score(r)}</div>
 <p>${esc([r.cuisine, r.price, r.area].filter(Boolean).join(" · "))}</p>
 <div class="links">${link(googleReviewUrl(r), "Google Maps photos")}${link(r.manualEvidence?.reservation, "Reserve a table")}${link(r.site, "Restaurant website")}</div>
 ${profileMenu(facts, today)}
 ${profileOffers(ids, today)}
 ${r.dish ? `<h3>What to look for</h3><b>${esc(r.dish)}</b><p>${esc(r.note)} Check the current menu for availability.</p>` : ""}
 ${ratingPanel(r)}
 ${manualPanel(r)}
 ${civicPanel(r)}
 <h3>Plan a visit</h3>${esc(r.address)} · ${r.approx ? "District estimate only" : `${r.km.toFixed(1)} km from ${esc(origin.name)}`}
 ${r.features.length ? `<p>${esc(r.features.join(" · "))}</p>` : ""}
 ${r.manualEvidence?.publishedHours ? `<p>Published hours: ${esc(r.manualEvidence.publishedHours)} · ${link(r.manualEvidence.source, "Hours source")}</p>` : r.hours ? `<p>Mapped hours (unverified): ${esc(r.hours)}</p>` : ""}
 ${r.websiteEvidence?`<p>${link(r.websiteEvidence.menu,"Restaurant menu / dining format")} · observed ${esc(r.websiteEvidence.date)} · ${link(r.websiteEvidence.source,"Website source")}</p>${r.websiteEvidence.hours?.length?`<p>Website hours: ${esc(r.websiteEvidence.hours.join(" · "))}</p>`:""}`:""}
 ${r.phone?`<p>Listed business phone: ${esc(r.phone)}</p>`:""}
 ${r.operator || r.brand ? `<p>Mapped operator / brand: ${esc(r.operator || r.brand)}</p>` : ""}
 <div class="links">${link(r.site, "Website & hours")}${link("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(r.name + " " + r.address), "Directions")}<button data-save="${esc(r.id)}">${saved.has(r.id) ? "Remove from saved" : "Save restaurant"}</button></div>
 ${related.length ? `<h3>Compare ${esc(r.cuisine)} price tiers</h3>${related.map((o) => `<button class="line" data-id="${esc(o.id)}">${esc(o.name)} <span>${esc(o.price)} →</span></button>`).join("")}` : ""}
 ${otherFacts.length ? "<h3>Additional evidence</h3>" : ""}
 ${otherFacts
   .map(
     (x) =>
       `<p><b>${esc(x.title)}</b> · ${esc(x.date)} · ${link(x.url, "Source")}<br>${esc(x.note || "")}</p>`,
   )
   .join("")}
 ${r.evidence.latest.length ? `<p>${r.gem ? "Hidden gem candidate · " : ""}${esc(r.evidence.trend)} · ${r.evidence.count} recent reviews ${r.evidence.conflict ? "· Sources disagree" : ""}</p>${r.evidence.latest.map((o) => link(o.url, o.date + " · " + o.count + " reviews")).join("")}` : ""}${link(r.url, r.award ? "Michelin Guide · " + r.award : r.source === "OpenStreetMap" ? "OpenStreetMap listing" : "Mentioned in local event")}
 <p>${r.award ? `Historical listing · ${r.date ? "Review dated " + esc(r.date) : "Review date unavailable"} · Imported ${esc(imported)}. ${r.date && !r.flags.length ? "Moderate" : "Low"} confidence in historical details. ${esc(r.flags.join(", "))}` : r.source === "OpenStreetMap" ? "OpenStreetMap community listing · Import " + esc(directoryDate) + ". " : "Low confidence · Listed event date " + esc(r.date) + " · Unrated (discovered via local event listing)."} Current service unconfirmed.</p>
 <button data-action="method">How we score ↗</button><p>Images are AI illustrations.</p></div>`,
    r.name,
  );
}

function method() {
  modal(
    `<div class="panel"><h2>Inside the Radar</h2><p>Universal, evidence-led scores. Customer satisfaction takes priority over professional prestige; no personal taste weighting.</p>
 <div class="rating-dimensions">${Object.entries(WEIGHTS)
   .map(
     ([k, w]) =>
       `<div><span>${LABELS[k]}</span><div class="rating-track"><i style="width:${w}%"></i></div><b>${w}%</b></div>`,
   )
   .join("")}</div>
 <h3>Customer satisfaction</h3><p>Licensed or first-party review aggregates are adjusted for review volume, source reliability and age. The score uses a 30-review prior at the local cuisine mean (at least 10 other supported venues), otherwise 4.0/5. Latest observation per publisher; each contribution is capped at 500 reviews and decays over 365 days. Review counts are not combined across overlapping sources.</p>
 <h3>Completeness & confidence</h3><p>Each dimension requires source-supported evidence. The six weights total 100%; the overall score appears only when all six dimensions are present. Otherwise we show the customer-only rating or a separately labelled editorial guide indicator. Conflicting sources are flagged; absence of ratings does not mean poor quality. Current Google ratings can be checked directly by following the review link. Maps-sourced rating observations are only imported from a feed with explicit publication and derived-ranking authorization. Review text and reviewer identities are never stored. Live source links remain available.</p>
 <h3>Other dimensions</h3><p>Value compares satisfaction against documented prices; specialty measures repeated praise for identifiable dishes; consistency requires comparable review evidence; discovery measures documented unusual dishes and ingredients; service reflects service and atmosphere. A cuisine tag, menu wording, or price tier alone is not a customer evaluation. Old guide selections are provisional editorial evidence only.</p>
 <h3>Sources</h3><div class="links">${link("https://open.toronto.ca/dataset/dinesafe/", "Toronto Public Health")}${link("https://open.toronto.ca/open-data-license/", "Toronto open-data terms")}${link("https://www.arcgis.com/home/item.html?id=073787e3977e4e2e9c68ff13093b6d9e","Mississauga business directory")}${link("https://mississauga.maps.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data","Mississauga data terms")}${link("https://data.ontario.ca/dataset/municipal-boundaries","Ontario municipal boundaries")}${link("https://www.ontario.ca/page/open-government-licence-ontario","Ontario data licence")}${link("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors · ODbL")}${link("https://github.com/AlbertFranquet/michelin-map", "Guide archive")}${link("https://github.com/abobabo91/michelin-map", "Date cross-check")}${link("https://github.com/petedilworth/happy-hour-toronto", "Deal archive")}${link("https://github.com/eltonaguiar/findtorontoevents_antigravity.ca/blob/HEAD/events.json", "Events & local venues")}</div><p>Featured is a curated order. Distances are straight-line from the selected origin (default Lorne Park neighbourhood). Images are AI illustrations of cuisines.</p></div>`,
    "Sources & scoring",
  );
}

$("#method").onclick = method;

function offers() {
  renderDeals(content,{data:dealData,rows,origin,radius:s.radius,filter:dealFilter,legacy:deals});
}

function events() {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Toronto",
  });
  const future = agenda.filter((x) => x.date >= today);
  content.innerHTML = `<p>${future.length ? "Reported dates · Confirm timing and availability with each organizer." : "No upcoming dates in this edition."}</p>
 ${future.map((x) => `<div class="line event"><time>${esc(x.date)}</time><div><h2>${esc(x.title)}</h2>${esc(x.place)}</div>${link(x.url, x.source)}</div>`).join("")}
 <h3>Regional calendars</h3>${calendars.map(([name, desc, url]) => `<div class="line"><div><h2>${esc(name)}</h2>${esc(desc)}</div>${link(url, "Calendar")}</div>`).join("")}`;
}

function updateAreaSelectInDialog() {
  const areaSelect = dialog.querySelector('select[data-key="area"]');
  if (!areaSelect) return;
  const label = areaSelect.closest("label.select");
  const areas = neighbourhoodOptions(s.city);
  areaSelect.innerHTML = ["", ...areas]
    .map(
      (v) =>
        `<option value="${esc(v)}" ${v === s.area ? "selected" : ""}>${esc(v || "Neighbourhood")}</option>`,
    )
    .join("");
  if (label) {
    const span = label.querySelector("span");
    if (span) span.textContent = s.area || "Neighbourhood";
  }
}

function syncDialogSelectLabel(key) {
  const sel = dialog.querySelector(`select[data-key="${key}"]`);
  const span = sel?.closest("label.select")?.querySelector("span");
  if (span) {
    const titles = {
      cuisine: "Cuisine",
      city: "City",
      area: "Neighbourhood",
      price: "Price",
      feature: "Atmosphere & amenities",
    };
    span.textContent = s[key] || titles[key] || "";
  }
}

document.onchange = (e) => {
  const key = e.target.dataset.key;
  if (!key) return;
  if (key === "city") s.area = "";
  s[key] = e.target.value;
  limit = 12;
  if (dialog.open) {
    syncDialogSelectLabel(key);
    if (key === "city") updateAreaSelectInDialog();
    const toolbarSel = document.querySelector(
      `#tools select[data-key="${key}"]`,
    );
    if (toolbarSel) {
      toolbarSel.value = s[key];
      const tSpan = toolbarSel.closest("label.select")?.querySelector("span");
      const titles = { cuisine: "Cuisine", city: "City", price: "Price" };
      if (tSpan) tSpan.textContent = s[key] || titles[key] || "";
    }
    const filtersBtn = $(".filters");
    if (filtersBtn) {
      filtersBtn.innerHTML = `${icon(SlidersHorizontal)} Filters${s.feature || s.area ? " •" : ""}`;
    }
    syncUrl();
    results();
  } else {
    render();
  }
};

document.onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const {
    page: p,
    action: a,
    pick,
    id,
    save,
    col,
    radius,
    origin: originName,
  } = btn.dataset;
  if (p) {
    page = p;
    s = {
      ...defaults,
      radius: s.radius,
      sort: "Featured",
    };
    limit = 12;
    map = false;
    activeProfileId = null;
    render();
    window.scrollTo(0, 0);
  }
  if (pick) {
    s.pick = pick;
    limit = 12;
    syncUrl();
    results();
  }
  if (id) profile(rows.find((r) => r.id === id));
  if (save) {
    saved.has(save) ? saved.delete(save) : saved.add(save);
    persistSaved();
    header();
    if (dialog.open && btn.closest("dialog")) {
      btn.textContent = saved.has(save)
        ? "Remove from saved"
        : "Save restaurant";
    }
    if (page === "Saved") results();
    else
      document.querySelectorAll(".mark").forEach((el) => {
        if (el.dataset.save === save)
          el.outerHTML = saveButton(rows.find((r) => r.id === save));
      });
  }

  if (a === "method") method();
  if (a === "review-queue") location.href="./google-reviews.html";
  if (a === "clear-query") {
    s.query = "";
    limit = 12;
    render();
    $("#tools input")?.focus();
  }
  if (a === "more") {
    limit += 12;
    results();
  }
  if (a === "grid" || a === "map") {
    map = a === "map";
    render();
  }
  if (a === "radius") {
    modal(
      `<div class="panel"><h2>Distance & origin</h2>
      <h3>Radius from ${esc(origin.name)}</h3>
      ${[10, 15, 20, 25, 30, 40].map((n) => `<button class="line" data-radius="${n}">${n} km ${n === s.radius ? icon(Check) : ""}</button>`).join("")}
      <h3>Starting point</h3>
      ${ORIGINS.map((o) => `<button class="line" data-origin="${esc(o.name)}">${esc(o.name)} ${o.name === origin.name ? icon(Check) : ""}</button>`).join("")}
      <button class="secondary origin-btn" data-action="locate">${icon(LocateFixed, 16)} Use my location</button>
      <p class="origin-status" id="origin-status"></p></div>`,
      "Distance and starting point",
    );
  }
  if (a === "locate") {
    const status = $("#origin-status");
    if (!navigator.geolocation) {
      if (status)
        status.textContent = "Geolocation is not available in this browser.";
      return;
    }
    if (status) status.textContent = "Finding your location…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        origin = {
          name: "Your location",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        reindex();
        dialog.close();
        render();
      },
      () => {
        if (status)
          status.textContent =
            "Location access declined. Choose a starting point above.";
      },
      { timeout: 8000 },
    );
  }
  if (originName) {
    const found = ORIGINS.find((o) => o.name === originName);
    if (found) {
      origin = { ...found };
      reindex();
      dialog.close();
      render();
    }
  }
  if (radius) {
    s.radius = +radius;
    dialog.close();
    render();
  }
  if (a === "filters") {
    const areas = neighbourhoodOptions(s.city);
    modal(
      `<div class="panel filterpanel"><h2>Filters</h2>
      <div class="filter-grid">
        ${options("cuisine", "Cuisine")}
        ${options("city", "City")}
        ${options("area", "Neighbourhood", areas)}
        ${options("price", "Price")}
        ${options("feature", "Atmosphere & amenities", AMENITIES, "full")}
      </div>
      <div class="filter-actions">
        <button class="secondary" data-action="reset">Clear filters</button>
        <button class="apply" data-action="done">Show results</button>
      </div></div>`,
      "Filters",
    );
  }
  if (a === "done") dialog.close();
  if (a === "reset") {
    dialog.close();
    s = { ...defaults, sort: "Featured" };
    render();
  }
};

async function boot() {
  readUrl();
  const {values, unavailable} = await loadEdition(
      [
        "guide",
        "local",
        "events",
        "directory",
        "intelligence",
        "history",
        "ratings", "civic", "municipalities", "websites", "local-research", "deals",
      ], async (n) => {
        const compressed = ["directory", "history", "civic", "municipalities"].includes(n);
        const res = await fetch("./" + n + ".json" + (compressed ? ".gz" : ""), {signal:AbortSignal.timeout(15000)});
        if (!res.ok) throw Error("Failed to load " + n);
        if (!compressed) return res.json();
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes[0] !== 31 || bytes[1] !== 139)
          return JSON.parse(new TextDecoder().decode(bytes));
        return new Response(
          new Blob([bytes])
            .stream()
            .pipeThrough(new DecompressionStream("gzip")),
        ).json();
      },
    );
  const [guide, local, events, directory, intel, archive, ratingData, civic, municipalities, websites, research, dealMenus] = values;
  unavailableSources = unavailable;
  agenda = events;
  imported = guide.imported;
  directoryDate = directory.imported;
  intelligence = intel.records;
  dealData = dealMenus;
  ratingRecords = Array.isArray(ratingData.records) ? ratingData.records : [];
  historyData = archive;
  civicData=civic; municipalData=municipalities;websiteData=websites;manualResearch=research;
  rawRows = mergeCivic(mergeDirectory([...guide.rows, ...local], applyMunicipalities(directory.rows,municipalities.cities),manualResearch),civic.rows);
  reindex();
  render();
  if (activeProfileId) {
    const match = rows.find((r) => r.id === activeProfileId);
    if (match) profile(match);
    else {
      activeProfileId = null;
      syncUrl();
    }
  }
}

boot().catch((err) => {
  console.error(err);
  content.textContent = "Unable to load this edition. Please refresh.";
});

