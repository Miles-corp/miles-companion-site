/**
 * QA navigateur de l'ouverture hybride MILES (film pré-rendu + repli WebGL).
 *
 * Prérequis : build public servi par `node e2e/static-server.mjs dist 4181`
 * (ou variable BASE_URL), et les fichiers vidéo finaux présents dans dist/.
 *
 * Usage : node tools/intro-film/qa-site.mjs
 * Sortie : tools/intro-film/build/site-qa/report.json + captures PNG.
 */
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "build", "site-qa");
const BASE = process.env.BASE_URL || "http://127.0.0.1:4181";

const report = { base: BASE, checks: {}, errors: [] };
const fail = (msg) => {
  report.errors.push(msg);
  console.error("FAIL:", msg);
};
const ok = (name, pass, detail) => {
  report.checks[name] = { pass: !!pass, detail };
  console.log(`${pass ? "OK  " : "FAIL"} ${name} ${detail ? JSON.stringify(detail) : ""}`);
  if (!pass) fail(name);
};

async function waitTimeline(page, timeout = 12000) {
  await page.waitForFunction(() => Boolean(window.__mcCurtainTl), null, { timeout });
}

async function videoInfo(page) {
  return page.evaluate(() => {
    const v = document.querySelector("video.mc-word-video");
    if (!v) return { present: false, film: document.querySelector(".mc-gate--film") !== null };
    const cs = getComputedStyle(v);
    return {
      present: true,
      film: document.querySelector(".mc-gate--film") !== null,
      readyState: v.readyState,
      duration: Number.isFinite(v.duration) ? v.duration : null,
      currentTime: Number(v.currentTime.toFixed(3)),
      currentSrc: v.currentSrc,
      paused: v.paused,
      width: v.videoWidth,
      height: v.videoHeight,
      objectFit: cs.objectFit,
    };
  });
}

