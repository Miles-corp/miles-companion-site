import { createServer } from "node:http";
import { readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";

const root = process.argv[2] || "dist-cors";
const port = Number(process.argv[3] || 5174);
const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".webm": "video/webm",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
};

/* -------------------------------------------------------------------------- */
/* API de vote locale (même contrat que netlify/functions/api.mjs)            */
/* Permet au système de like de fonctionner en aperçu local sans Netlify.     */
/* -------------------------------------------------------------------------- */

const VOTER_COOKIE = "miles_local_voter";
const VOTER_MAX_AGE = 31_536_000;
const VOTE_STORE = join(tmpdir(), "miles-local-votes.json");

function json(response, body, status = 200, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(payload),
    ...extraHeaders,
  });
  response.end(payload);
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

async function readVoteStore() {
  try {
    const raw = await readFile(VOTE_STORE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveVoteStore(store) {
  try {
    await writeFile(VOTE_STORE, JSON.stringify(store), "utf8");
  } catch {
    /* stockage local indisponible : les votes restent en mémoire de requête */
  }
}

function computeVotes(store, visitor) {
  let up = 0;
  let down = 0;
  let myVote = null;
  let myStamp = null;
  let firstVoteAt = null;
  let lastVoteAt = null;
  const events = [];
  for (const [id, entry] of Object.entries(store)) {
    if (!entry || (entry.choice !== "up" && entry.choice !== "down")) continue;
    const stamp = Number(entry.stamp) || 0;
    if (entry.choice === "up") up += 1;
    else down += 1;
    if (firstVoteAt === null || stamp < firstVoteAt) firstVoteAt = stamp;
    if (lastVoteAt === null || stamp > lastVoteAt) lastVoteAt = stamp;
    if (id === visitor) {
      myVote = entry.choice;
      myStamp = stamp;
    }
    events.push({ choice: entry.choice, stamp });
  }
  events.sort((a, b) => b.stamp - a.stamp);
  return {
    up,
    down,
    total: up + down,
    myVote,
    myStamp,
    firstVoteAt,
    lastVoteAt,
    recent: events.slice(0, 4),
  };
}

async function readJsonBody(request) {
  const type = String(request.headers["content-type"] || "").toLowerCase();
  if (!type.includes("application/json")) return null;
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 4096) return null;
  }
  try {
    return JSON.parse(text || "{}");
  } catch {
    return null;
  }
}

async function handleVote(request, response) {
  const method = String(request.method || "GET").toUpperCase();
  const cookies = parseCookies(request.headers.cookie || "");
  let visitor = /^[0-9a-f]{32}$/.test(cookies[VOTER_COOKIE] || "") ? cookies[VOTER_COOKIE] : "";
  const headers = {};
  if (!visitor) {
    visitor = randomBytes(16).toString("hex");
    headers["Set-Cookie"] =
      `${VOTER_COOKIE}=${visitor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${VOTER_MAX_AGE}`;
  }
  const store = await readVoteStore();
  if (method === "GET") {
    json(response, computeVotes(store, visitor), 200, headers);
    return;
  }
  if (method === "POST") {
    if (!cookies[VOTER_COOKIE]) {
      json(response, { error: "Votre session de vote a expiré. Rechargez la page pour voter." }, 401);
      return;
    }
    const body = await readJsonBody(request);
    if (!body) {
      json(response, { error: "Le corps de la requête doit être en JSON." }, 415);
      return;
    }
    const choice = body.vote;
    if (choice !== "up" && choice !== "down" && choice !== "none") {
      json(response, { error: "Vote invalide." }, 400);
      return;
    }
    if (choice === "none") delete store[visitor];
    else store[visitor] = { choice, stamp: Date.now() };
    await saveVoteStore(store);
    json(response, computeVotes(store, visitor));
    return;
  }
  json(response, { error: "Méthode non autorisée." }, 405, { Allow: "GET, POST" });
}

createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
  if (pathname === "/api/vote") {
    await handleVote(request, response);
    return;
  }
  if (pathname.startsWith("/api/")) {
    json(response, { error: "Route API locale inconnue." }, 404);
    return;
  }
  const relative = normalize(pathname).replace(/^[/\\]+/, "").replace(/^(\.\.[/\\])+/, "");
  let file = join(root, relative || "index.html");
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = join(file, "index.html");
  } catch {
    const assetLike = /^\/(app|assets|icons)\//.test(pathname) || /\.[a-z0-9]+$/i.test(pathname);
    if (assetLike) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("introuvable");
      return;
    }
    file = join(root, "index.html");
  }
  try {
    const info = await stat(file);
    const body = await readFile(file);
    const type = MIME[extname(file)] || "application/octet-stream";
    const range = request.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
        if (Number.isFinite(start) && start <= end && start < info.size) {
          response.writeHead(206, {
            "Content-Type": type,
            "Content-Length": end - start + 1,
            "Content-Range": `bytes ${start}-${end}/${info.size}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          });
          response.end(request.method === "HEAD" ? undefined : body.subarray(start, end + 1));
          return;
        }
      }
      response.writeHead(416, { "Content-Range": `bytes */${info.size}` });
      response.end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": type,
      "Content-Length": info.size,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("introuvable");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`site cross-origin sur http://127.0.0.1:${port}/ (${root})`);
});
