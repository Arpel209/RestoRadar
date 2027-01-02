import { clean, distanceKm } from "./engine.js";

export const todayToronto = (now = new Date()) =>
  now.toLocaleDateString("sv-SE", { timeZone: "America/Toronto" });
const order = (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.km - b.km;
const safeUrl = (url) => /^https:\/\//.test(url || "");
const validDate = (date) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date || "") && Number.isFinite(Date.parse(date));

export function mergeDirectory(rows, directory, research = null, now = todayToronto()) {
  const byName = new Map();
  const key = (name) => clean(name).replace(/[^a-z0-9]/g, "");
  const evidence=new Map((research?.records||[]).filter(r=>r?.id&&r.expectedName&&safeUrl(r.source)&&validDate(r.date)&&r.date<=now).map(r=>[r.id,r]));
  const lookup=r=>[r.id,...(r.aliases||[])].map(id=>evidence.get(id)).find(e=>e&&key(e.expectedName)===key(r.name));
  const branchCompatible=(a,b)=>{
    const x=lookup(a),y=lookup(b);
    if(!x||!y)return true;
    // Two researched branches can be within 250 m (campuses, stations, malls).
    // Different documented identities must not share one canonical review pool.
    if(x.googlePlaceId&&y.googlePlaceId&&x.googlePlaceId!==y.googlePlaceId)return false;
    if(x.address&&y.address&&key(x.address)!==key(y.address))return false;
    return true;
  };
  const result = rows.map((r) => ({ ...r, aliases: [...(r.aliases || [])] }));
  for (const row of result) {
    const name = key(row.name);
    byName.set(name, [...(byName.get(name) || []), row]);
  }
  for (let row of directory) {
    if (
      !row.id ||
      !row.name ||
      !Number.isFinite(row.lat) ||
      !Number.isFinite(row.lng) ||
      !safeUrl(row.url)
    )
      continue;
    const name = key(row.name);
    const match = (byName.get(name) || []).find(
      (x) => distanceKm(x.lat, x.lng, row.lat, row.lng) < 0.25 && branchCompatible(x,row),
    );
    if (match) {
      if (row.id !== match.id && !match.aliases?.includes(row.id)) {
        match.aliases ??= [];
        match.aliases.push(row.id);
      }
      continue;
    }
    row = { ...row, aliases: [...(row.aliases || [])] };
    result.push(row);
    byName.set(name, [...(byName.get(name) || []), row]);
  }
  return result;
}

export function atlas(rows, menu = []) {
  const groups = new Map();
  const byId = new Map(rows.map(row => [row.id, row]));
  const menuRows = menu.flatMap(item => {
    const row = byId.get(item.id);
    return row ? [{ ...row, dish: item.dish, note: item.note }] : [];
  });
  for (const row of [...rows.filter(r => r.dish), ...menuRows]) {
    const k = clean(row.dish).trim();
    if (!groups.has(k))
      groups.set(k, { name: row.dish, cuisine: row.cuisine, venues: [] });
    const venues = groups.get(k).venues;
    if (!venues.some(venue => venue.id === row.id)) venues.push(row);
  }
  return [...groups.values()]
    .map((d) => ({ ...d, venues: d.venues.sort(order) }))
    .sort(
      (a, b) =>
        a.venues.length - b.venues.length || a.name.localeCompare(b.name),
    );
}

export { categories } from "./rankings.js";
import { categories, classifyRankings } from "./rankings.js";
export function powerRank(rows, category) {
  const result = classifyRankings(rows, category);
  return [...result.ranked, ...result.customers, ...result.guides];
}

export function verifiedRecords(records, now = todayToronto()) {
  return (Array.isArray(records) ? records : []).filter(
    (x) =>
      x &&
      safeUrl(x.url) &&
      validDate(x.date) &&
      x.date <= now &&
      typeof x.kind === "string" &&
      typeof x.title === "string" &&
      x.title.trim(),
  );
}
// Menu prices need like-for-like portions and currency; never infer prices from dollar signs.
export function menuIntelligence(records, now = todayToronto()) {
  const menu = verifiedRecords(records, now).filter(
    (x) =>
      x.kind === "menu" &&
      x.id &&
      x.dish &&
      x.portion &&
      x.currency === "CAD" &&
      Number.isFinite(x.price) &&
      x.price > 0,
  );
  const series = new Map();
  for (const x of menu) {
    const k = [x.id, clean(x.dish), clean(x.portion), x.currency].join("|");
    if (!series.has(k)) series.set(k, new Map());
    series.get(k).set(x.date, x);
  }
  const groups = [...series.values()].map((m) =>
    [...m.values()].sort((a, b) => b.date.localeCompare(a.date)),
  );
  const changes = groups
    .filter((g) => g.length >= 2)
    .map(([latest, previous]) => ({
      latest,
      previous,
      percent: 100 * (latest.price / previous.price - 1),
    }))
    .sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent));
  const latest = groups.map((g) => g[0]);
  const comparable = new Map();
  for (const x of latest) {
    // Require explicit equivalent dish group and serving unit.
    if (!x.comparison) continue;
    const k = [clean(x.comparison), clean(x.portion)].join("|");
    if (!comparable.has(k)) comparable.set(k, []);
    comparable.get(k).push(x);
  }
  const bargains = [...comparable.values()]
    .filter((g) => new Set(g.map((x) => x.id)).size >= 3)
    .flatMap((g) => {
      const sorted = g.map((x) => x.price).sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const median =
        sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      return g
        .filter((x) => x.price < median)
        .map((x) => ({ ...x, median, saving: 1 - x.price / median }));
    })
    .sort((a, b) => b.saving - a.saving);
  return { latest, changes, bargains };
}

