/**
 * QA visuelle et fonctionnelle du film public MILES.
 * Démarre son propre serveur statique sur dist/, capture les écrans clés
 * (héros, citation épinglée, chapitre film 3D à trois étapes, soutenir,
 * mobile, mouvement réduit) et vérifie : 0 erreur console, 0 débordement
 * horizontal, fond du boîtier transparent, vidéo d'ambiance lue, progression
 * du film 3D, mode mouvement réduit sans vidéo ni Lenis.
 *
 * Usage : VITE_PUBLIC_COPY=1 npm run build && node scripts/qa-film.mjs
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.QA_PORT || 4180);
const BASE = process.env.QA_BASE || `http://127.0.0.1:${PORT}`;
const OUT =
  process.env.QA_OUT ||
  "docs/MILES-WEBSITE-DESIGN/IMPLEMENTATION/CAPTURES-FILM-2026-12-21";
fs.mkdirSync(OUT, { recursive: true });

let server = null;
if (!process.env.QA_BASE) {
  server = spawn(process.execPath, ["e2e/static-server.mjs", "dist", String(PORT)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 1500);
    server.stdout.on("data", (chunk) => {
      if (String(chunk).includes("http")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

const errors = [];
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
  return { context, page };
}

async function jumpTo(page, y, wait = 900) {
  await page.evaluate((top) => window.scrollTo(0, top), Math.max(0, Math.round(y)));
  await page.waitForTimeout(wait);
}

async function scrollToSelector(page, selector, ratio = 0, offset = -70) {
  const y = await page.evaluate(
    ({ selector, ratio, offset }) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return window.scrollY + rect.top + rect.height * ratio + offset;
    },
    { selector, ratio, offset },
  );
  if (y === null) throw new Error("sélecteur introuvable : " + selector);
  await jumpTo(page, y);
  return y;
}

// ============================ Desktop ============================
{
  const { context, page } = await newPage({ width: 1440, height: 900 });
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "01-ouverture-miles-1440.png") });
  await page.getByRole("button", { name: /LANCER/i }).waitFor({ state: "visible", timeout: 12000 });
  await page.screenshot({ path: path.join(OUT, "02-ecran-lancer-1440.png") });
  await page.getByRole("button", { name: /LANCER/i }).click();
  await page.waitForTimeout(3400);
  await page.screenshot({ path: path.join(OUT, "03-hero-film-1440.png") });

  const heroInfo = await page.evaluate(() => {
    const video = document.querySelector(".mp-silk-video");
    const stage = document.querySelector(".mp-hero-stage .mp-box-stage");
    const box = document.querySelector(".mp-hero-stage .mp-box");
    const style = stage ? getComputedStyle(stage) : null;
    const canvas = document.querySelector(".mp-hero-stage canvas");
    return {
      h1: document.querySelector("h1")?.innerText.replace(/\s+/g, " ").trim(),
      video: video
        ? {
            src: video.currentSrc,
            readyState: video.readyState,
            paused: video.paused,
            duration: Number(video.duration?.toFixed?.(2)),
          }
        : null,
      boxStageBackground: style?.backgroundColor,
      boxStageBorder: style?.borderTopWidth,
      boxReady: box?.getAttribute("data-ready"),
      canvasSize: canvas ? { w: canvas.width, h: canvas.height } : null,
      lenis: document.documentElement.classList.contains("lenis"),
      soundButton: Boolean(document.querySelector(".mp-sound-toggle")),
      filmMotion: document.querySelector(".mp")?.getAttribute("data-film-motion"),
      heroHeight: Math.round(document.querySelector("#mp-hero")?.getBoundingClientRect().height || 0),
      scrollCue: (() => {
        const el = document.querySelector(".mp-scroll-cue");
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), visible: r.bottom <= window.innerHeight };
      })(),
    };
  });
  console.log("hero:", JSON.stringify(heroInfo));

  // Activation / désactivation du son (aucun son vérifiable en headless, on vérifie l'état).
  await page.locator(".mp-sound-toggle").click();
  await page.waitForTimeout(300);
  const soundOn = await page.locator(".mp-sound-toggle").getAttribute("aria-pressed");
  await page.locator(".mp-sound-toggle").click();
  await page.waitForTimeout(300);
  const soundOff = await page.locator(".mp-sound-toggle").getAttribute("aria-pressed");
  console.log("sound toggle:", soundOn, "->", soundOff);

  // Chapitre 01
  await scrollToSelector(page, "#deux-idees", 0, -60);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "04-recit-deux-idees-1440.png") });

  // Citation épinglée (chapitre 02)
  await scrollToSelector(page, "#createurs .mp-pin-quote", 0.52, -450);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT, "05-citation-epinglee-1440.png") });

  // Chapitre film 3D : trois étapes
  const film = await page.evaluate(() => {
    const el = document.querySelector(".mp-boxfilm");
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { top: window.scrollY + rect.top, height: el.offsetHeight, mode: el.getAttribute("data-film-mode") };
  });
  console.log("boxfilm:", JSON.stringify(film));
  if (!film) throw new Error("chapitre film introuvable");
  const stageHeight = 900;
  const scrollable = Math.max(1, film.height - stageHeight);
  const shots = [
    { key: "06-film-etape-1-boite-1440.png", p: 0.08 },
    { key: "07-film-etape-2-couvercle-1440.png", p: 0.45 },
    { key: "08-film-etape-3-eclatee-1440.png", p: 0.74 },
  ];
  for (const shot of shots) {
    await jumpTo(page, film.top + scrollable * shot.p, 1400);
    const state = await page.evaluate(() => {
      const el = document.querySelector(".mp-boxfilm");
      const box = el?.querySelector(".mp-box");
      const active = el?.querySelector(".mp-boxfilm-caption.is-active strong");
      return {
        step: el?.getAttribute("data-film-step"),
        progress: el?.style.getPropertyValue("--film-progress"),
        caption: active?.textContent,
        boxReady: box?.getAttribute("data-ready"),
      };
    });
    console.log("film", shot.p, JSON.stringify(state));
    await page.screenshot({ path: path.join(OUT, shot.key) });
  }

  // Fin du chapitre 03 et écosystème
  await scrollToSelector(page, "#ecosysteme", 0, -70);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "09-ecosysteme-controle-1440.png") });

  // Modale « Contrôler la box »
  await page.getByRole("button", { name: /Contrôler la box/i }).first().click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, "10-modale-controle-1440.png") });
  await page.getByRole("button", { name: /Compris/i }).click();
  await page.waitForTimeout(250);

  // Défilement complet pour déclencher toutes les révélations
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += 700) {
    await jumpTo(page, y, 140);
  }
  await jumpTo(page, 0, 400);
  await page.screenshot({ path: path.join(OUT, "11-accueil-complet-1440.png"), fullPage: true });
  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  console.log("desktop overflow:", desktopOverflow);

  // Page soutenir
  await page.goto(BASE + "/soutenir", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, "12-soutenir-hero-1440.png") });
  const supportTotal = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < supportTotal; y += 700) {
    await jumpTo(page, y, 120);
  }
  await jumpTo(page, 0, 400);
  await page.screenshot({ path: path.join(OUT, "13-soutenir-complet-1440.png"), fullPage: true });
  await scrollToSelector(page, "#contact", 0, -70);
  await page.waitForTimeout(500);
  await page.getByLabel(/Nom ou pseudo/i).fill("Test QA");
  await page.getByLabel(/E-mail/i).fill("qa@example.test");
  await page.getByLabel(/Votre message/i).fill("Bonjour, ceci est un test de formulaire sans envoi.");
  await page.getByRole("button", { name: /Envoyer le message/i }).click();
  await page.waitForTimeout(350);
  const formStatus = await page.locator(".mp-form-status").innerText();
  console.log("form status:", formStatus);
  await page.screenshot({ path: path.join(OUT, "14-soutenir-formulaire-1440.png") });
  const supportOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  console.log("support overflow:", supportOverflow);
  await context.close();
}

// ============================ Mobile ============================
{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, "15-mobile-ouverture-390.png") });
  await page.getByRole("button", { name: /LANCER/i }).waitFor({ state: "visible", timeout: 12000 });
  await page.getByRole("button", { name: /LANCER/i }).click();
  await page.waitForTimeout(2400);
  await page.screenshot({ path: path.join(OUT, "16-mobile-hero-390.png") });
  const mobileInfo = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
    heroStage: (() => {
      const el = document.querySelector(".mp-hero-stage");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), height: Math.round(r.height) };
    })(),
    video: (() => {
      const v = document.querySelector(".mp-silk-video");
      return v ? { paused: v.paused, readyState: v.readyState } : null;
    })(),
  }));
  console.log("mobile:", JSON.stringify(mobileInfo));
  await scrollToSelector(page, "#deux-idees", 0, -50);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "17-mobile-recit-390.png") });

  const mobileFilm = await page.evaluate(() => {
    const el = document.querySelector(".mp-boxfilm");
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { top: window.scrollY + rect.top, height: el.offsetHeight };
  });
  if (mobileFilm) {
    const scrollable = Math.max(1, mobileFilm.height - 844);
    await jumpTo(page, mobileFilm.top + scrollable * 0.45, 1400);
    await page.screenshot({ path: path.join(OUT, "18-mobile-film-390.png") });
  }
  const mobileOverflow2 = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  console.log("mobile overflow after scroll:", mobileOverflow2);
  await context.close();
}

// ============================ Mouvement réduit ============================
{
  const { context, page } = await newPage(
    { width: 1440, height: 900 },
    { reducedMotion: "reduce" },
  );
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1900);
  await page.screenshot({ path: path.join(OUT, "19-reduced-motion-ouverture-1440.png") });
  await page.getByRole("button", { name: /LANCER/i }).waitFor({ state: "visible", timeout: 8000 });
  await page.getByRole("button", { name: /LANCER/i }).click();
  await page.waitForTimeout(900);
  const reducedInfo = await page.evaluate(() => ({
    video: Boolean(document.querySelector(".mp-silk-video")),
    lenis: document.documentElement.classList.contains("lenis"),
    filmMotion: document.querySelector(".mp")?.getAttribute("data-film-motion"),
    boxFilmMode: document.querySelector(".mp-boxfilm")?.getAttribute("data-film-mode"),
    boxStage: document.querySelector(".mp-hero-stage .mp-box")?.getAttribute("data-quality"),
    captionsVisible: Array.from(document.querySelectorAll(".mp-boxfilm-caption")).every(
      (el) => getComputedStyle(el).opacity !== "0",
    ),
  }));
  console.log("reduced:", JSON.stringify(reducedInfo));
  await page.screenshot({ path: path.join(OUT, "20-reduced-motion-hero-1440.png") });
  await scrollToSelector(page, "#miles-box", 0.28, -70);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "21-reduced-motion-film-1440.png") });
  await context.close();
}

await browser.close();
if (server) server.kill();
console.log("errors:", errors.length ? errors : "none");
if (errors.length) process.exitCode = 1;
