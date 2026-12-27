// Checks for the English summary page (en.html) and the content it shares with
// the Turkish home page.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const baseline = JSON.parse(readFileSync(new URL("./fixtures/demo-preview.json", import.meta.url)));
const TR_PAGES = ["/", "/sss.html", "/hakkinda.html", "/sahaiq-nasil-kurdum.html", "/gizlilik.html"];
const numbers = (text) => (text.match(/\d+/g) || []).sort();

test.beforeEach(async ({ page }, info) => {
  info.errors_ = [];
  page.on("pageerror", (e) => info.errors_.push(e.message));
  page.on("console", (m) => m.type() === "error" && info.errors_.push(m.text()));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.fulfill({ status: 200, body: "" }));
});
test.afterEach(async ({}, info) => {
  expect(info.errors_, "konsol veya sayfa hatası").toEqual([]);
});

for (const width of [390, 1280]) {
  test(`en.html loads, links resolve and passes axe at ${width} px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 });
    expect((await page.goto("/en.html")).status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="stylesheet"]')).toHaveAttribute("href", "assets/site.css?v=6");
    const hrefs = await page.$$eval("a[href]", (els) => els.map((e) => e.getAttribute("href")));
    for (const href of new Set(hrefs.filter((h) => !/^(https?:|mailto:|#)/.test(h)))) {
      expect((await request.get(new URL(href, page.url()).href)).status(), href).toBe(200);
    }
    for (const hash of new Set(hrefs.filter((h) => h.startsWith("#")))) await expect(page.locator(hash), hash).toHaveCount(1);
    for (const json of await page.locator('script[type="application/ld+json"]').allTextContents()) {
      expect(() => JSON.parse(json)).not.toThrow();
      expect(json).not.toMatch(/"Organization"|"founder"|"offers"/);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content", exact: true })).toBeFocused();
  });
}

test("en.html shows the same demo output as the Turkish page", async ({ page }) => {
  await page.goto("/en.html");
  const queue = await page.$$eval("#queue li", (els) => els.map((li) => ["rk", "who", "why"].map((k) => li.querySelector("." + k).textContent)));
  expect(queue.map(([rk, who]) => [rk, who])).toEqual(baseline.queue.map((q) => [q.rk, q.who]));
  queue.forEach(([rk, , why], i) => expect(numbers(why), rk).toEqual(numbers(baseline.queue[i].why)));
});

test("status and roadmap stay in step with the Turkish page", async ({ page }) => {
  await page.goto("/en.html");
  await expect(page.locator("#status")).toContainText("no paying customers yet");
  const en = await page.locator("#status .scope > div").evaluateAll((els) => els.map((e) => e.querySelectorAll("li").length));
  await page.goto("/");
  const tr = await page.locator("#sinirlar .scope > div").evaluateAll((els) => els.map((e) => e.querySelectorAll("li").length));
  expect(en).toEqual(tr);
});

test("every Turkish page links to the English page and back", async ({ page }) => {
  for (const path of TR_PAGES) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.locator('.site-nav a[hreflang="en"]'), path).toBeVisible();
  }
  await page.locator('.site-nav a[hreflang="en"]').click();
  await expect(page).toHaveURL(/\/en\.html$/);
  await page.locator('.site-nav a[hreflang="tr"]').click();
  await expect(page).toHaveURL(/\/index\.html$/);
});
