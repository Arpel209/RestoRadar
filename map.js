import L from "leaflet";
import lake from "./ontario.json";
import "leaflet/dist/leaflet.css";

const DEFAULT_ORIGIN = {
  name: "Port Credit",
  lat: 43.5515,
  lng: -79.5868,
};

// Spread markers that share identical coordinates (e.g. district estimates).
function spreadRows(rows) {
  const buckets = new Map();
  for (const r of rows) {
    const key = `${r.lat.toFixed(4)},${r.lng.toFixed(4)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(r);
  }
  const result = [];
  for (const group of buckets.values()) {
    if (group.length === 1) {
      result.push({ row: group[0], pos: [group[0].lat, group[0].lng] });
      continue;
    }
    const radius = 0.0011;
    group.forEach((row, i) => {
      const angle = (2 * Math.PI * i) / group.length;
      result.push({
        row,
        pos: [
          row.lat + Math.sin(angle) * radius * 0.72,
          row.lng + Math.cos(angle) * radius,
        ],
      });
    });
  }
  return result;
}

// Lightweight greedy screen-space clustering so nearby pins/clusters never overlap.
function clusterItems(map, items, minDistPx = 38) {
  const clusters = [];
  for (const item of items) {
    const pt = map.latLngToContainerPoint(item.pos);
    let target = null;
    for (const c of clusters) {
      if (Math.hypot(pt.x - c.x, pt.y - c.y) < minDistPx) {
        target = c;
        break;
      }
    }
    if (target) {
      const n = target.items.length;
      target.x = (target.x * n + pt.x) / (n + 1);
      target.y = (target.y * n + pt.y) / (n + 1);
      target.items.push(item);
    } else {
      clusters.push({ x: pt.x, y: pt.y, items: [item] });
    }
  }
  return clusters.map((c) => c.items);
}

export function draw(el, rows, open, origin = DEFAULT_ORIGIN) {
  const points = rows.length
    ? rows.map((r) => [r.lat, r.lng])
    : [[origin.lat, origin.lng]];
  const map = L.map(el, { scrollWheelZoom: false }).fitBounds(points, {
    padding: [36, 36],
    maxZoom: 14,
  });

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

  const dots = L.layerGroup().addTo(map);
  const density = L.layerGroup();
  const densityCanvas = L.canvas({ padding: 0.5 });
  const spread = spreadRows(rows);

  function renderDensity() {
    density.clearLayers();
    if (!map.hasLayer(density)) return;
    const bounds = map.getBounds().pad(0.1);
    const visible = spread.filter(({ pos }) => bounds.contains(pos));
    // Aggregate fine-grained points for large regional views; retain counts via opacity.
    const bins = new Map();
    for (const item of visible) {
      const pt = map.latLngToContainerPoint(item.pos);
      const key = Math.floor(pt.x / 12) + ":" + Math.floor(pt.y / 12);
      const bin = bins.get(key) || { pos: item.pos, count: 0 };
      bin.count++;
      bins.set(key, bin);
    }
    for (const { pos, count } of bins.values())
      L.circle(pos, {
        radius: 700,
        stroke: false,
        renderer: densityCanvas,
        fillColor: "#db421a",
        fillOpacity: Math.min(0.55, 0.12 + Math.log(count) * 0.07),
        interactive: false,
      }).addTo(density);
  }

  function renderDots() {
    dots.clearLayers();
    const zoom = map.getZoom();
    const inView = spread.filter(({ pos }) =>
      map.getBounds().pad(0.15).contains(pos),
    );
    const groups =
      zoom >= 16 ? inView.map((s) => [s]) : clusterItems(map, inView);
    for (const group of groups) {
      if (group.length === 1) {
        const { row: r, pos } = group[0];
        const label = document.createElement("span");
        label.textContent = r.name + (r.approx ? " (district estimate)" : "");
        L.circleMarker(pos, {
          radius: 8,
          dashArray: r.approx ? "3 2" : null,
          color: "white",
          weight: 2,
          fillColor: "#c44325",
          fillOpacity: 1,
        })
          .bindTooltip(label, { sticky: false })
          .on("click", (e) => {
            e.target.closeTooltip();
            open(r);
          })
          .addTo(dots);
      } else {
        const avgLat = group.reduce((s, x) => s + x.pos[0], 0) / group.length;
        const avgLng = group.reduce((s, x) => s + x.pos[1], 0) / group.length;
        const marker = L.marker([avgLat, avgLng], {
          icon: L.divIcon({
            className: "map-cluster",
            html: `<span>${group.length}</span>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          }),
        });
        marker.on("click", () => {
          const bounds = L.latLngBounds(group.map((x) => x.pos));
          map.fitBounds(bounds, {
            padding: [48, 48],
            maxZoom: Math.min(15, map.getZoom() + 2),
          });
        });
        marker.addTo(dots);
      }
    }
  }

  renderDots();
  map.on("moveend", renderDots);
  map.on("moveend", renderDensity);
  map.on("overlayadd", renderDensity);

  L.circleMarker([origin.lat, origin.lng], {
    radius: 6,
    color: "#174f59",
    weight: 2.5,
    fillColor: "#ffffff",
    fillOpacity: 1,
    interactive: false,
  })
    .bindTooltip(origin.name, {
      permanent: true,
      direction: "bottom",
      offset: [0, 8],
      className: "origin-label",
      interactive: false,
    })
    .addTo(map);

  L.control
    .layers({}, { Restaurants: dots, Density: density }, { collapsed: false })
    .addTo(map);

  return () => {
    map.off("moveend", renderDots);
    map.off("moveend", renderDensity);
    map.off("overlayadd", renderDensity);
    map.remove();
  };
}
