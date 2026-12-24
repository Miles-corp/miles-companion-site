/**
 * QA des aperçus détachés v3.1 (/apercu) : rideau MILES, légendes du boîtier,
 * cartes créateurs et bande-son. Vérifie l'absence de LANCER, les ancrages et
 * légendes des 3 étapes, la lecture audio après geste et le changement de
 * repère, l'absence de débordement horizontal et 0 erreur console.
 *
 * Usage : VITE_PUBLIC_COPY=1 npm run build && node scripts/qa-apercus.mjs
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.QA_PORT || 4181);
const BASE = process.env.QA_BASE || `http://127.0.0.1:${PORT}`;
const OUT =
  process.env.QA_OUT ||
  "docs/MILES-WEBSITE-DESIGN/IMPLEMENTATION/APERCUS-2026-12-21";
fs.mkdirSync(OUT, { recursive: true });

let server = null;
if (!process.env.QA_BASE) {
  server = spawn(process.execPath, ["e2e/static-server.mjs", "dist", String(PORT)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 1800);
    server.stdout.on("data", (chunk) => {
      if (String(chunk).includes("http")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

const errors = [];
const results = {};
const browser = await chromium.launch({ headless: true });

async function newPage(viewport, options = {}) {
  const context = await browser.newContext({
    viewport,
    locale: "fr-FR",
    deviceScaleFactor: 1,
    ...options,
  });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push("console: " + msg.text());
  });
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  await page.addInitScript(() => {
    const Original = window.Audio;
    window.__audios = [];
    function TrackedAudio(src) {
      const audio = new Original(src);
      window.__audios.push(audio);
      return audio;
    }
    TrackedAudio.prototype = Original.prototype;
    window.Audio = TrackedAudio;
  });
  return { context, page };
}

async function boxInfo(page) {
  return page.evaluate(() => {
    const box = document.querySelector(".mp-apercu-boxstage .mp-box");
    const frame = document.querySelector(".mp-apercu-boxframe")?.getBoundingClientRect();
    const stage = document.querySelector(".mp-apercu-boxstage")?.getBoundingClientRect();
    const items = Array.from(document.querySelectorAll(".mp-callout")).map((el) => {
      const label = el.querySelector(".mp-callout-label");
      const r = label?.getBoundingClientRect();
      return {
        id: el.dataset.callout,
        opacity: Number(getComputedStyle(el).opacity),
        transform: el.style.transform,
        len: el.style.getPropertyValue("--len"),
        label: el.querySelector("strong")?.textContent,
        rect: r
          ? {
              left: Math.round(r.left - (frame?.left ?? 0)),
              right: Math.round(r.right - (frame?.left ?? 0)),
              top: Math.round(r.top - (frame?.top ?? 0)),
              bottom: Math.round(r.bottom - (frame?.top ?? 0)),
            }
          : null,
      };
    });
    const frameW = Math.round(frame?.width ?? 0);
    const frameH = Math.round(frame?.height ?? 0);
    const visible = items.filter((i) => i.opacity > 0.5);
    return {
      ready: box?.getAttribute("data-ready"),
      quality: box?.getAttribute("data-quality"),
      step: document.querySelector(".mp-callout-layer")?.getAttribute("data-step"),
      frame: { width: frameW, height: frameH },
      stage: stage
        ? {
            width: Math.round(stage.width),
            height: Math.round(stage.height),
            left: Math.round(stage.left - (frame?.left ?? 0)),
            top: Math.round(stage.top - (frame?.top ?? 0)),
          }
        : null,
      visible,
      clipped: visible.filter(
        (i) =>
          i.rect &&
          (i.rect.left < -4 ||
            i.rect.right > frameW + 4 ||
            i.rect.top < -4 ||
            i.rect.bottom > frameH + 4),
      ),
      overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
    };
  });
}

// ============================ Desktop ============================
{
  const { context, page } = await newPage({ width: 1440, height: 900 });

  // ---------- A · Rideau ----------
  await page.goto(BASE + "/apercu?vue=rideau", { waitUntil: "domcontentloaded" });
  await page.locator(".mp-apercu-frame").scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  const frame = page.locator(".mp-apercu-frame");
  await frame.screenshot({ path: path.join(OUT, "01-rideau-mot-1440.png") });
  await page.waitForTimeout(1700);
  await frame.screenshot({ path: path.join(OUT, "02-rideau-separation-1440.png") });
  await page.waitForTimeout(650);
  await frame.screenshot({ path: path.join(OUT, "03-rideau-panneaux-1440.png") });
  await page.waitForSelector(".mp-apercu-replay", { timeout: 16000 });
  await page.waitForTimeout(300);
  await frame.screenshot({ path: path.join(OUT, "04-rideau-revele-1440.png") });
  results.rideau = await page.evaluate(() => ({
    gate: Boolean(document.querySelector(".mv-gate")),
    lancer: Boolean(document.querySelector(".mv-lancer")),
    replay: Boolean(document.querySelector(".mp-apercu-replay")),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
  }));
  // L'aperçu rejoue automatiquement toutes les 1,8 s : clic DOM direct pour
  // éviter que le bouton soit détaché pendant l'attente d'action Playwright.
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll(".mp-apercu-replay"));
    const target = buttons.find((node) => /Rejouer/i.test(node.textContent || ""));
    if (target) target.click();
  });
  await page.waitForTimeout(500);
  results.rideauReplay = await page.evaluate(() => ({
    gate: Boolean(document.querySelector(".mc-gate")),
    word: Boolean(document.querySelector(".mc-word")),
  }));

  // ---------- B · Box + légendes ----------
  await page.goto(BASE + "/apercu?vue=box", { waitUntil: "domcontentloaded" });
  await page.locator(".mp-apercu-boxframe").scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  const boxReady = await page
    .waitForFunction(
      () =>
        document.querySelector(".mp-apercu-boxstage .mp-box")?.getAttribute("data-ready") ===
        "true",
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(700);
  const boxFrame = page.locator(".mp-apercu-boxframe");
  await boxFrame.screenshot({ path: path.join(OUT, "05-box-etape-1-1440.png") });
  results.boxStep1 = await boxInfo(page);

  await page.getByRole("button", { name: /Couvercle/i }).click();
  await page.waitForTimeout(1700);
  await boxFrame.screenshot({ path: path.join(OUT, "06-box-etape-2-1440.png") });
  results.boxStep2 = await boxInfo(page);

  await page.getByRole("button", { name: /Coque ouverte/i }).click();
  await page.waitForTimeout(1700);
  await boxFrame.screenshot({ path: path.join(OUT, "07-box-etape-3-1440.png") });
  results.boxStep3 = await boxInfo(page);
  results.boxReady = boxReady;
  const transformA = await page.evaluate(
    () => document.querySelector('[data-callout="lid"]')?.style.transform || "",
  );
  await page.waitForTimeout(900);
  const transformB = await page.evaluate(
    () => document.querySelector('[data-callout="lid"]')?.style.transform || "",
  );
  results.boxRotation = { transformA, transformB, moves: transformA !== transformB };
  await page.locator(".mp-apercu-panel").screenshot({
    path: path.join(OUT, "07b-box-section-1440.png"),
  });

  // ---------- C · Cartes créateurs ----------
  await page.goto(BASE + "/apercu?vue=createurs", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  await page.locator(".mp-apercu-founders").screenshot({
    path: path.join(OUT, "08-createurs-1440.png"),
  });
  await page.locator(".mp-apercu-panel").screenshot({
    path: path.join(OUT, "09-createurs-complet-1440.png"),
  });
  const firstCard = page.locator(".mp-founder").first();
  await firstCard.scrollIntoViewIfNeeded();
  const cardBox = await firstCard.boundingBox();
  if (cardBox) {
    await page.mouse.move(cardBox.x + cardBox.width * 0.72, cardBox.y + cardBox.height * 0.34);
    await page.waitForTimeout(450);
  }
  await page.locator(".mp-apercu-founders").screenshot({
    path: path.join(OUT, "08b-createurs-spotlight-1440.png"),
  });
  const cardHover = await page.evaluate(() => {
    const el = document.querySelector(".mp-founder");
    if (!el) return null;
    const style = getComputedStyle(el);
    return {
      spotOpacity: el.style.getPropertyValue("--spot-opacity"),
      mx: el.style.getPropertyValue("--mx"),
      my: el.style.getPropertyValue("--my"),
      rx: el.style.getPropertyValue("--rx"),
      ry: el.style.getPropertyValue("--ry"),
      transform: style.transform,
    };
  });
  await page.mouse.move(5, 5);
  await page.waitForTimeout(350);
  const cardLeave = await page.evaluate(() => {
    const el = document.querySelector(".mp-founder");
    return el ? { spotOpacity: el.style.getPropertyValue("--spot-opacity"), rx: el.style.getPropertyValue("--rx") } : null;
  });
  results.createurs = await page.evaluate(() => ({
    cards: document.querySelectorAll(".mp-founder").length,
    legends: document.querySelectorAll(".mp-founder-legend").length,
    refs: document.querySelectorAll(".mp-founder-ref").length,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
  }));
  results.createursHover = { cardHover, cardLeave };

  // ---------- D · Bande-son ----------
  await page.goto(BASE + "/apercu?vue=musique", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  await page.locator(".mp-apercu-music").screenshot({
    path: path.join(OUT, "10-musique-1440.png"),
  });
  const soundBefore = await page.evaluate(() => {
    const button = document.querySelector(".mp-apercu-sound-demo .mp-sound-toggle");
    return {
      pressed: button?.getAttribute("aria-pressed"),
      playing: button?.getAttribute("data-playing"),
      blocked: button?.getAttribute("data-blocked"),
      audios: (window.__audios || []).map((a) => ({
        src: a.src,
        paused: a.paused,
        muted: a.muted,
        currentTime: Number(a.currentTime.toFixed(2)),
        readyState: a.readyState,
      })),
    };
  });
  await page.getByRole("button", { name: /La Miles Box .* film/i }).click();
  await page.waitForTimeout(2200);
  await page.locator(".mp-apercu-music").screenshot({
    path: path.join(OUT, "11-musique-section-box-1440.png"),
  });
  const soundAfter = await page.evaluate(() => {
    const button = document.querySelector(".mp-apercu-sound-demo .mp-sound-toggle");
    return {
      pressed: button?.getAttribute("aria-pressed"),
      playing: button?.getAttribute("data-playing"),
      blocked: button?.getAttribute("data-blocked"),
      active: (window.__audios || [])
        .map((a, index) => ({
          index,
          paused: a.paused,
          muted: a.muted,
          volume: Number(a.volume.toFixed(2)),
          currentTime: Number(a.currentTime.toFixed(2)),
          readyState: a.readyState,
        }))
        .filter((a) => !a.paused),
    };
  });
  await page.locator(".mp-apercu-sound-demo .mp-sound-toggle").click();
  await page.waitForTimeout(650);
  const soundOff = await page.evaluate(() => ({
    pressed: document
      .querySelector(".mp-apercu-sound-demo .mp-sound-toggle")
      ?.getAttribute("aria-pressed"),
    active: (window.__audios || []).filter((a) => !a.paused).length,
  }));
  await page.locator(".mp-apercu-sound-demo .mp-sound-toggle").click();
  await page.waitForTimeout(900);
  const soundOnAgain = await page.evaluate(() => ({
    pressed: document
      .querySelector(".mp-apercu-sound-demo .mp-sound-toggle")
      ?.getAttribute("aria-pressed"),
    playing: document
      .querySelector(".mp-apercu-sound-demo .mp-sound-toggle")
      ?.getAttribute("data-playing"),
    active: (window.__audios || []).filter((a) => !a.paused && !a.muted).length,
  }));
  results.musique = { soundBefore, soundAfter, soundOff, soundOnAgain };
  await context.close();
}

// ============================ Mobile ============================
{
  const { context, page } = await newPage({ width: 390, height: 844 });

  await page.goto(BASE + "/apercu?vue=box", { waitUntil: "domcontentloaded" });
  await page.locator(".mp-apercu-boxframe").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1100);
  await page
    .waitForFunction(
      () =>
        document.querySelector(".mp-apercu-boxstage .mp-box")?.getAttribute("data-ready") ===
        "true",
      { timeout: 20000 },
    )
    .catch(() => undefined);
  await page.getByRole("button", { name: /Coque ouverte/i }).click();
  await page.waitForTimeout(1700);
  await page.locator(".mp-apercu-boxframe").screenshot({
    path: path.join(OUT, "12-box-mobile-390.png"),
  });
  const mobileBox = await boxInfo(page);

  await page.goto(BASE + "/apercu?vue=createurs", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  await page.locator(".mp-apercu-panel").screenshot({
    path: path.join(OUT, "13-createurs-mobile-390.png"),
  });
  const mobileCreateurs = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
    cards: document.querySelectorAll(".mp-founder").length,
  }));

  await page.goto(BASE + "/apercu?vue=rideau", { waitUntil: "domcontentloaded" });
  await page.locator(".mp-apercu-frame").scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.locator(".mp-apercu-frame").screenshot({
    path: path.join(OUT, "14-rideau-mobile-390.png"),
  });
  const mobileRideau = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
  }));

  await page.goto(BASE + "/apercu?vue=musique", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  await page.locator(".mp-apercu-music").screenshot({
    path: path.join(OUT, "15-musique-mobile-390.png"),
  });
  const mobileMusique = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
  }));

  results.mobile = { mobileBox, mobileCreateurs, mobileRideau, mobileMusique };
  await context.close();
}

await browser.close();
if (server) server.kill();

fs.writeFileSync(path.join(OUT, "resultats.json"), JSON.stringify(results, null, 2) + "\n", "utf8");
console.log(JSON.stringify(results, null, 2));
console.log("errors:", errors.length ? errors : "none");
if (errors.length) process.exitCode = 1;
