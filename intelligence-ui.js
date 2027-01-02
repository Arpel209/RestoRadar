import {
  atlas,
  categories,
  powerRank,
  coverage,
  recommend,
  verifiedRecords,
  menuIntelligence,
  optimalOrders,
  todayToronto,
} from "./intel.js";
import { coveragePercent, sourceStatus } from "./evidence.js";
import { civicCoverage, recentLicenceLeads } from "./civic.js";
import { clean } from "./engine.js";
import { filterDeals, itemLabel, windowLabel, torontoClock } from "./deals.js";
import { groups, classifyRankings } from "./rankings.js";
import { googleReviewUrl, LABELS } from "./ratings.js";
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const link = (url, label) =>
  /^https?:\/\//.test(url || "")
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`
    : "";
const money = (n) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
const date = (s) => esc(s || "Not yet collected");
const name = (r) =>
  `<button class="intel-name" data-id="${esc(r.id)}">${esc(r.name)}</button>`;
const empty = (t) => `<p class="intel-empty">${esc(t)}</p>`;
const row = (r, detail = "") =>
  `<div class="intel-row"><div>${name(r)}<p>${esc([r.area, r.cuisine, r.price, r.km.toFixed(1) + " km"].filter(Boolean).join(" · "))}</p>${detail ? `<p>${esc(detail)}</p>` : ""}</div>${r.score != null ? `<b class="intel-score">${r.score}<small>Overall</small></b>` : r.customerScore != null ? `<b class="intel-score">${r.customerScore}<small>Customer</small></b>` : r.guideScore != null ? `<b class="intel-score guide-badge">${r.guideScore}<small>Guide</small></b>` : `<span class="intel-unrated">Unrated</span>`}</div>`;
const list = (rows, msg, detail) =>
  rows.length ? rows.map((r) => row(r, detail?.(r))).join("") : empty(msg);
const section = (heading, body, sub = "") =>
  `<section class="intel-panel"><h2>${heading}</h2>${sub ? `<p class="intel-sub">${sub}</p>` : ""}${body}</section>`;
const record = (r) =>
  `<div class="intel-row"><div><strong>${esc(r.title)}</strong><p>${esc(r.note || "")}</p><p>${date(r.date)} · ${link(r.url, "Evidence")}</p></div></div>`;
const groupBars = (pairs) =>
  pairs.length
    ? pairs
        .slice(0, 10)
        .map(
          ([key, n]) =>
            `<div class="intel-bar"><span>${esc(key)}</span><div><i style="width:${(100 * n) / pairs[0][1]}%"></i></div><b>${n}</b></div>`,
        )
        .join("")
    : empty("No tagged listings.");
const btn = (page, text) =>
  `<button class="intel-link" data-page="${page}">${text} →</button>`;
const detail = (r) => r.dish || r.award || "";
const eventLine = (e) =>
  `<div class="intel-row"><div><strong>${esc(e.title)}</strong><p>${date(e.date)} · ${esc(e.place)}</p></div>${link(e.url, e.source)}</div>`;
const prompts = [
  "Best dining opportunity tonight",
  "Exceptional value for two",
  "Rare discoveries I've never tried",
  "Best brunch in Mississauga",
  "Worth the drive",
  "Best omakase",
  "Best smokehouse",
  "Date night",
];
const typeLabels = {
  opening: "Opening leads",
  inspection: "Inspection records",
  chef: "Chef changes",
  ownership: "Ownership changes",
  closure: "Closure reports",
  deal: "Verified offers",
  menu: "Menu observations",
};

export function renderIntel(page, el, state) {
  const {
    rows,
    agenda,
    records,
    history,
    directoryDate,
    imported,
    radius,
    seen,
    toggleSeen,
    deals, dealData, origin, civicData, municipalData, websiteData,
  } = state;
  const scoped = rows.filter((r) => r.km <= radius);
  const ids = new Set(scoped.flatMap(r=>[r.id,...(r.aliases||[])]));
  const canonical = new Map(scoped.flatMap(r=>[r.id,...(r.aliases||[])].map(id=>[id,r.id])));
  const facts = verifiedRecords(records).filter((x) => !x.id || ids.has(x.id)).map(x=>x.id?{...x,id:canonical.get(x.id)}:x);
  const menu = page === "Market" ? menuIntelligence(facts) : null;
  const cc=page==="Briefing"||page==="Market"?civicCoverage(scoped):null;const licenceLeads=page==="Briefing"||page==="Signals"?recentLicenceLeads(scoped):[];
  const cov = page==="Briefing"||page==="Market"?coverage(scoped):null,
    dishes = page === "Dish Atlas" ? atlas(scoped, menuIntelligence(facts).latest) : page === "Briefing" ? atlas(scoped) : [];
  const rising = scoped.filter((r) => r.evidence?.trend === "Improving");
  const gems = scoped.filter((r) => r.gem);
  const events = agenda
    .filter((e) => e.date >= todayToronto())
    .sort((a, b) => a.date.localeCompare(b.date));
  const active = facts.filter(
    (x) =>
      x.kind === "deal" &&
      x.expires &&
      x.expires >= todayToronto() &&
      (!x.starts || x.starts <= todayToronto()),
  );
  const dealClock=torontoClock();
  const verifiedDeals=page==="Briefing"&&origin?filterDeals(dealData,rows,origin,{radius,officialOnly:true}):[];
  const todaysDeals=page==="Briefing"&&origin?filterDeals(dealData,rows,origin,{radius,officialOnly:true,day:dealClock.day}):[];
  const dealBrief=({name,address,km,offers})=>`<div class="intel-row"><div><strong>${esc(name)}</strong><p>${esc(offers[0].title)} · ${esc(offers[0].windows.map(windowLabel).join(" / "))}</p><p>${esc(offers[0].items.slice(0,3).map(x=>x.name+" "+itemLabel(x)).join(" · "))}</p><p>${km.toFixed(1)} km · ${link(offers[0].source,"Menu")}</p></div></div>`;
  const datedOpen = facts.filter((x) => x.kind === "opening");
  const declines = scoped.filter(
    (r) => r.evidence?.trend === "Declining" || r.evidence?.conflict,
  );
  const note =
    "Customer scores use sourced reviews; guide selections are separate editorial evidence. Unrated directory matches are not recommendations.";
  const leadList = (kind) => {
    const matching = facts
      .filter((x) => x.kind === kind)
      .sort((a, b) => b.date.localeCompare(a.date));
    return matching.length
      ? matching.map(record).join("")
      : empty("No sourced records in this edition.");
  };
  if (page === "Briefing") {
    const local = scoped.filter(r=>r.km<=Math.min(radius,10));
    const localTop=powerRank(local,"Best value");
    const top = (localTop.length?localTop:powerRank(scoped, "Best value")).slice(0, 3);
    const rare = powerRank(scoped, "Rare discoveries").slice(0, 3);
    const today = todayToronto();
    const popular = scoped.filter(r=>r.km<=Math.min(radius,10)&&r.manualEvidence?.reportedGoogle?.count>0&&!r.ratingIdentityUncertain&&r.manualEvidence?.status!=="verify").sort((a,b)=>b.manualEvidence.reportedGoogle.count-a.manualEvidence.reportedGoogle.count||a.km-b.km).slice(0,8);
    const popularList=popular.map(r=>{const c=r.manualEvidence.reportedGoogle;return `<div class="intel-row"><div>${name(r)}<p>${r.km.toFixed(1)} km · ${c.count.toLocaleString()}${c.qualifier==="at least"?"+":""} reported reviews · ${link(c.source,"Venue source")}</p></div><b class="intel-score">${c.rating.toFixed(1)}<small>Claim /5</small></b></div>`}).join("");
    const ratingPct = coveragePercent(cov.customerRated,scoped.length);
    const source = (label, stamp, days) => `<div><small>${label}</small><strong>${date(stamp)}</strong><span>${sourceStatus(stamp,today,days)}</span></div>`;
    el.innerHTML = `<div class="intel-edition">${esc(origin?.name||"GTA")} · ${date(today)}<span>${scoped.length.toLocaleString()} mapped listings</span></div>
      <div class="intel-grid">
      ${section("Popular nearby",popularList||empty("No venue-published review counts in this radius."),"Within "+Math.min(radius,10)+" km · ordered by venue-reported Google review volume, not quality. Not live or used for rankings.")}
      ${section("Today’s deals", todaysDeals.slice(0,3).map(dealBrief).join("") + (todaysDeals.length===0?empty("No venue-published offers for today in the selected radius."):"") + btn("Deal Radar","Find more deals"), "Published schedules, not live availability")}
      <div class="intel-feature">${section("The dining opportunity", list(top, "No scored options.", (r) => (r.value != null ? "Value " + r.value + "/100" : r.award + " · guide value " + r.guideValue + "/100")) + btn("Rankings", "Full rankings"), localTop.length?"Nearby customer value evidence or guide picks":"Wider-area picks; no qualifying nearby options")}</div>
      ${section("Something new to try", list(rare, "No rare dish annotations.", detail) + btn("Dish Atlas", "Explore the atlas"), "Rare within the current dataset")}
      ${section("Rising stars", list(rising, "No corroborated positive trends yet.", (r) => r.evidence.trend) + btn("Signals", "View signals"))}
      ${section("Hidden gems", list(gems, "No candidates meet the independent evidence threshold yet.") + btn("Signals", "View signals"))}
      ${section("Upcoming", events.slice(0, 4).map(eventLine).join("") || empty("No dated events."))}
      </div>
      <section class="evidence-ledger" aria-label="Evidence coverage">
        <div class="evidence-summary"><div><small>Customer rating coverage</small><strong>${cov.customerRated.toLocaleString()} <span>/ ${scoped.length.toLocaleString()}</span></strong><p>${ratingPct.toFixed(1)}% of mapped listings have qualifying customer evidence. Guide choices are separate.</p></div>
        <div class="evidence-track" role="meter" aria-label="Customer rating coverage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${ratingPct.toFixed(2)}"><i style="width:${ratingPct}%"></i></div></div>
        <div class="evidence-sources">${source("Guide",imported,30)}${source("Directory",directoryDate,14)}${source("Civic import",civicData?.imported,30)}</div>
      </section>
      <div class="intel-kpis">${[
        [cov.guideRated, "Guide selections"],
        [cc.inspections,"Inspection records"],
        [cc.licences,"Historical licence matches"],
        [cc.websites,"Known websites"],
        [scoped.filter(r=>r.websiteEvidence?.menu).length,"Documented menus"],
        [dishes.length, "Documented dishes"],
        [verifiedDeals.length, "Deal venues"],
        [licenceLeads.length, "Recent licence leads"],
      ].map(([n,t])=>`<div><strong>${n.toLocaleString()}</strong><span>${t}</span></div>`).join("")}</div>
      <p class="intel-foot">${note}</p>`;
  } else if (page === "Dish Atlas") {
    el.innerHTML = `<div class="intel-edition">${dishes.length} DOCUMENTED DISHES<span>Availability and prices need confirmation</span></div><div class="intel-controls"><input id="dish-query" type="search" placeholder="Search dishes, cuisines, restaurants…" aria-label="Search dishes"><button id="dish-untried">Untried only</button></div><div id="dish-results" class="intel-grid"></div>`;
    let untried = false;
    const draw = () => {
      const q = clean(el.querySelector("#dish-query").value);
      const matches = dishes.filter(
        (d) =>
          clean(
            [d.name, d.cuisine, ...d.venues.map((r) => r.name)].join(" "),
          ).includes(q) &&
          (!untried || !seen.has("dish:" + clean(d.name))),
      );
      el.querySelector("#dish-results").innerHTML =
        matches
          .map((d) =>
            section(
              esc(d.name),
              `<p>${esc(d.cuisine)} · ${d.venues.length} documented venue${d.venues.length === 1 ? "" : "s"}</p>${d.venues.map((r) => row(r, r.note)).join("")}<button class="intel-link" data-tried="${esc("dish:" + clean(d.name))}">${seen.has("dish:" + clean(d.name)) ? "✓ Tried · undo" : "Mark as tried"}</button>`,
            ),
          )
          .join("") || empty("No matching dishes.");
    };
    el.querySelector("#dish-query").oninput = draw;
    el.querySelector("#dish-untried").onclick = (e) => {
      untried = !untried;
      e.target.setAttribute("aria-pressed", untried);
      draw();
    };
    el.querySelector("#dish-results").onclick = (e) => {
      const b = e.target.closest("[data-tried]");
      if (b) {
        toggleSeen(b.dataset.tried);
        draw();
      }
    };
    draw();
  } else if (page === "Oracle") {
    el.innerHTML = `<div class="oracle-box"><h2>Find the right dining opportunity.</h2><form id="oracle-form" class="intel-controls"><input id="oracle-query" aria-label="Ask the culinary oracle" placeholder="Best seafood within 20 km…" required><button class="oracle-submit">Find places</button></form><div class="oracle-prompts">${prompts.map((p) => `<button data-prompt="${esc(p)}">${esc(p)}</button>`).join("")}</div><p class="intel-sub">Evidence-based local search; no paid AI or live booking API.</p></div><div id="oracle-results"></div>`;
    const draw = (q) => {
      const result = recommend(scoped, q, seen);
      const matches = /never tried/.test(clean(q))
        ? result.rows.filter((r) => !seen.has("dish:" + clean(r.dish)))
        : result.rows;
      const budgetMatch = q.match(
        /(?:\$\s*|under\s+|budget\s+)(\d+(?:\.\d+)?)(?![\d.])/i,
      );
      const budget =
        budgetMatch &&
        !/km\b/i.test(
          q.slice(
            budgetMatch.index,
            budgetMatch.index + budgetMatch[0].length + 3,
          ),
        )
          ? +budgetMatch[1]
          : 0;
      const people = /for four|4 people|for 4/i.test(q) ? 4 : 2;
      const orders = budget
        ? optimalOrders(facts, budget, people).filter((o) => ids.has(o.id))
        : [];
      const orderHtml = budget
        ? section(
            "Three-course orders",
            orders.length
              ? orders
                  .slice(0, 5)
                  .map(
                    (o) =>
                      `<div class="intel-row"><div>${name(scoped.find((r) => r.id === o.id))}<p>${o.items.map((x) => esc(x.dish) + " " + money(x.price)).join(" · ")}</p><p>${o.items.map((x) => link(x.url, "Menu")).join(" · ")}</p></div><b>${money(o.total)}</b></div>`,
                  )
                  .join("")
              : empty(
                  "No recent sourced starter, main and dessert prices support this party budget.",
                ),
            "For " +
              people +
              " diners, before tax and tip. Lowest documented total.",
          )
        : "";
      el.querySelector("#oracle-results").innerHTML =
        section(
          esc(result.category),
          list(
            matches,
            "No evidence-supported matches. Try a broader cuisine or distance.",
            (r) =>
              [
                r.dish,
                r.award,
                r.value != null ? "Value " + r.value + "/100" : "",
                r.score != null ? "Radar " + r.score + "/100" : "",
              ]
                .filter(Boolean)
                .join(" · "),
          ) +
            (result.budget
              ? empty(
                  "Exact spend cannot be verified from price tiers. Check menus for current prices.",
                )
              : "") +
            (result.availability
              ? empty(
                  "Live hours, availability and reservations are not verified.",
                )
              : ""),
          note,
        ) + orderHtml;
    };
    el.querySelector("#oracle-form").onsubmit = (e) => {
      e.preventDefault();
      draw(el.querySelector("#oracle-query").value);
    };
    el.querySelector(".oracle-prompts").onclick = (e) => {
      if (e.target.dataset.prompt) {
        el.querySelector("#oracle-query").value = e.target.dataset.prompt;
        draw(e.target.dataset.prompt);
      }
    };
  } else if (page === "Rankings") {
    const all = groups.flatMap((g) => g.lists.map(([name]) => name));
    const cache = new Map(all.map((k) => [k, classifyRankings(scoped, k)]));
    const scoreLabel = (m) =>
      ({
        score: "Overall",
        customerScore: "Customer",
        value: "Value",
        specialty: "Specialty",
        discovery: "Discovery",
        consistency: "Consistency",
      })[m] || m;
    const rankRow = (r, metric, position, category) =>
      `<div class="power-row"><span class="power-rank">${position != null ? String(position + 1).padStart(2, "0") : "·"}</span><div class="power-place">${name(r)}<p>${esc([r.cuisine, r.area || r.city, r.price, r.km.toFixed(1) + " km"].filter(Boolean).join(" · "))}</p>${r.dish ? `<p class="power-dish">${esc(r.dish)}</p>` : ""}${r.civic?.inspection?`<p>Inspection: ${esc(r.civic.inspection.status)} · ${esc(r.civic.inspection.date)}</p>`:""}${link(googleReviewUrl(r), "Google reviews")}${r.websiteEvidence?.menu?" · "+link(r.websiteEvidence.menu,"Menu"):""}${(
        r.categoryEvidence || []
      )
        .filter((x) => x.categories.includes(category))
        .map((x) => " · " + link(x.url, "Format source"))
        .join(
          "",
        )}</div>${metric && r[metric] != null ? `<b class="power-score">${r[metric]}<small>${metric.startsWith("guide") ? "Guide" : scoreLabel(metric)}</small></b>` : '<span class="intel-unrated">Unrated</span>'}</div>`;
    let activeGroup = "The essentials",
      query = "",
      expanded = new Set();
    el.innerHTML = `<div class="power-intro"><div><strong>${all.length} dining categories</strong><p>Choose a style or experience. Each list separates sourced rankings from editorial picks and unrated matches.</p></div><button data-action="method" class="intel-link">Scoring methodology ↗</button></div>
    <div class="power-toolbar"><label class="power-search"><span>Find a category</span><input id="power-search" placeholder="Omakase, smokehouse, dim sum…" type="search"></label><div class="power-tabs" role="group" aria-label="Ranking sections">${["All", ...groups.map((g) => g.name)].map((n) => `<button data-group="${esc(n)}" aria-pressed="${activeGroup === n}">${esc(n)}</button>`).join("")}</div></div><div id="power-results"></div>`;
    const card = (k) => {
      const { def, ranked, customers, guides, unrated, total } = cache.get(k);
      const full = expanded.has(k),
        cap = full ? 15 : 3;
      const cluster = (title, items, metric, limit = cap) =>
        items.length
          ? `<div class="power-cluster"><h4>${title} <span>${items.length}</span></h4>${items
              .slice(0, limit)
              .map((r, i) => rankRow(r, metric, metric ? i : null, k))
              .join("")}</div>`
          : "";
      const guideMetric = def.metric === "value" ? "guideValue" : "guideScore";
      const body =
        cluster(scoreLabel(def.metric) + " rankings", ranked, def.metric) +
        cluster("Customer-rated picks", customers, "customerScore") +
        cluster("Editorial guide picks", guides, guideMetric) +
        cluster(
          "Directory leads · unranked",
          unrated,
          null,
          full
            ? 15
            : !ranked.length && !customers.length && !guides.length
              ? 3
              : 2,
        );
      return `<article class="power-card"><div class="power-card-head"><h3>${esc(k)}</h3><span>${total.toLocaleString()} matches</span></div>${body || empty("No documented matches yet.")}${total > 3 ? `<button class="power-expand" data-expand="${esc(k)}" aria-expanded="${full}">${full ? "Show compact list" : "Show more candidates"} ${full ? "−" : "+"}</button>` : ""}</article>`;
    };
    const draw = () => {
      const q = clean(query);
      const selection = groups
        .filter((g) => query.trim() || activeGroup === "All" || g.name === activeGroup)
        .map((g) => ({
          ...g,
          lists: g.lists.filter(
            ([k]) => !q || clean(k + " " + g.name).includes(q),
          ),
        }))
        .filter((g) => g.lists.length);
      el.querySelector("#power-results").innerHTML =
        selection
          .map(
            (g) =>
              `<section class="power-section"><div class="power-section-heading"><h2>${esc(g.name)}</h2><p>${esc(g.description)}</p></div><div class="power-grid">${g.lists.map(([k]) => card(k)).join("")}</div></section>`,
          )
          .join("") || empty("No matching categories. Try a broader search.");
    };
    el.querySelector("#power-search").oninput = (e) => {
      query = e.target.value;
      draw();
    };
    el.querySelector(".power-tabs").onclick = (e) => {
      const b = e.target.closest("[data-group]");
      if (!b) return;
      activeGroup = b.dataset.group;
      el.querySelectorAll("[data-group]").forEach((x) =>
        x.setAttribute("aria-pressed", x.dataset.group === activeGroup),
      );
      draw();
    };
    el.querySelector("#power-results").onclick = (e) => {
      const b = e.target.closest("[data-expand]");
      if (!b) return;
      const k = b.dataset.expand;
      expanded.has(k) ? expanded.delete(k) : expanded.add(k);
      draw();
      [...el.querySelectorAll("[data-expand]")]
        .find((x) => x.dataset.expand === k)
        ?.focus();
    };
    draw();
  } else if (page === "Signals") {
    const editions = history.editions || [];
    const latest = editions.at(-1),
      prev = editions.at(-2);
    const additions =
      latest && prev
        ? Object.entries(latest.venues).filter(([id]) => !prev.venues[id])
        : [];
    const removals =
      latest && prev
        ? Object.entries(prev.venues).filter(([id]) => !latest.venues[id])
        : [];
    const changes =
      latest && prev
        ? Object.entries(latest.venues).filter(
            ([id, v]) =>
              prev.venues[id] &&
              JSON.stringify(v) !== JSON.stringify(prev.venues[id]),
          )
        : [];
    const changeList = (items) =>
      items.length
        ? items
            .slice(0, 30)
            .map(
              ([id, v]) =>
                `<div class="intel-row"><div><strong>${esc(v[0])}</strong><p>${esc(id)} · ${date(latest.date)}</p></div></div>`,
            )
            .join("")
        : empty(
            prev ? "No changes recorded." : "Needs a second directory edition.",
          );
    el.innerHTML = `<div class="intel-grid">
    ${section("Opening radar", leadList("opening")+list(licenceLeads.slice(0,12),"No recent licence records in the available source.",r=>"Eating establishment licence issued "+r.civic.licence.issued), "Licence issuance is a research lead, not proof of an opening. The available source may be historical.")}
    ${section("Rising stars", list(rising, "Awaiting comparable independent reviews."))}
    ${section("Hidden gems", list(gems, "Awaiting independent peer comparisons."))}
    ${section(
      "Quality & review forensics",
      list(
        declines,
        "No corroborated declines or material disagreement.",
        (r) =>
          [
            r.evidence.trend,
            r.evidence.conflict ? "Publisher disagreement" : "",
          ]
            .filter(Boolean)
            .join(" · "),
      ),
      "Disagreement is a research flag, not proof of manipulation.",
    )}
    ${section("Public health", list(scoped.filter(r=>r.civic?.inspection&&r.civic.inspection.status!=="Pass").sort((a,b)=>b.civic.inspection.date.localeCompare(a.civic.inspection.date)).slice(0,12),"No non-pass latest records in this selection.",r=>r.civic.inspection.status+" · inspected "+r.civic.inspection.date)+leadList("inspection"), "Historical inspection outcomes; check the date and official source. No culinary rating inferred.")}
    ${section("Closure & ownership watch", leadList("closure") + leadList("ownership"))}
    ${section("Chef tracker", leadList("chef"))}
    ${section(
      "Guide watch",
      list(
        scoped
          .filter(
            (r) => r.award === "Selected" && r.evidence?.trend === "Improving",
          )
          .sort((a, b) => b.score - a.score),
        "No evidence-supported upgrade watch candidates.",
      ),
      "A qualifying trend is a research lead, not a Michelin prediction.",
    )}
    ${section("Newly indexed", changeList(additions), "Directory additions are not confirmed restaurant openings.")}
    ${section("Removed from index", changeList(removals), "Removal is not proof of closure.")}
    ${section("Listing changes", changeList(changes), "Recorded award, price band, operator or brand changed.")}
    </div>`;
  } else if (page === "Market") {
    const editions = history.editions || [];
    const latest = editions.at(-1);
    const brands = new Map();
    for (const r of scoped) {
      const b = r.operator || r.brand;
      if (b) brands.set(b, [...(brands.get(b) || []), r]);
    }
    const groups = [...brands.entries()]
      .filter(([, v]) => v.length > 1)
      .sort((a, b) => b[1].length - a[1].length);
    el.innerHTML = `<div class="intel-grid">
    ${section("Cuisine landscape", groupBars(cov.cuisines), "Count of tagged listings; not market share.")}
    ${section("Geographic coverage", groupBars(cov.cities), "Sparse coverage may reflect incomplete data rather than unmet demand.")}
    ${section(
      "Culinary white space",
      list(
        scoped
          .filter((r) => r.dish && r.rare)
          .sort((a, b) => a.km - b.km)
          .slice(0, 8),
        "No rare annotated cuisines.",
        detail,
      ),
      "Research starting points; no demand forecast.",
    )}
    ${section(
      "Restaurant genealogy",
      groups
        .slice(0, 12)
        .map(
          ([b, v]) =>
            `<h3>${esc(b)} · ${v.length} tagged locations</h3>${v
              .slice(0, 8)
              .map((r) => row(r))
              .join("")}`,
        )
        .join("") ||
        empty(
          "No multi-location operator or brand relationships in the directory yet.",
        ),
      "OSM operator/brand tags; legal ownership unverified.",
    )}
    ${section(
      "Menu price changes",
      menu.changes
        .slice(0, 20)
        .map(
          ({ latest, previous, percent }) =>
            `<div class="intel-row"><div><strong>${esc(latest.dish)}</strong><p>${money(previous.price)} → ${money(latest.price)} · ${link(latest.url, "Source")}</p></div><b>${percent >= 0 ? "+" : ""}${percent.toFixed(1)}%</b></div>`,
        )
        .join("") || empty("Comparable, dated dish observations are required."),
    )}
    ${section(
      "Culinary arbitrage",
      menu.bargains
        .slice(0, 12)
        .map(
          (x) =>
            `<div class="intel-row"><div><strong>${esc(x.title)}</strong><p>${money(x.price)} vs ${money(x.median)} peer median · ${link(x.url, "Source")}</p></div><b>${Math.round(x.saving * 100)}% below</b></div>`,
        )
        .join("") ||
        empty("No three-venue like-for-like price comparisons yet."),
    )}
    ${section("Menu archive", menu.latest.slice(0, 20).map(record).join("") || empty("No sourced dish prices yet. Historical menu additions/removals need complete snapshots."))}
    ${section(
      "Restaurant time machine",
      editions
        .slice(-12)
        .reverse()
        .map(
          (e) =>
            `<div class="intel-row"><time>${date(e.date)}</time><strong>${Object.keys(e.venues).length} indexed records</strong></div>`,
        )
        .join("") || empty("First edition pending."),
      latest ? "Latest archive: " + date(latest.date) : "",
    )}
    </div>`;
  }
}
