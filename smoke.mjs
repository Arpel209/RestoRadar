import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME_BIN || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  for (const width of [1360, 390]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on("pageerror", (error) => errors.push(error));
    await p.goto(process.env.APP_URL || "http://localhost:5173");
    await p.waitForSelector(".intel-kpis");
    assert(await p.locator(".evidence-ledger").isVisible());
    assert.equal(await p.locator("#edition-warning").isVisible(), false);
    const palettes=new Set();
    for(const theme of ["terracotta","midnight","citrus","atelier","neon"]){
      await p.selectOption("#theme-choice",theme);
      await p.waitForFunction(value=>document.documentElement.dataset.theme===value,theme);
      await p.waitForTimeout(550);
      palettes.add(await p.locator("html").evaluate(el=>getComputedStyle(el).backgroundColor));
      assert(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
      await p.screenshot({path:"/tmp/resto-"+theme+"-"+width+".png"});
    }
    assert.equal(palettes.size,5);
    await p.reload();
    await p.waitForSelector(".intel-kpis");
    assert.equal(await p.locator("#theme-choice").inputValue(),"neon");
    await p.emulateMedia({reducedMotion:"reduce"});
    await p.selectOption("#theme-choice","terracotta");
    assert.equal(await p.locator("html").getAttribute("data-theme"),"terracotta");
    assert(await p.getByRole("heading",{name:"Popular nearby"}).isVisible());
    const gemPanel=p.locator(".intel-panel").filter({has:p.getByRole("heading",{name:"Hidden gems",exact:true})});
    assert.equal(await gemPanel.locator(".intel-row").count(),10);
    await p.screenshot({path:"/tmp/resto-briefing-"+width+".png"});
    await p.click("[data-page=Discover]");
    await p.waitForSelector("article");
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "/tmp/r" + width + ".png" });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth === innerWidth,
      ),
    );
    await p.locator(".mark").first().click();
    await p.click("article h2 button");
    await p.waitForSelector("dialog[open]");
    await p.click(".close");
    await p.click(".saved");
    assert.equal(await p.locator("article").count(), 1);
    await p.click("[data-page=Discover]");
    await p.fill("input", "dosa");
    assert.match(await p.innerText("article"), /Guru Lukshmi/);
    await p.fill("input", "Papa Giuseppe");
    await p.getByRole("button", { name: "Papa Giuseppe's", exact: true }).click();
    const profile = p.getByRole("dialog", { name: "Papa Giuseppe's" });
    const photos = new URL(await profile.getByRole("link", { name: "Google Maps photos" }).getAttribute("href"));
    assert.equal(photos.hostname, "www.google.com");
    assert.equal(photos.searchParams.get("query_place_id"), "ChIJnXGgq3NGK4gR0Rja8zcI4Co");
    assert.match(await profile.locator(".profile-items").innerText(), /Lobster Ravioli\s+\$29\.00/);
    await profile.getByText("Lunch for two", { exact: true }).click();
    assert.match(await profile.locator("details[open]").innerText(), /\$41/);
    await p.keyboard.press("Escape");
    await p.fill("input", "");
    await p.click("[data-action=filters]");
    await p.selectOption("dialog [data-key=city]", "Oakville");
    await p.click("[data-action=done]");
    assert.doesNotMatch(await p.innerText("#content"), /Hexagon/);
    await p.click("[data-action=reset]");
    await p.click("[data-action=map]");
    await p.waitForSelector(".leaflet-interactive");
    await p.click("[data-page=Rankings]");
    assert.equal(await p.locator('[data-page="Power Lists"]').count(), 0);
    await p.fill("#power-search", "omakase");
    assert.match(await p.innerText("#power-results"), /Omakase/);
    assert.equal(await p.locator(".power-card").count(), 1);
    await p.fill("#power-search", "smokehouse");
    assert.match(await p.innerText("#power-results"), /Smokehouse/);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth === innerWidth,
      ),
    );
    await p.click('[data-page="Deal Radar"]');
    assert(await p.locator(".deal-compare").isVisible());
    await p.selectOption('[data-deal-filter="budget"]', "5");
    assert.equal(await p.locator('[data-deal-filter="budget"]').inputValue(),"5");
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.click("[data-page=Upcoming]");
    await p.click('[data-page="Dish Atlas"]');
    await p.fill("#dish-query", "dosa");
    assert.match(await p.innerText("#dish-results"), /dosa/i);
    await p.fill("#dish-query", "pappardelle with wild boar");
    assert.match(await p.innerText("#dish-results"), /La Vita Port Credit/);
    await p.click("[data-page=Oracle]");
    await p.fill("#oracle-query", "Best value");
    await p.click(".oracle-submit");
    assert((await p.locator("#oracle-results .intel-row").count()) > 0);
    await p.click("[data-page=Signals]");
    await p.click("[data-page=Market]");
    assert.deepEqual(errors, []);
    // An optional ratings failure must not blank the directory.
    await p.route("**/ratings.json", route=>route.abort());
    await p.goto(process.env.APP_URL || "http://localhost:5173");
    await p.waitForSelector(".intel-kpis");
    assert.match(await p.innerText("#edition-warning"), /ratings/);
    await p.click("[data-page=Discover]");
    await p.waitForSelector("article");
    assert(await p.locator("#edition-warning").isVisible());
    await p.close();
    console.log("Passed", width);
  }
} finally {
  await b.close();
}