async function seekAndShot(page, t, file) {
  const result = await page.evaluate(async (time) => {
    const tl = window.__mcCurtainTl;
    tl.seek(time, false);
    const v = document.querySelector("video.mc-word-video");
    if (v && v.readyState >= 2) {
      try {
        v.currentTime = Math.min(time, Math.max(0, (v.duration || 6.2) - 0.02));
        await new Promise((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              resolve();
            }
          };
          v.addEventListener("seeked", finish, { once: true });
          setTimeout(finish, 500);
        });
      } catch {
        /* ignore */
      }
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return {
      t: tl.time(),
      videoTime: v ? Number(v.currentTime.toFixed(3)) : null,
      gateVisible: Boolean(document.querySelector(".mc-gate")),
    };
  }, t);
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT, file) });
  return result;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();

  // ---------------- 1) Desktop 1440x900 : images clés via debugOpening ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
    const page = await ctx.newPage();
    const consoleErrors = [];
    page.on("pageerror", (e) => consoleErrors.push(String(e)));
    await page.goto(`${BASE}/?debugOpening`, { waitUntil: "domcontentloaded" });
    await waitTimeline(page);
    await page.waitForTimeout(400);
    const info = await videoInfo(page);
    ok("desktop.video.present", info.present, info);
    ok(
      "desktop.video.hd",
      info.present && info.width === 2560 && info.height === 1440 && /miles-intro-v2-1440p/.test(info.currentSrc),
      { width: info.width, height: info.height, src: info.currentSrc },
    );
    report.desktopSeek = {};
    for (const [t, label] of [
      [0.5, "desktop_t0.5.png"],
      [2.5, "desktop_t2.5_pose.png"],
      [3.7, "desktop_t3.7_spin.png"],
      [4.95, "desktop_t4.95_bascule.png"],
      [5.35, "desktop_t5.35_barre.png"],
      [6.05, "desktop_t6.05_blanc.png"],
    ]) {
      report.desktopSeek[t] = await seekAndShot(page, t, label);
    }
    // à 6.5 s la miniature/le site a remplacé l'ouverture
    const after = await page.evaluate(async () => {
      window.__mcCurtainTl.seek(10.2, false);
      await new Promise((r) => setTimeout(r, 900));
      return {
        gate: Boolean(document.querySelector(".mc-gate")),
        worldMiniature: document.querySelector(".mp-world")?.className || null,
      };
    });
    await page.screenshot({ path: path.join(OUT, "desktop_t9.6_site.png") });
    report.desktopAfter = after;
    ok("desktop.debug.consoleErrors", consoleErrors.length === 0, consoleErrors.slice(0, 3));
    await ctx.close();
  }

  // ---------------- 2) Desktop : lecture réelle sans debugOpening ---------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
    const page = await ctx.newPage();
    const consoleErrors = [];
    page.on("pageerror", (e) => consoleErrors.push(String(e)));
    const t0 = Date.now();
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".mc-gate", { timeout: 8000 });
    await page.waitForSelector("video.mc-word-video", { timeout: 8000 });
    await page.waitForTimeout(3600);
    const mid = await videoInfo(page);
    ok("desktop.play.videoPlays", mid.present && !mid.paused && mid.currentTime > 0.8, mid);
    await page.screenshot({ path: path.join(OUT, "desktop_play_2.6s.png") });
    await page.waitForFunction(() => !document.querySelector(".mc-gate"), null, { timeout: 18000 });
    const elapsed = (Date.now() - t0) / 1000;
    await page.waitForTimeout(500);
    const landed = await page.evaluate(() => ({
      gate: Boolean(document.querySelector(".mc-gate")),
      hero: Boolean(document.querySelector("#mp-hero-title")),
      worldStyle: document.querySelector(".mp-world")?.getAttribute("style") || "",
      backdropStyle: document.querySelector(".mp-opening-backdrop")?.getAttribute("style") || "",
    }));
    report.play = { elapsed, mid, landed };
    ok("desktop.play.finished", elapsed > 7 && elapsed < 16 && !landed.gate, { elapsed, landed });
    await page.screenshot({ path: path.join(OUT, "desktop_after_opening.png") });
    ok("desktop.play.consoleErrors", consoleErrors.length === 0, consoleErrors.slice(0, 3));

    // Passer l'ouverture
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".mc-skip", { timeout: 8000 });
    await page.waitForTimeout(400);
    await page.click(".mc-skip");
    await page.waitForFunction(() => !document.querySelector(".mc-gate"), null, { timeout: 5000 });
    ok("desktop.skip", true, {});
    await ctx.close();
  }

  // ---------------- 3) Mobile portrait 390x844 : 720p contenu --------------
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: "fr-FR",
    });
    const page = await ctx.newPage();
    const consoleErrors = [];
    page.on("pageerror", (e) => consoleErrors.push(String(e)));
    await page.goto(`${BASE}/?debugOpening`, { waitUntil: "domcontentloaded" });
    await waitTimeline(page);
    await page.waitForTimeout(400);
    const info = await videoInfo(page);
    ok("mobile.video.720p", info.present && /miles-intro-v2-720p\.mp4/.test(info.currentSrc), info);
    ok("mobile.video.contain", info.present && info.objectFit === "contain", { objectFit: info.objectFit });
    for (const [t, label] of [
      [2.5, "mobile_t2.5_pose.png"],
      [4.95, "mobile_t4.95_bascule.png"],
      [5.5, "mobile_t5.5_barre.png"],
    ]) {
      await seekAndShot(page, t, label);
    }
    ok("mobile.consoleErrors", consoleErrors.length === 0, consoleErrors.slice(0, 3));
    await ctx.close();
  }

  // ---------------- 4) Repli WebGL si la vidéo échoue ---------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: "fr-FR" });
    const page = await ctx.newPage();
    await page.route("**/assets/video/miles-intro-*", (route) => route.abort());
    await page.goto(`${BASE}/?debugOpening`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => !document.querySelector(".mc-gate--film") && Boolean(document.querySelector(".mc-word-canvas")),
      null,
      { timeout: 15000 },
    );
    await page.waitForTimeout(700);
    const fb = await page.evaluate(() => ({
      film: Boolean(document.querySelector(".mc-gate--film")),
      canvas: Boolean(document.querySelector(".mc-word-canvas")),
      video: Boolean(document.querySelector("video.mc-word-video")),
      timeline: Boolean(window.__mcCurtainTl),
    }));
    report.fallback = fb;
    ok("fallback.webgl", !fb.film && fb.canvas && !fb.video, fb);
    await page.screenshot({ path: path.join(OUT, "fallback_webgl.png"), timeout: 15000 });
    await ctx.close();
  }

  await browser.close();
  report.ok = report.errors.length === 0;
  await writeFile(path.join(OUT, "report.json"), JSON.stringify(report, null, 2), "utf-8");
  console.log(report.ok ? "\nQA SITE OK" : `\nQA SITE FAIL (${report.errors.length})`);
  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