export function recommend(rows, query, seen = new Set()) {
  const q = clean(query);
  const candidate =
    Object.keys(categories).find((k) => q.includes(clean(k))) ||
    (/cheap|deal|budget|under|value|affordable/.test(q)
      ? "Best value"
      : /rare|unique|never tried|unusual/.test(q)
        ? "Rare discoveries"
        : /brunch|breakfast/.test(q)
          ? "Brunch"
          : /drive|worth traveling/.test(q)
            ? "Worth the drive"
            : /date|romantic|anniversary/.test(q)
              ? "Date night"
              : "Best overall");
  const intent = Object.keys(categories).find(
    (k) => k !== "Best overall" && k !== "Best value" && q.includes(clean(k)),
  );
  const terms = [
    ...new Set(rows.map((r) => clean(r.cuisine)).filter(Boolean)),
  ].filter((x) =>
    new RegExp(
      "(^|[^a-z])" + x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z]|$)",
    ).test(q),
  );
  const cities = [
    ...new Set(rows.map((r) => clean(r.city)).filter(Boolean)),
  ].filter((x) => q.includes(x));
  const max = q.match(/(?:within|under|less than)\s+(\d+)\s*km/);
  let scope = rows.filter(
    (r) =>
      (!terms.length || terms.includes(clean(r.cuisine))) &&
      (!cities.length || cities.includes(clean(r.city))) &&
      (!max || r.km <= Number(max[1])),
  );
  if (/never tried|new to me/.test(q))
    scope = scope.filter((r) => !seen.has(r.id));
  if (intent && intent !== candidate) scope = scope.filter(categories[intent]);
  const ranked = powerRank(scope, candidate);
  return {
    category: candidate,
    rows: ranked.slice(0, 5),
    budget: /\$\s*\d+|\d+\s*(?:dollars|cad)|under\s+\d+(?!\s*km)/.test(q),
    availability: /tonight|today|now|open/.test(q),
  };
}

export function coverage(rows) {
  const group = (field) =>
    Object.entries(
      rows.reduce((a, r) => {
        if (r[field]) a[r[field]] = (a[r[field]] || 0) + 1;
        return a;
      }, Object.create(null)),
    ).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    cities: group("city"),
    cuisines: group("cuisine"),
    scored: rows.filter((r) => r.score != null).length,
    customerRated: rows.filter((r) => r.customerScore != null).length,
    guideRated: rows.filter((r) => r.guideScore != null).length,
    dishes: rows.filter((r) => r.dish).length,
  };
}

// Build one starter/main/dessert combination per venue from fresh, equivalent menu observations.
// Budget is for the party, before taxes/tips, with one serving of each course per person.
export function optimalOrders(
  records,
  budget,
  people = 2,
  now = todayToronto(),
) {
  if (!(budget > 0) || ![2, 4].includes(people)) return [];
  const groups = new Map();
  for (const x of menuIntelligence(records, now).latest) {
    if (
      !["starter", "main", "dessert"].includes(x.course) ||
      (Date.parse(now) - Date.parse(x.date)) / 86400000 > 90
    )
      continue;
    if (!groups.has(x.id))
      groups.set(x.id, { starter: [], main: [], dessert: [] });
    groups.get(x.id)[x.course].push(x);
  }
  const picks = [];
  for (const [id, courses] of groups) {
    const sorted = Object.values(courses).map((xs) =>
      xs.sort((a, b) => a.price - b.price).slice(0, 50),
    );
    let best = null;
    for (const a of sorted[0])
      for (const b of sorted[1])
        for (const c of sorted[2]) {
          const total = (a.price + b.price + c.price) * people;
          if (total <= budget && (!best || total < best.total))
            best = { id, total, items: [a, b, c] };
        }
    if (best) picks.push(best);
  }
  return picks.sort((a, b) => a.total - b.total);
}
