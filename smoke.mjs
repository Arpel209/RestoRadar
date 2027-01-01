import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  for (const width of [1360, 390]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on("pageerror", (error) => errors.push(error));
    await p.goto(process.env.APP_URL || "http://localhost:5173");
    await p.waitForSelector(".intel-kpis");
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
    await p.fill("input", "");
    await p.click("[data-action=filters]");
    await p.selectOption("dialog [data-key=city]", "Oakville");
    await p.click("[data-action=done]");
    assert.match(await p.innerText("#content"), /Hexagon/);
    await p.click("[data-action=reset]");
    await p.click("[data-action=map]");
    await p.waitForSelector(".leaflet-interactive");
    await p.click("[data-page=Rankings]");
    await p.selectOption("[data-key=sort]", "Value");
    assert((await p.locator(".compact").count()) > 0);
    await p.click('[data-page="Power Lists"]');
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
    await p.click('[data-col="5"]');
    await p.click("[data-page=Upcoming]");
    await p.click('[data-page="Dish Atlas"]');
    await p.fill("#dish-query", "dosa");
    assert.match(await p.innerText("#dish-results"), /dosa/i);
    await p.click("[data-page=Oracle]");
    await p.fill("#oracle-query", "Best value");
    await p.click(".oracle-submit");
    assert((await p.locator("#oracle-results .intel-row").count()) > 0);
    await p.click("[data-page=Signals]");
    await p.click("[data-page=Market]");
    assert.deepEqual(errors, []);
    console.log("Passed", width);
  }
} finally {
  await b.close();
}
