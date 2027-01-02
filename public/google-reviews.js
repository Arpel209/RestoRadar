// On-demand official Google Places UI Kit. No review data is extracted or archived.
const byId = (id) => document.getElementById(id);
const priority = [
  {
    "id": "kaiseki-yu-zen-hashimoto",
    "name": "Kaiseki Yu-zen Hashimoto",
    "address": "6 Garamond Ct., Toronto, M3C 1Z5, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/north-york/kaiseki-yu-zen-hashimoto"
  },
  {
    "id": "kappo-sato",
    "name": "Kappo Sato",
    "address": "575 Mount Pleasant Rd., Toronto, M4S 2M5, Canada",
    "source": "https://restaurantguru.com/Kappo-Sato-Toronto"
  },
  {
    "id": "hexagon",
    "name": "Hexagon",
    "address": "210 Lakeshore Rd. E., Oakville, L6M 3R7, Canada",
    "source": "https://wanderlog.com/place/details/1975232/hexagon-restaurant"
  },
  {
    "id": "alo",
    "name": "Alo",
    "address": "3rd Floor, 163 Spadina Ave., Toronto, M5V 2L6, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/chinatown/alo"
  },
  {
    "id": "akin-1212180",
    "name": "aKin",
    "address": "51 Colborne St., Toronto, M5E 1E3, Canada",
    "source": "https://torontolocal.biz/business/akin/"
  },
  {
    "id": "enigma-yorkville",
    "name": "Enigma Yorkville",
    "address": "23 St. Thomas St., Toronto, M5S 3E7, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/yorkville/enigma-yorkville"
  },
  {
    "id": "sushi-masaki-saito",
    "name": "Sushi Masaki Saito",
    "address": "88 Avenue Rd., Toronto, M5R 2H2, Canada",
    "source": "https://streetsoftoronto.com/streats/sushi-masaki-saito/"
  },
  {
    "id": "shoushin",
    "name": "Shoushin",
    "address": "3328 Yonge St., Toronto, M4N 2M4, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/midtown/shoushin"
  },
  {
    "id": "danico",
    "name": "DaNico",
    "address": "440 College St., Toronto, M5T 1T3, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/little-italy/danico"
  },
  {
    "id": "edulis",
    "name": "Edulis",
    "address": "169 Niagara St., Toronto, M5V 1C9, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/king-west/edulis"
  },
  {
    "id": "osteria-giulia",
    "name": "Osteria Giulia",
    "address": "134 Avenue Rd., Toronto, M5R 2H6, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/yorkville/osteria-giulia"
  },
  {
    "id": "don-alfonso-1890-toronto",
    "name": "Don Alfonso 1890",
    "address": "1 Harbour Sq., Toronto, M5J 1A6, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/waterfront/don-alfonso-1890"
  },
  {
    "id": "quetzal",
    "name": "Quetzal",
    "address": "419 College St., Toronto, M5T 1T1, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/little-italy/quetzal"
  },
  {
    "id": "aburi-hana",
    "name": "Aburi Hana",
    "address": "102 Yorkville Ave., Toronto, M5R 1B9, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/yorkville/aburi-hana"
  },
  {
    "id": "restaurant-20-victoria",
    "name": "Restaurant 20 Victoria",
    "address": "20 Victoria St., Unit 100, Toronto, M5C 2A1, Canada",
    "source": "https://tastingmenu.ca/restaurants/toronto/financial-district/restaurant-20-victoria"
  }
];
const query = byId("query");
const key = byId("key");
const status = byId("status");
const loadButton = byId("load");
const results = byId("results");
const detail = byId("detail");
const maps = byId("maps");
let libraryPromise;
let configuredKey;
let activeRequest = 0;
function updateMapLink() {
  maps.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query.value.trim() || "restaurants Ontario Canada");
}
function choose(text) {
  query.value = text;
  updateMapLink();
  activeRequest++;
  results.replaceChildren();
  detail.replaceChildren();
  status.textContent = "";
}
function loadPlaces(apiKey) {
  if (libraryPromise) {
    if (apiKey !== configuredKey) return Promise.reject(new Error("Reload the page to use a different API key."));
    return libraryPromise;
  }
  configuredKey = apiKey;
  // Load asynchronously, only after a user's explicit request.
  libraryPromise = new Promise((resolve, reject) => {
    const callback = "__restoGoogleReady";
    let finished = false;
    const finish = (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      delete window[callback];
      if (err) reject(err); else resolve();
    };
    const timeout = setTimeout(() => finish(new Error("Google Maps did not respond.")), 20000);
    window[callback] = () => finish();
    window.gm_authFailure = () => {
      finish(new Error("Google rejected the API key."));
      status.textContent = "Google rejected the API key. Check API activation, allowed referrers and billing, or open Google Maps.";
    };
    const script = document.createElement("script");
    const params = new URLSearchParams({ key: apiKey, callback, loading: "async", v: "weekly" });
    script.src = "https://maps.googleapis.com/maps/api/js?" + params.toString();
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.onerror = () => finish(new Error("Google Maps could not load."));
    document.head.append(script);
  }).then(() => google.maps.importLibrary("places"));
  return libraryPromise;
}
function showPlaces(text, requestId) {
  if (requestId !== activeRequest) return;
  const search = document.createElement("gmp-place-search");
  search.setAttribute("selectable", "");
  const all = document.createElement("gmp-place-all-content");
  const request = document.createElement("gmp-place-text-search-request");
  request.setAttribute("max-result-count", "5");
  request.textQuery = text;
  search.append(all, request);
  search.addEventListener("gmp-load", () => {
    if (requestId === activeRequest) status.textContent = "Select the matching restaurant and verify its street address.";
  });
  search.addEventListener("gmp-error", () => {
    if (requestId === activeRequest) status.textContent = "Google could not return results. Check your key or use the Google Maps link.";
  });
  search.addEventListener("gmp-select", (event) => {
    if (requestId !== activeRequest || !event.place) return;
    const widget = document.createElement("gmp-place-details");
    const selection = document.createElement("gmp-place-details-place-request");
    selection.place = event.place;
    widget.append(selection, document.createElement("gmp-place-all-content"));
    detail.replaceChildren(widget);
    widget.addEventListener("gmp-load", () => widget.scrollIntoView({block:"start",behavior:"smooth"}));
  });
  results.replaceChildren(search);
}
query.addEventListener("input", updateMapLink);
byId("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = query.value.trim(), apiKey = key.value.trim();
  if (!text || !apiKey) {
    status.textContent = "Enter a browser API key to view reviews here, or use the free Google Maps link above.";
    return;
  }
  const requestId = ++activeRequest;
  results.replaceChildren(); detail.replaceChildren();
  loadButton.disabled = true;
  status.textContent = "Requesting live results from Google…";
  try {
    await loadPlaces(apiKey);
    showPlaces(text, requestId);
  } catch {
    if (requestId === activeRequest) status.textContent = "Google Maps could not load. Check your restricted key and enabled APIs, or open Google Maps. Reload to try a different key.";
  } finally {
    loadButton.disabled = false;
  }
});
for (const item of priority) {
  const li = document.createElement("li"), button = document.createElement("button");
  button.type = "button"; button.textContent = item.name;
  button.addEventListener("click", () => { choose(item.name + " " + item.address); query.focus(); window.scrollTo({top:0,behavior:"smooth"}); });
  const address = document.createElement("small"); address.textContent = item.address;
  const source = document.createElement("a"); source.href = item.source; source.target = "_blank"; source.rel = "noopener noreferrer"; source.textContent = "Research reference ↗";
  li.append(button,address,source); byId("priority").append(li);
}
choose(new URLSearchParams(location.search).get("q")?.slice(0,300) || "");
