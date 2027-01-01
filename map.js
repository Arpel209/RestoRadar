import L from "leaflet";
import lake from "./ontario.json";
import "leaflet/dist/leaflet.css";
export function draw(el, rows, open) {
  const map = L.map(el, { scrollWheelZoom: false }).fitBounds(
    [[43.5515, -79.5868], ...rows.map((r) => [r.lat, r.lng])],
    { padding: [32, 32], maxZoom: 14 },
  );
  map.createPane("base");
  map.getPane("base").style.zIndex = 150;
  L.geoJSON(lake, {
    pane: "base",
    interactive: false,
    style: {
      fillColor: "#b0d6de",
      fillOpacity: 1,
      color: "#8fbbc6",
      weight: 1,
    },
  }).addTo(map);
  for (const [name, lat, lng] of [
    ["Mississauga", 43.6, -79.68],
    ["Toronto", 43.67, -79.39],
    ["Oakville", 43.46, -79.72],
    ["Burlington", 43.325, -79.82],
    ["Lake Ontario", 43.5, -79.48],
  ]) {
    L.marker([lat, lng], {
      pane: "base",
      interactive: false,
      icon: L.divIcon({ className: "cityLabel", html: name }),
    }).addTo(map);
  }
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const dots = L.layerGroup().addTo(map),
    density = L.layerGroup();
  for (const r of rows) {
    const pos = [r.lat, r.lng],
      label = document.createElement("span");
    label.textContent = r.name + (r.approx ? " (district estimate)" : "");
    L.circleMarker(pos, {
      radius: 8,
      dashArray: r.approx ? "3 2" : null,
      color: "white",
      weight: 2,
      fillColor: "#c44325",
      fillOpacity: 1,
    })
      .bindTooltip(label)
      .on("click", () => open(r))
      .addTo(dots);
    L.circle(pos, {
      radius: 700,
      stroke: false,
      fillColor: "#db421a",
      fillOpacity: 0.14,
      interactive: false,
    }).addTo(density);
  }
  L.circleMarker([43.5515, -79.5868], { color: "#174f59" })
    .bindTooltip("Port Credit", { permanent: true })
    .addTo(map);
  L.control
    .layers({}, { Restaurants: dots, Density: density }, { collapsed: false })
    .addTo(map);
  return () => map.remove();
}
