// Each observation represents one non-overlapping reporting window per publisher.
// Keep the latest two snapshots per publisher for like-for-like comparisons.
const host = (url) => new URL(url).hostname.replace(/^www\./, "");

function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarize(observations, now = Date.now()) {
  const publishers = new Map();
  for (const o of observations) {
    if (
      !/^https:\/\//.test(o.url) ||
      !(o.food >= 0 && o.food <= 100) ||
      !Number.isInteger(o.count) ||
      o.count < 1 ||
      !(o.credibility > 0 && o.credibility <= 1)
    )
      continue;
    const age = (now - Date.parse(o.date)) / 86400000;
    if (!(age >= 0 && age <= 365)) continue;
    const key = host(o.url);
    if (!publishers.has(key)) publishers.set(key, new Map());
    publishers.get(key).set(o.date, {
      ...o,
      weight:
        ((o.credibility * o.count) / (o.count + 25)) * Math.exp(-age / 120),
    });
  }
  const latest = [],
    changes = [];
  for (const periods of publishers.values()) {
    const [a, b] = [...periods.values()].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    latest.push(a);
    if (
      b &&
      Math.min(a.count, b.count) >= 20 &&
      a.weight > 0.1 &&
      b.weight > 0.1
    )
      changes.push(a.food - b.food);
  }
  const total = latest.reduce((n, o) => n + o.weight, 0);
  const food = total
    ? latest.reduce((n, o) => n + o.food * o.weight, 0) / total
    : null;
  const count = latest.reduce((n, o) => n + o.count, 0);
  const trend =
    changes.length < 2
      ? ""
      : changes.every((n) => n >= 5)
        ? "Improving"
        : changes.every((n) => n <= -5)
          ? "Declining"
          : "";
  return {
    food,
    trend,
    count,
    latest,
    weight: Math.min(0.6, total / 3),
    conflict: latest.length
      ? Math.max(...latest.map((o) => o.food)) -
          Math.min(...latest.map((o) => o.food)) >
        15
      : false,
  };
}

export function addSignals(rows, observations, now) {
  const enriched = rows.map((r) => {
    const evidence = summarize(
      observations.filter((o) => o.id === r.id),
      now,
    );
    if (!evidence.latest.length || !r.score) return { ...r, evidence };
    const adjustment =
      (evidence.food - r.food) *
      evidence.weight *
      (evidence.conflict ? 0.5 : 1);
    return {
      ...r,
      evidence,
      score: Math.round(r.score + 0.78 * adjustment),
      food: Math.round(r.food + adjustment),
    };
  });
  for (const r of enriched) {
    const e = r.evidence;
    if (
      !r.score ||
      e.latest.length < 2 ||
      e.conflict ||
      e.food < 88 ||
      e.count < 40
    )
      continue;
    const counts = enriched
      .filter(
        (x) =>
          x.cuisine === r.cuisine &&
          x.city === r.city &&
          x.evidence.latest.length === e.latest.length &&
          x.evidence.latest.every((a) =>
            e.latest.some(
              (b) => host(a.url) === host(b.url) && a.date === b.date,
            ),
          ),
      )
      .map((x) => x.evidence.count)
      .sort((a, b) => a - b);
    r.gem = counts.length >= 5 && e.count < median(counts) / 2;
  }
  return enriched;
}
