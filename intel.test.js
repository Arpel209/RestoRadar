import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { index } from "./engine.js";
import {
  atlas,
  mergeDirectory,
  powerRank,
  recommend,
  menuIntelligence,
  verifiedRecords,
} from "./intel.js";
const rows = index(JSON.parse(readFileSync("public/guide.json")).rows);
test("atlas and ranked categories use real guide evidence", () => {
  assert(atlas(rows).length > 10);
  assert(powerRank(rows, "Best value").every((r) => r.value != null));
  assert(
    recommend(rows, "Best brunch in Toronto").rows.every(
      (r) => r.features.includes("Brunch") && r.city === "Toronto",
    ),
  );
  assert(recommend(rows, "best value under $100 tonight").budget);
  assert(recommend(rows, "best value under $100 tonight").availability);
  assert(recommend(rows, "best within 10 km").rows.every((r) => r.km <= 10));
});
test("near-identical OSM names merge but distant branches remain", () => {
  const r = rows[0],
    fake = { ...r, id: "osm-node-1", source: "OpenStreetMap" };
  assert.equal(mergeDirectory([r], [fake]).length, 1);
  assert.equal(mergeDirectory([r], [{ ...fake, lat: r.lat + 0.01 }]).length, 2);
});
test("prices may only compare matching portions and dated sources", () => {
  const base = {
    kind: "menu",
    title: "Example",
    id: "a",
    dish: "Example",
    portion: "200 g",
    currency: "CAD",
    url: "https://example.org/menu",
    date: "2026-01-01",
    price: 10,
    comparison: "Example",
  };
  const other = { ...base, date: "2026-02-01", price: 12 };
  const all = [
    base,
    other,
    { ...other, id: "b", price: 15 },
    { ...other, id: "c", price: 20 },
    { ...other, id: "d", portion: "400 g", price: 5 },
  ];
  const result = menuIntelligence(all, "2026-03-01");
  assert.equal(result.changes.length, 1);
  assert(Math.abs(result.changes[0].percent - 20) < 1e-8);
  assert.equal(result.bargains[0].id, "a");
  assert.equal(
    verifiedRecords([{ ...base, date: "2027-01-01" }], "2026-03-01").length,
    0,
  );
});

test("party orders only use recent three-course menu evidence", async () => {
  const { optimalOrders } = await import("./intel.js");
  const base = {
    kind: "menu",
    title: "Example",
    id: "venue",
    portion: "one serving",
    currency: "CAD",
    url: "https://example.org/menu",
    date: "2026-02-01",
  };
  const menu = [
    ["starter", 6],
    ["main", 15],
    ["dessert", 5],
  ].map(([course, price]) => ({ ...base, course, dish: course, price }));
  assert.equal(optimalOrders(menu, 60, 2, "2026-03-01")[0].total, 52);
  assert.equal(optimalOrders(menu, 50, 2, "2026-03-01").length, 0);
  assert.equal(optimalOrders(menu, 60, 2, "2026-07-01").length, 0);
});

test("documented nearby branches remain distinct even below the geometric duplicate threshold",()=>{
  const a={id:"x",name:"Coffee Chain",lat:43.5,lng:-79.6,url:"https://example.com/x"};
  const b={...a,id:"y",lng:-79.6005,url:"https://example.com/y"};
  const evidence={records:[{id:"x",expectedName:a.name,address:"Library, 10 University Dr",source:a.url,date:"2027-01-01"},{id:"y",expectedName:b.name,address:"Main Hall, 10 University Dr",source:b.url,date:"2027-01-01"}]};
  assert.equal(mergeDirectory([], [a,b]).length,1);
  assert.equal(mergeDirectory([], [a,b],evidence,"2027-01-01").length,2);
});
