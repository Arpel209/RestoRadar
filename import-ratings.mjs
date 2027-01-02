// Import data only where the provider grants redistribution and derived ranking rights.
// CLI: node import-ratings.mjs path/to/authorized.json
// CI: RESTORADAR_RATINGS_FEED=https://authorized.example/ratings.json node import-ratings.mjs
import { readFile, writeFile, rename } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { validRating, WEIGHTS } from "./ratings.js";
import { sanitizeMaps } from "./maps-evidence.js";
const readJSON = async (p) => JSON.parse(await readFile(p, "utf8"));
const path = process.argv[2],
  feed = process.env.RESTORADAR_RATINGS_FEED;
if (!path && !feed) {
  console.log(
    "No authorized ratings feed configured; keeping existing observations.",
  );
  process.exit(0);
}
const target = "public/ratings.json";
const input = path
  ? await readJSON(path)
  : await (async () => {
      if (new URL(feed).protocol !== "https:")
        throw Error("Ratings feed must use HTTPS");
      const response = await fetch(feed, {
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok)
        throw Error("Ratings feed unavailable: " + response.status);
      return response.json();
    })();
if (!Array.isArray(input.records) || !input.records.length)
  throw Error("Expected non-empty records array");
const guide = await readJSON("public/guide.json");
const local = await readJSON("public/local.json");
const directory = JSON.parse(
  gunzipSync(await readFile("public/directory.json.gz")),
);
const ids = new Set(
  [...guide.rows, ...local, ...directory.rows].map((r) => r.id),
);
const old = await readJSON(target);
const records = new Map(
  old.records.map((x) => [[x.id, x.provider, x.date].join("|"), x]),
);
for (const r of input.records) {
  // Explicit rights confirmation is a human/provider assertion, not proof of license.
  if (!validRating(r) || !ids.has(r.id))
    throw Error("Invalid or unmatched rating record: " + String(r.id));
  if (
    r.dimensions &&
    Object.entries(r.dimensions).some(
      ([k, v]) =>
        !Object.hasOwn(WEIGHTS, k) ||
        k === "customer" ||
        !Number.isFinite(v) ||
        v < 0 ||
        v > 100,
    )
  )
    throw Error("Invalid dimension: " + r.id);
  // Keep only specified fields; never import raw review text or user identity.
  const {
    id,
    provider,
    url,
    rights,
    date,
    rating,
    count,
    reliability,
    dimensions,
    upstream,
  } = r;
  const maps = sanitizeMaps(r.maps, date);
  records.set([id, provider, date].join("|"), {
    id,
    provider,
    url,
    rights,
    date,
    rating,
    count,
    reliability,
    ...(dimensions ? { dimensions } : {}),
    ...(upstream ? { upstream } : {}),
    ...(maps ? { maps } : {}),
  });
}
const output = [...records.values()].sort(
  (a, b) =>
    a.id.localeCompare(b.id) ||
    a.provider.localeCompare(b.provider) ||
    a.date.localeCompare(b.date),
);
await writeFile(
  target + ".tmp",
  JSON.stringify({ records: output }, null, 2) + "\n",
);
await rename(target + ".tmp", target);
console.log(
  "Validated " + input.records.length + " authorized rating records.",
);
