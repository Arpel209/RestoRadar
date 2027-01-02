// Automated feeds require authorization; local manual factual snapshots retain explicit provenance.
// CLI: node import-ratings.mjs path/to/authorized.json
// CI: RESTORADAR_RATINGS_FEED=https://authorized.example/ratings.json node import-ratings.mjs
import { readFile, writeFile, rename } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { evidenceUrl } from "./evidence.js";
import { validRating, OPTIONAL_DIMENSIONS } from "./ratings.js";
import { sanitizeMaps } from "./maps-evidence.js";
import { mergeCivic } from "./civic.js";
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
      if (!evidenceUrl(feed))
        throw Error("Ratings feed must use HTTPS");
      const response = await fetch(feed, {
        signal: AbortSignal.timeout(30000),
        redirect: "error",
      });
      if (!response.ok)
        throw Error("Ratings feed unavailable: " + response.status);
      // Bound bytes even when Content-Length is absent or compressed.
      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      try {
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 10 * 1024 * 1024) throw Error("Ratings feed exceeds 10 MiB");
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    })();
if (!Array.isArray(input.records) || !input.records.length)
  throw Error("Expected non-empty records array");
const guide = await readJSON("public/guide.json");
const local = await readJSON("public/local.json");
const directory = JSON.parse(
  gunzipSync(await readFile("public/directory.json.gz")),
);
const civic = await readFile("public/civic.json.gz").then(
  bytes => JSON.parse(gunzipSync(bytes)).rows,
  error => {
    if (error.code === "ENOENT") return [];
    throw error;
  },
);
const ids = new Set(
  mergeCivic([...guide.rows, ...local, ...directory.rows], civic).map(r => r.id),
);
const old = await readJSON(target);
const records = new Map(
  old.records.map((x) => [JSON.stringify([x.id, x.provider, x.upstream || "", x.date]), x]),
);
const batch = new Map();
for (const r of input.records) {
  // Explicit rights confirmation is a human/provider assertion, not proof of license.
  if (!validRating(r) || !ids.has(r.id) || (r.sourceType === "public snapshot" && !path))
    throw Error("Invalid or unmatched rating record: " + String(r.id));
  if (
    r.dimensions != null &&
    (typeof r.dimensions !== "object" || Array.isArray(r.dimensions) || Object.entries(r.dimensions).some(
      ([k, v]) =>
        !OPTIONAL_DIMENSIONS.includes(k) ||
        !Number.isFinite(v) ||
        v < 0 ||
        v > 100,
    ))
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
    sourceType,
    note,
  } = r;
  const maps = sanitizeMaps(r.maps, date);
  const key = JSON.stringify([id, provider, upstream || "", date]);
  const record = {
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
    ...(sourceType === "public snapshot" && path ? { sourceType, ...(typeof note === "string" ? {note:note.slice(0,300)} : {}) } : {}),
    ...(maps ? { maps } : {}),
  };
  // Duplicate delivery is idempotent; contradictory records in one batch are rejected.
  if (batch.has(key) && JSON.stringify(batch.get(key)) !== JSON.stringify(record))
    throw Error("Conflicting rating observations for one provider/upstream/date: " + id);
  batch.set(key, record);
  records.set(key, record);
}
const output = [...records.values()].sort(
  (a, b) =>
    a.id.localeCompare(b.id) ||
    a.provider.localeCompare(b.provider) ||
    a.date.localeCompare(b.date),
);
const serialized = JSON.stringify({ records: output }, null, 2) + "\n";
if (serialized !== await readFile(target, "utf8")) {
  const temp = target + "." + process.pid + ".tmp";
  await writeFile(temp, serialized, {flag:"wx"});
  await rename(temp, target);
}
console.log(
  "Validated " + input.records.length + " source-linked rating observations.",
);
