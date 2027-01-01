import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PUBLIC_BASE = process.env.PUBLIC_BASE_URL || "http://127.0.0.1:4181";

test.describe("Page publique /systeme", () => {
  test("thème bleu MILES, 0 média/canvas, accessibilité et révélation", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto(`${PUBLIC_BASE}/systeme`, { waitUntil: "networkidle", timeout: 60_000 });
    await expect(page).toHaveTitle(/Le système MILES/);
    await expect(page.locator("h1")).toContainText("Sous le boîtier");

    const media = requests.filter((url) => /\.(mp3|mp4|webm|ogg|woff2?|glb)(\?|$)/i.test(url));
    const mediaExceptFonts = media.filter((url) => !/\.woff2?(\?|$)/i.test(url));
    expect(mediaExceptFonts).toEqual([]);
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator('button[aria-label^="Son"]')).toHaveCount(0);

    const accent = await page
      .locator(".mp--systeme")
      .evaluate((el) => getComputedStyle(el).getPropertyValue("--sys-mint").trim());
    expect(accent).toBe("#5aa7ff");

    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 700) {
      await page.evaluate((pos) => window.scrollTo(0, pos), y);
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(250);

    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      hidden: Array.from(document.querySelectorAll("[data-sys-reveal]")).filter(
        (el) => getComputedStyle(el).opacity === "0",
      ).length,
    }));
    expect(layout.overflow).toBe(false);
    expect(layout.hidden).toBe(0);

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
