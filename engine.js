export const clean = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

export const DEFAULT_ORIGIN = {
  name: "Port Credit",
  lat: 43.5515,
  lng: -79.5868,
};

export function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function foodTier(award) {
  if (!award) return null;
  if (award.includes("3 Star")) return 100;
  if (award.includes("2 Star")) return 97;
  if (award.includes("Star")) return 94;
  if (award === "Bib Gourmand") return 85;
  return 77;
}

export function index(rows, now = Date.now(), origin = DEFAULT_ORIGIN) {
  const count = new Map();
  for (const r of rows) {
    if (r.cuisine && (r.award || r.dish))
      count.set(r.cuisine, (count.get(r.cuisine) || 0) + 1);
  }
  return rows.map((r) => {
    const features = (r.features || [])
      .map((f) => String(f).trim())
      .filter(Boolean);
    const cuisineCount = r.cuisine ? count.get(r.cuisine) || 0 : 0;
    const rarity = cuisineCount ? 1 / Math.sqrt(Math.max(2, cuisineCount)) : 0;
    const age = r.date
      ? Math.max(0, (now - Date.parse(r.date)) / 86400000)
      : Infinity;
    const recent = Math.exp(-age / 730);
    const food = foodTier(r.award);
    const value =
      food !== null
        ? Math.max(
            0,
            Math.min(
              100,
              food +
                12 -
                8 * Math.max(0, (r.price || "").length - 1) +
                (r.award === "Bib Gourmand" ? 10 : 0),
            ),
          )
        : null;
    const confidence = (r.flags?.length ? 0.5 : 1) * (0.75 + 0.25 * recent);
    const score =
      food !== null
        ? Math.round(
            70 + confidence * (food * 0.78 + value * 0.17 + 5 * rarity - 70),
          )
        : null;
    const km =
      Number.isFinite(r.lat) && Number.isFinite(r.lng)
        ? Math.round(distanceKm(origin.lat, origin.lng, r.lat, r.lng) * 100) /
          100
        : r.km;
    return {
      ...r,
      features,
      km,
      score,
      guideScore: score,
      guideFood: food,
      guideValue: value,
      food,
      value,
      rare: Boolean(cuisineCount && cuisineCount <= 4),
      categoryText: clean(
        [
          r.name,
          r.cuisine,
          ...(r.cuisines || []),
          r.dish,
          r.note,
          ...features,
          ...(r.menuHighlights || []),
        ].join(" "),
      ),
      cuisineText: clean([r.cuisine, ...(r.cuisines || [])].join(" ")),
      search: clean(
        [
          r.name,
          r.dish,
          r.note,
          r.area,
          r.address,
          r.city,
          r.cuisine,
          r.category,
          ...(r.cuisines || []),
          ...features,
          ...(r.menuHighlights || []),
        ].join(" "),
      ),
    };
  });
}

export function filter(rows, s) {
  const terms = clean(s.query).trim().split(/\s+/).filter(Boolean);
  return rows.filter(
    (r) =>
      r.km <= s.radius &&
      (!s.city || r.city === s.city) &&
      (!s.area || r.area === s.area) &&
      (!s.cuisine || r.cuisine === s.cuisine) &&
      (!s.price || r.price === s.price) &&
      (!s.feature || r.features.includes(s.feature)) &&
      terms.every((q) => r.search.includes(q)) &&
      (s.pick === "Hidden gems"
        ? r.gem
        : s.pick === "Trends"
          ? r.evidence?.trend
          : s.pick === "Best value"
            ? r.value != null || r.award === "Bib Gourmand"
            : s.pick === "Rare finds"
              ? r.rare && r.dish
              : s.pick === "Signature dishes"
                ? r.dish
                : s.pick === "Patios"
                  ? r.features.includes("Terrace")
                  : true),
  );
}
