import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/dm-sans";
import "./style.css";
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
import { addSignals } from "./signals";
import { mergeDirectory, verifiedRecords, todayToronto } from "./intel.js";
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
const pages = [
  "Briefing",
  "Discover",
  "Rankings",
  "Power Lists",
  "Dish Atlas",
  "Deal Radar",
  "Upcoming",
  "Signals",
  "Market",
  "Oracle",
];
const intelligencePages = [
  "Briefing",
  "Power Lists",
  "Dish Atlas",
  "Signals",
  "Market",
  "Oracle",
];
const pageSlugs = {
  Briefing: "briefing",
  "Power Lists": "power-lists",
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
const slugToPage = Object.fromEntries(
  Object.entries(pageSlugs).map(([k, v]) => [v, k]),
);

const ORIGINS = [
  DEFAULT_ORIGIN,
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
let rawRows = [];
let origin = { ...DEFAULT_ORIGIN };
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
let activeDealCol = 4;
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
  const defaultSort = page === "Rankings" ? "Radar score" : "Featured";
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
  if (p && slugToPage[p]) page = slugToPage[p];
  s.sort = page === "Rankings" ? "Radar score" : "Featured";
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
    .join("");
  $(".saved").innerHTML =
    icon(Bookmark, 19) + " Saved" + (saved.size ? " (" + saved.size + ")" : "");
  $(".saved").classList.toggle("active", page === "Saved");
  if (page === "Saved") $(".saved").setAttribute("aria-current", "page");
  else $(".saved").removeAttribute("aria-current");
}

function reindex() {
  rows = addSignals(index(rawRows, Date.now(), origin), observations);
}

function render() {
  header();
  const regular = !["Deal Radar", "Upcoming", ...intelligencePages].includes(
    page,
  );
  $("#intro").innerHTML =
    `<div class="title"><h1>${{ Briefing: "Your dining <em>briefing</em>", "Power Lists": "Dining <em>power lists</em>", "Dish Atlas": "The culinary <em>atlas</em>", Signals: "Restaurant <em>signals</em>", Market: "Culinary <em>market</em>", Oracle: "The culinary <em>oracle</em>", Discover: "Discover <em>restaurants</em>", Rankings: "Restaurant <em>rankings</em>", Saved: "Saved <em>places</em>", Upcoming: "Upcoming <em>events</em>", "Deal Radar": "Deal <em>radar</em>" }[page]}<b>.</b></h1>${regular || intelligencePages.includes(page) ? `<button data-action="radius" class="location">${icon(MapPin, 19)}${esc(origin.name)} <span>·</span> ${s.radius} km ${icon(ChevronDown, 16)}</button>` : ""}</div>`;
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
  return page === "Rankings" && s.sort === "Value"
    ? "Value"
    : page === "Rankings" && s.sort === "Food"
      ? "Food"
      : "Score";
}

function score(r) {
  const metric = activeMetric();
  const v = metric === "Value" ? r.value : metric === "Food" ? r.food : r.score;
  return v
    ? `<button data-action="method" class="score" title="${metric}: ${v}/100" aria-label="${metric} ${v}, see methodology"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="100" stroke-dasharray="${v} 100"/></svg>${v}</button>`
    : "";
}

function card(r, i, forceCompact = false) {
  const compact = forceCompact || r.image < 0 || page === "Rankings";
  return `<article class="${compact ? "compact" : ""}">${page === "Rankings" ? "<strong>" + String(i + 1).padStart(2, "0") + "</strong>" : ""}<div class="pic">${r.image >= 0 ? photo(r.image) : ""}${saveButton(r)}</div><div class="info"><div class="heading"><h2><button data-id="${esc(r.id)}">${esc(r.name)}</button></h2>${score(r)}</div><div class="meta">${esc([r.cuisine, r.price, r.area, r.approx ? "District estimate" : r.km.toFixed(1) + " km"].filter(Boolean).join("   ·   "))}</div>${r.dish ? `<div class="dish">${icon(Utensils, 15)} ${esc(r.dish)}</div>` : ""}</div></article>`;
}

function results() {
  destroy?.();
  destroy = null;
  if (intelligencePages.includes(page))
    return renderIntel(page, content, {
      rows,
      agenda,
      records: intelligence,
      history: historyData,
      directoryDate,
      imported,
      radius: s.radius,
      seen: tried,
      toggleSeen,
      deals,
    });
  if (page === "Deal Radar") return offers(activeDealCol);
  if (page === "Upcoming") return events();
  visible = filter(rows, s).filter((r) =>
    page === "Saved" ? saved.has(r.id) : page !== "Rankings" || r.score,
  );
  const sort = { "Radar score": "score", Food: "food", Value: "value" }[s.sort];
  visible.sort(
    (a, b) =>
      (sort
        ? b[sort] - a[sort]
        : s.sort === "Nearest"
          ? a.km - b.km
          : priority(a) - priority(b)) ||
      b.score - a.score ||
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
  } else if (page === "Rankings") {
    bodyHtml = `<div class="rows">${shown.map((r, i) => card(r, i, true)).join("")}</div>`;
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

  content.innerHTML = `<div class="tabs"><div role="tablist" aria-label="Curated picks">${picks.map((p) => `<button role="tab" aria-selected="${s.pick === p}" class="${selected(s.pick, p)}" data-pick="${p}">${p}</button>`).join("")}</div><div class="sort">${icon(ArrowDownUp, 16)}${options("sort", "", page === "Rankings" ? ["Radar score", "Food", "Value"] : ["Featured", "Radar score", "Nearest"])}</div></div>
 ${s.pick === "Rare finds" ? "<p>Documented dishes from cuisines with four or fewer listings in this guide.</p>" : s.pick === "Best value" ? "<p>Historical Michelin Bib Gourmand selections.</p>" : ""}
 ${hasFilters || page === "Rankings" ? `<div class="result-bar">${hasFilters ? `<p>${visible.length} matches · <button data-action="reset">Clear filters ×</button></p>` : `<p>${visible.length} ranked venues</p>`}${page === "Rankings" ? `<span class="metric-note">Showing ${metric === "Score" ? "Radar" : metric} score (0–100)</span>` : ""}</div>` : ""}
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
  const related = rows
    .filter(
      (o) => o.id !== r.id && o.cuisine && o.cuisine === r.cuisine && o.price,
    )
    .sort((a, b) => a.price.length - b.price.length || b.score - a.score)
    .slice(0, 4);
  modal(
    `${r.image >= 0 ? photo(r.image) : ""}<div class="panel"><div class="heading"><h2>${esc(r.name)}</h2>${score(r)}</div>
 <p>${esc([r.cuisine, r.price, r.area].filter(Boolean).join(" · "))}</p>
 ${r.dish ? `<h3>What to look for</h3><b>${esc(r.dish)}</b><p>${esc(r.note)} Check the current menu for availability.</p>` : ""}
 <h3>Plan a visit</h3>${esc(r.address)} · ${r.approx ? "District estimate only" : `${r.km.toFixed(1)} km from ${esc(origin.name)}`}
 ${r.features.length ? `<p>${esc(r.features.join(" · "))}</p>` : ""}
 ${r.hours ? `<p>Mapped hours (unverified): ${esc(r.hours)}</p>` : ""}
 ${r.operator || r.brand ? `<p>Mapped operator / brand: ${esc(r.operator || r.brand)}</p>` : ""}
 <div class="links">${link(r.site, "Website & hours")}${link("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(r.name + " " + r.address), "Directions")}<button data-save="${esc(r.id)}">${saved.has(r.id) ? "Remove from saved" : "Save restaurant"}</button></div>
 ${related.length ? `<h3>Compare ${esc(r.cuisine)} price tiers</h3>${related.map((o) => `<button class="line" data-id="${esc(o.id)}">${esc(o.name)} <span>${esc(o.price)} →</span></button>`).join("")}` : ""}
 <h3>Evidence</h3>
 ${verifiedRecords(intelligence)
   .filter((x) => x.id === r.id)
   .map(
     (x) =>
       `<p><b>${esc(x.title)}</b> · ${esc(x.date)} · ${link(x.url, "Source")}<br>${esc(x.note || "")}</p>`,
   )
   .join("")}
 ${r.evidence.latest.length ? `<p>${r.gem ? "Hidden gem candidate · " : ""}${esc(r.evidence.trend)} · ${r.evidence.count} recent reviews ${r.evidence.conflict ? "· Sources disagree" : ""}</p>${r.evidence.latest.map((o) => link(o.url, o.date + " · " + o.count + " reviews")).join("")}` : ""}${link(r.url, r.award ? "Michelin Guide · " + r.award : r.source === "OpenStreetMap" ? "OpenStreetMap listing" : "Mentioned in local event")}
 <p>${r.award ? `Historical listing · ${r.date ? "Review dated " + esc(r.date) : "Review date unavailable"} · Imported ${esc(imported)}. ${r.date && !r.flags.length ? "Moderate" : "Low"} confidence in historical details. ${esc(r.flags.join(", "))}` : r.source === "OpenStreetMap" ? "Unrated · OpenStreetMap community listing · Import " + esc(directoryDate) + ". " : "Low confidence · Listed event date " + esc(r.date) + " · Unrated (discovered via local event listing)."} Current service unconfirmed.</p>
 <button data-action="method">How we score ↗</button><p>Images are AI illustrations.</p></div>`,
    r.name,
  );
}

function method() {
  modal(
    `<div class="panel"><h2>Inside the Radar</h2><p>Scores out of 100 compare historical evidence, not current customer satisfaction.</p>
 <h3>Food · 78%</h3>Michelin selections start at 77, Bib Gourmand at 85, 1 Star at 94, 2 Stars at 97, and 3 Stars at 100. These are editorial weights, not Michelin ratings.
 <h3>Value · 17%</h3>Food plus 12, less 8 per dollar sign above $, with a 10-point Bib Gourmand bonus, capped at 100. Price tiers describe the venue, not a particular dish.
 <h3>Rarity · 5%</h3>5 divided by the square root of the number of listings in the cuisine (minimum denominator 2). Rarity acts as a gentle discovery tiebreaker rather than dominating tier order.
 <h3>Confidence</h3>One professional review source per venue. We shrink the weighted result toward 70, retaining 75% plus up to 25% that decays exponentially with review age (730-day time constant, zero extra if undated). Conflicts halve that weight. Two exports of the same guide do not count as independent reviews. We withhold popularity and quality trends without independent observations. Where available, recent review samples adjust food by up to 60%, weighted by source credibility, count divided by count plus 25, and 120-day exponential decay. A spread above 15 halves the adjustment. The composite receives 78% of the food adjustment.
 <h3>Sources</h3><div class="links">${link("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors · ODbL")}${link("https://github.com/AlbertFranquet/michelin-map", "Guide archive")}${link("https://github.com/abobabo91/michelin-map", "Date cross-check")}${link("https://github.com/petedilworth/happy-hour-toronto", "Deal archive")}${link("https://github.com/eltonaguiar/findtorontoevents_antigravity.ca/blob/HEAD/events.json", "Events & local venues")}</div><p>Featured is a curated order. Distances are straight-line from the selected origin (default Port Credit). Images are AI illustrations of cuisines.</p></div>`,
    "Sources & scoring",
  );
}

$("#method").onclick = method;

function offers(col) {
  activeDealCol = col;
  const today = todayToronto();
  const verified = verifiedRecords(intelligence).filter(
    (x) =>
      x.kind === "deal" &&
      x.expires >= today &&
      (!x.starts || x.starts <= today),
  );
  const verifiedHtml = verified.length
    ? `<h3>Current dated offers</h3>${verified.map((x) => `<div class="line offer"><div><h2>${esc(x.title)}</h2><p>${esc(x.note)} · Reported ${esc(x.date)} · Ends ${esc(x.expires)}</p></div>${link(x.url, "Offer source")}</div>`).join("")}<h3>Historical archive</h3>`
    : "";
  content.innerHTML =
    verifiedHtml +
    `<p>Historical happy hours · Low confidence. Confirm prices and times with the venue. Starting prices in CAD, serving sizes may vary.</p><div class="tabs"><div role="tablist" aria-label="Drink categories">${["Beer", "Wine", "Cocktails"].map((t, i) => `<button role="tab" aria-selected="${i + 4 === col}" data-col="${i + 4}" class="${selected(i + 4, col)}">${t}</button>`).join("")}</div></div>
 ${deals
   .filter((d) => d[col])
   .sort((a, b) => a[col] - b[col])
   .map(
     (d) =>
       `<div class="line offer"><div><h2>${esc(d[0])}</h2>${esc(d[1])} · ${esc(d[2])}<p>${link(d[7], "Check source")} · Reported ${esc(d[3])}</p></div><h2>From $${esc(d[col])}</h2></div>`,
   )
   .join(
     "",
   )}<p>${link("https://github.com/petedilworth/happy-hour-toronto/blob/main/data.js", "Archive provenance")}</p>`;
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
      sort: p === "Rankings" ? "Radar score" : "Featured",
    };
    limit = 12;
    map = false;
    activeProfileId = null;
    render();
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
  if (col) offers(+col);
  if (a === "method") method();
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
    s = { ...defaults, sort: page === "Rankings" ? "Radar score" : "Featured" };
    render();
  }
};

async function boot() {
  readUrl();
  const [guide, local, events, directory, intel, archive] = await Promise.all(
    ["guide", "local", "events", "directory", "intelligence", "history"].map(
      async (n) => {
        const compressed = ["directory", "history"].includes(n);
        const res = await fetch("./" + n + ".json" + (compressed ? ".gz" : ""));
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
    ),
  );
  agenda = events;
  imported = guide.imported;
  directoryDate = directory.imported;
  intelligence = intel.records;
  historyData = archive;
  rawRows = mergeDirectory([...guide.rows, ...local], directory.rows);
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
