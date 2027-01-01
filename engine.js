export const clean = (s) =>
  String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function index(rows, now = Date.now()) {
  const count = new Map();
  for (const r of rows) count.set(r.cuisine, (count.get(r.cuisine) || 0) + 1);
  return rows.map((r) => {
    const rarity = 1 / Math.sqrt(count.get(r.cuisine));
    const age = r.date
      ? Math.max(0, (now - Date.parse(r.date)) / 86400000)
      : Infinity;
    const recent = Math.exp(-age / 730);
    const food = r.award?.includes("Star")
      ? 98
      : r.award === "Bib Gourmand"
        ? 88
        : 80;
    const value = Math.min(
      100,
      food + 16 - 8 * r.price.length + (r.award === "Bib Gourmand" ? 10 : 0),
    );
    const confidence = (r.flags.length ? 0.5 : 1) * (0.7 + 0.3 * recent);
    const score = r.award
      ? Math.round(
          70 + confidence * (food * 0.7 + value * 0.2 + 10 * rarity - 70),
        )
      : null;
    return {
      ...r,
      score,
      food: r.award ? food : null,
      value: r.award ? value : null,
      rare: rarity >= 0.5,
      search: clean(
        [
          r.name,
          r.dish,
          r.note,
          r.area,
          r.address,
          r.city,
          r.cuisine,
          ...r.features,
        ].join(" "),
      ),
    };
  });
}
export function filter(rows, s) {
  return rows.filter(
    (r) =>
      r.km <= s.radius &&
      (!s.city || r.city === s.city) &&
      (!s.area || r.area === s.area) &&
      (!s.cuisine || r.cuisine === s.cuisine) &&
      (!s.price || r.price === s.price) &&
      (!s.feature || r.features.includes(s.feature)) &&
      clean(s.query)
        .trim()
        .split(/\s+/)
        .every((q) => r.search.includes(q)) &&
      (s.pick === "Hidden gems"
        ? r.gem
        : s.pick === "Trends"
          ? r.evidence.trend
          : s.pick === "Best value"
            ? r.award === "Bib Gourmand"
            : s.pick === "Rare finds"
              ? r.rare && r.dish
              : s.pick === "Signature dishes"
                ? r.dish
                : s.pick === "Patios"
                  ? r.features.includes("Terrace")
                  : true),
  );
}
