// Shared contract for untrusted, public-source observations.
export function evidenceDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
export function evidenceUrl(value) {
  if (typeof value !== "string") return false;
  try { const url = new URL(value); return url.protocol === "https:" && !!url.hostname && !url.username && !url.password; }
  catch { return false; }
}
// An alias that points at more than one branch is never a rating match.
export function canonicalIds(rows) {
  const map = new Map(), ambiguous = new Set();
  for (const row of rows) {
    for (const key of [row.id, ...(row.aliases || [])].map(String)) {
      if (map.has(key) && map.get(key) !== row.id) ambiguous.add(key);
      else map.set(key, row.id);
    }
  }
  for (const key of ambiguous) map.delete(key);
  return map;
}
export function sourceStatus(date, today, maxAge) {
  if (!evidenceDate(date) || !evidenceDate(today) || date > today) return "Unknown";
  return (Date.parse(today)-Date.parse(date))/86400000 > maxAge ? "Older snapshot" : "Recent snapshot";
}
export function coveragePercent(count, all) {
  return all > 0 ? 100 * count / all : 0;
}
