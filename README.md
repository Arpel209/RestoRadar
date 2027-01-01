# RestoRadar

A static Greater Toronto dining guide centered on Port Credit (43.5515, −79.5868). The 40 km limit uses great-circle distance. Travel distance can be longer. Editorial coverage skews toward central Toronto. A listing does not establish that a business is still open.

## Develop and deploy

Use Node 22.12+ or 24. Run `npm ci` then `npm run dev`. The checked-in JSON makes the app usable without a database or API keys. Saved places use browser local storage.

- `npm test` runs offline data, filtering and scoring checks.
- `npm run smoke` checks the running app with Chromium at 1360 and 390 pixels. Install Chromium at /usr/bin/chromium or adjust smoke.mjs for your platform. APP_URL defaults to the Vite dev server.
- `npm run build` creates dist. Import the repository in Vercel using its Vite preset, npm ci, npm run build and dist. No functions, persistent server storage or paid API required. Check current Hobby usage and noncommercial restrictions before deploying.
- `npm run format` / `npm run format:check` format or verify formatting with Prettier.
- `npm run refresh` needs Python 3.10+, timezone data and curl. The weekly GitHub Actions job runs on Tuesdays at 10:27 UTC or manually. It tests, builds and commits changed snapshots. This requires Actions and repository contents write permissions on the default branch. With protected branches use a reviewed pull request instead. `Publish RestoRadar` tests, builds and pushes `dist/` to the `gh-pages` branch.

## Sources and editorial boundaries

- [Michelin map archive](https://github.com/AlbertFranquet/michelin-map) supplies names, coordinates, website links, price bands, amenities and historical guide selections. [Second export](https://github.com/abobabo91/michelin-map) supplies review dates where URL slugs match and checks category and position. Both draw on the same publication. The import date is the last snapshot change, not a restaurant verification date. No full review text is stored. Update `notes.tsv` for hand-written dish and neighbourhood annotations (fields separated by pipes: exact name, area, illustration index, dish and optional note) and `closures.json` for closed-venue exclusions. Review names shared by multiple branches before adding notes.
- [Find Toronto Events](https://github.com/eltonaguiar/findtorontoevents_antigravity.ca/blob/HEAD/events.json) supplies event leads and venue addresses. `listings.py` only accepts configured publisher domains and filters out dating/singles mixers. Dated events use regional text matching and Toronto calendar dates, not the restaurant distance filter. Verify dates with organizers. Local venues are allowlisted separately and unscored. Four use explicitly approximate district positions. An event date is not a review date. The source may stop updating.
- [Toronto happy hour archive](https://github.com/petedilworth/happy-hour-toronto/blob/HEAD/data.js) supplies four manually transcribed historical leads in `special.js`. The price comparison uses lower bounds by drink category. Check serving sizes and current terms. Calendars and deals require manual review.
- [Natural Earth](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_lakes.geojson) provides the public-domain Lake Ontario outline below Leaflet tiles. Map tiles are © OpenStreetMap contributors. Follow the [usage policy](https://operations.osmfoundation.org/policies/tiles/) and use a suitable provider if traffic increases. Density shows overlapping 700 m circles for matching listings. Dense pins cluster automatically at wider zoom levels. The WebP contact sheets are generated food illustrations.
- Verify source terms, attribution requirements and rights before redistribution. No automatic direct scraping of restricted platforms. Inspect changed venue sites and source licenses before adding providers. Network errors, severe feed shrinkage or failing checks prevent the scheduled commit. Git history retains previous editions.

## Ranking and extension

See Sources & scoring in the app for the formula in `engine.js` (78% Food / 17% Value / 5% Rarity, with differentiated Michelin star tiers and confidence shrinkage/decay). Food and value are proxies based on guide selection and coarse price bands. Distances recalculate client-side from the selected starting point (default Port Credit) or browser geolocation. Featured order follows `notes.tsv`. Atmosphere filters use recorded features. Rare finds measure sample scarcity. They cannot establish local popularity.

For authorized, independently reviewed data, append records to observations.json with restaurant id, HTTPS url, ISO date, count (positive integer), food (0–100), credibility (0–1). Use comparable non-overlapping reporting windows and document the publisher's sampling and weighting rationale before ingestion. Never put individual review text or identifying data here. No independent review batches are bundled.

signals.js collapses duplicate publisher dates, discounts old or small samples and requires corroborating changes of at least five points from two publishers for trends. Gem candidates need two publishers, 40 reviews, weighted food of at least 88, no major disagreement and less than half the median sample size among at least five matched venues in the same city and cuisine. Review volume is only an attention proxy. The app hides these filters until eligible observations exist.

Current gaps include live menu and hours extraction, equivalent portion-level dish prices, first-party photography, complete chef profiles, independent review feeds and systematic opening coverage. Website and directions links support checking current details. Expanding coverage should begin with licensed, branch-specific menu and review feeds for the western GTA.
