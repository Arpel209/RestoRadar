// Ratings from first-party or explicitly licensed sources only.
// Google Maps is linked separately; its content is not copied into this database.
import { clean } from "./engine.js";
import { validPlaceId } from "./research.js";
export const WEIGHTS = Object.freeze({
  customer: 40,
  value: 20,
  specialty: 15,
  consistency: 10,
  discovery: 10,
  service: 5,
});
export const LABELS = {
  customer: "Customer satisfaction",
  value: "Value for money",
  specialty: "Signature dishes",
  consistency: "Consistency",
  discovery: "Culinary uniqueness",
  service: "Service & atmosphere",
};
const DAY = 86400000;
const finite = (x) => Number.isFinite(x);
const clamp = (x, min = 0, max = 100) => Math.max(min, Math.min(max, x));
function host(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}
const validDate = (d, now) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d || "") &&
  finite(Date.parse(d)) &&
  Date.parse(d) <= now;
const peerKey = (r) => clean(r.cuisine || r.category || "other");
const average = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
export function googleReviewUrl(r) {
  return (
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(
      [
        r.name,
        r.address || r.city,
        "Ontario Canada",
        Number.isFinite(r.lat) && Number.isFinite(r.lng)
          ? r.lat + "," + r.lng
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    ) + (validPlaceId(r.googlePlaceId) ? "&query_place_id=" + encodeURIComponent(r.googlePlaceId) : "")
  );
}
export function validRating(x, now = Date.now()) {
  return !!(
    x?.id &&
    typeof x.provider === "string" && x.provider.trim() &&
    (x.upstream == null || (typeof x.upstream === "string" && /^[a-z0-9][a-z0-9 ._-]{0,79}$/i.test(x.upstream))) &&
    host(x.url) &&
    typeof x.rights === "string" &&
    x.rights.trim() &&
    validDate(x.date, now) &&
    (now - Date.parse(x.date)) / DAY <= 730 &&
    finite(x.rating) &&
    x.rating >= 1 &&
    x.rating <= 5 &&
    Number.isInteger(x.count) &&
    x.count > 0 &&
    finite(x.reliability) &&
    x.reliability > 0 &&
    x.reliability <= 1
  );
}
export function scoreRatings(rows, data = [], now = Date.now()) {
  const byId = new Map(),
    peers = new Map();
  const canonical = new Map();
  const ambiguous = new Set(rows.filter(r=>r.ratingIdentityUncertain).map(r=>r.id));
  for (const r of rows) {
    canonical.set(String(r.id), r.id);
    for (const alias of r.aliases || []) canonical.set(String(alias), r.id);
  }
  for (const x of data) {
    if (!validRating(x, now)) continue;
    const id = canonical.get(String(x.id));
    if (id == null || ambiguous.has(id)) continue;
    if (!byId.has(id)) byId.set(id, new Map());
    const records = byId.get(id);
    const publisher = x.upstream ? "upstream:"+x.upstream.toLowerCase().trim() : "host:"+host(x.url);
    const previous=records.get(publisher);
    if (!previous || previous.date < x.date || (previous.date===x.date && (previous.reliability < x.reliability || (previous.reliability===x.reliability && previous.count<x.count)))) records.set(publisher,x);
  }
  // Category priors require a reasonable cohort of actual rating aggregates.
  // Each establishment counts once, avoiding chain/review-volume dominance.
  for (const r of rows) {
    const sources = [...(byId.get(r.id)?.values() || [])];
    const supported = sources.filter(
      (x) => x.count >= 30 && (now - Date.parse(x.date)) / DAY <= 365,
    );
    if (!supported.length) continue;
    const key = peerKey(r);
    if (!peers.has(key)) peers.set(key, { count: 0, sum: 0, byId: new Map() });
    const bucket = peers.get(key),
      avg = average(supported.map((x) => x.rating));
    bucket.count++;
    bucket.sum += avg;
    bucket.byId.set(r.id, avg);
  }
  return rows.map((r) => {
    const sources = [...(byId.get(r.id)?.values() || [])];
    const bucket = peers.get(peerKey(r)),
      self = bucket?.byId.get(r.id);
    const peerSample = (bucket?.count || 0) - (self == null ? 0 : 1);
    const prior =
      peerSample >= 10 ? (bucket.sum - (self || 0)) / peerSample : 4;
    const weights = sources.map(
      (x) =>
        x.reliability *
        Math.exp(-(now - Date.parse(x.date)) / (365 * DAY)) *
        Math.min(x.count, 500),
    );
    const total = weights.reduce((a, b) => a + b, 0);
    // 30-review prior for shrinkage; never add a score to a location with no reviews.
    const adjusted = total
      ? sources.reduce((s, x, i) => s + x.rating * weights[i], 30 * prior) /
        (30 + total)
      : null;
    const customer = adjusted == null ? null : clamp(adjusted * 20);
    const dimensions = { customer };
    for (const dimension of Object.keys(WEIGHTS).filter(
      (k) => k !== "customer",
    )) {
      const good = sources
        .map((x, i) => ({
          value: x.dimensions?.[dimension],
          weight: weights[i],
        }))
        .filter(
          (x) =>
            finite(x.value) && x.value >= 0 && x.value <= 100 && x.weight > 0,
        );
      dimensions[dimension] = good.length
        ? good.reduce((s, x) => s + x.value * x.weight, 0) /
          good.reduce((s, x) => s + x.weight, 0)
        : null;
    }
    const coverage = Object.entries(WEIGHTS).reduce(
      (a, [k, w]) => a + (dimensions[k] == null ? 0 : w),
      0,
    );
    // No universal overall score if evidence is incomplete. Keep partial dimensions visible.
    const score =
      coverage === 100
        ? Math.round(
            Object.entries(WEIGHTS).reduce(
              (a, [k, w]) => a + (dimensions[k] * w) / 100,
              0,
            ),
          )
        : null;
    const count = sources.length ? Math.max(...sources.map((x) => x.count)) : 0;
    const conflict =
      sources.length > 1 &&
      Math.max(...sources.map((x) => x.rating)) -
        Math.min(...sources.map((x) => x.rating)) >=
        0.7;
    const confidence = !sources.length
      ? "No customer evidence"
      : conflict
        ? "Conflicting sources"
        : total >= 150
          ? "High"
          : total >= 30
            ? "Moderate"
            : "Low";
    return {
      ...r,
      score,
      customerScore: customer == null ? null : Math.round(customer),
      dimensions,
      coverage,
      confidence,
      ratingSources: sources,
      ratingCount: count,
      adjustedRating: adjusted,
      peerPrior: prior,
      peerSample,
      value: dimensions.value == null ? null : Math.round(dimensions.value),
      specialty:
        dimensions.specialty == null ? null : Math.round(dimensions.specialty),
      discovery:
        dimensions.discovery == null ? null : Math.round(dimensions.discovery),
      consistency:
        dimensions.consistency == null
          ? null
          : Math.round(dimensions.consistency),
      service:
        dimensions.service == null ? null : Math.round(dimensions.service),
      ratingStatus:
        score != null
          ? "Overall"
          : customer != null
            ? "Customer only"
            : r.guideScore != null
              ? "Guide selection"
              : "Unrated",
    };
  });
}
