import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4174";
const OUT = process.env.QA_OUT || "docs/MILES-WEBSITE-DESIGN/IMPLEMENTATION/CAPTURES-CINEMATIQUE-2026-12-21";
fs.mkdirSync(OUT, { recursive: true });

async function scrollThrough(page) {
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = 650;
  for (let y = 0; y < total; y += step) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(180);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
}

const errors = [];
const browser = await chromium.launch({ headless: true });

async function newPage(viewport) {
  const context = await browser.newContext({ viewport, locale: "fr-FR", deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push("console: " + msg.text());
  });
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  return { context, page };
}

// --- Desktop ---
{
  const { context, page } = await newPage({ width: 1440, height: 900 });
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "01-ouverture-miles-1440.png") });
  await page.getByRole("button", { name: /LANCER/i }).waitFor({ state: "visible", timeout: 12000 });
  await page.screenshot({ path: path.join(OUT, "02-ecran-lancer-1440.png") });
  await page.getByRole("button", { name: /LANCER/i }).click();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, "03-hero-cinematique-1440.png") });

  const h1 = await page.locator("h1").first().innerText();
  console.log("H1:", h1.replace(/\s+/g, " ").trim());

  // Scroll story
  await page.locator("#deux-idees").scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "04-recit-deux-idees-1440.png") });
  await page.locator("#miles-box").scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "05-miles-box-1440.png") });
  await page.locator("#ecosysteme").scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "06-ecosysteme-controle-1440.png") });

  // Control button modal
  await page.getByRole("button", { name: /Contrôler la box/i }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "07-modale-controle-1440.png") });
  await page.getByRole("button", { name: /Compris/i }).click();

  // Full page screenshot
  await scrollThrough(page);
  await page.screenshot({ path: path.join(OUT, "08-accueil-complet-1440.png"), fullPage: true });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  console.log("desktop overflow:", overflow);

  // Support page
  await page.goto(BASE + "/soutenir", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(900);
  await scrollThrough(page);
  await page.screenshot({ path: path.join(OUT, "09-soutenir-1440.png"), fullPage: true });
  await page.locator("#contact").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.getByLabel(/Nom ou pseudo/i).fill("Test QA");
  await page.getByLabel(/E-mail/i).fill("qa@example.test");
  await page.getByLabel(/Votre message/i).fill("Bonjour, ceci est un test de formulaire sans envoi.");
  await page.getByRole("button", { name: /Envoyer le message/i }).click();
  await page.waitForTimeout(300);
  const formStatus = await page.locator(".mp-form-status").innerText();
  console.log("form status:", formStatus);
  await page.screenshot({ path: path.join(OUT, "10-soutenir-formulaire-1440.png") });
  await context.close();
}

// --- Mobile ---
{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, "11-mobile-ouverture-390.png") });
  await page.getByRole("button", { name: /LANCER/i }).waitFor({ state: "visible", timeout: 12000 });
  await page.getByRole("button", { name: /LANCER/i }).click();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, "12-mobile-hero-390.png") });
  await page.locator("#deux-idees").scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, "13-mobile-recit-390.png") });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  console.log("mobile overflow:", overflow);
  await context.close();
}

// --- Reduced motion ---
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", locale: "fr-FR" });
  const page = await context.newPage();
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1900);
  await page.screenshot({ path: path.join(OUT, "14-reduced-motion-1440.png") });
  await context.close();
}

await browser.close();
console.log("errors:", errors.length ? errors : "none");
if (errors.length) process.exitCode = 1;
