/**
 * API publique de la page de présentation Miles Box.
 *
 * - GET/POST /api/vote    : compteurs publics et vote unique par navigateur.
 * - POST     /api/ref     : compte une visite arrivée par un lien de partage.
 * - GET      /api/contest : nombre de visites d'un code de partage.
 *
 * Toute autre route /api/* répond un 404 JSON explicite, sans version ni
 * chemin. Les données tiennent dans le store Netlify Blobs « miles-public-v2 ».
 *
 * Fiabilité des compteurs :
 * - aucun compteur agrégé à incrémenter (pas de lecture-modification-écriture
 *   concurrente) : chaque vote est un événement immuable
 *   `vote/<visiteur>/<horodatage>-<aléa>-<u|d>` et les totaux sont recalculés
 *   à partir du dernier événement de chaque visiteur. Un même visiteur ne
 *   compte donc jamais deux fois, même avec des requêtes simultanées ;
 * - chaque visite de parrainage est la clé unique `visit/<code>/<visiteur>`,
 *   comptée par listage : les doublons sont impossibles ;
 * - la limitation de débit crée une clé unique par requête puis vérifie le
 *   nombre de clés de la fenêtre et retire la sienne si le quota est dépassé.
 */
import { createHash, randomBytes } from "node:crypto";
import { getDeployStore, getStore } from "@netlify/blobs";

// Nouveau store, distinct de l'ancien « miles-public » encore utilisé par les
// déploiements de prévisualisation et l'ancienne version de production : ces
// derniers ne peuvent donc pas écrire dans les compteurs publics.
const STORE_NAME = "miles-public-v2";
const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CODE_RE = /^[A-Z2-9]{6}$/;
const EVENT_TAIL_RE = /^(\d{13,16})-([0-9a-f]{6})-([ud])$/;
const NOT_LINKED =
  "Cette copie publique n'est reliée à aucune Miles Box. Le cockpit s'ouvre sur votre box, sur le réseau local.";

const SITE_ORIGIN = "https://miles-companion.netlify.app";
const VOTE_KEY_PREFIX = "vote/";
const VISIT_KEY_PREFIX = "visit/";
const RATE_KEY_PREFIX = "rate/";

const RATE_LIMITS = {
  write: { minute: 30, hour: 300 },
  read: { minute: 120, hour: 1200 },
};
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const RATE_TAIL = "\\d{13,16}-[0-9a-f]{6}";
const RATE_MINUTE_RE = new RegExp(`^${RATE_TAIL}$`);
const RATE_HOUR_RE = new RegExp(`^\\d+\\/${RATE_TAIL}$`);

class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function store() {
  const context = process.env.CONTEXT;
  if (context === "deploy-preview" || context === "branch-deploy") {
    // Les prévisualisations sont isolées dans un store propre à leur déploiement.
    return getDeployStore({ name: STORE_NAME, consistency: "strong" });
  }
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

async function readJson(request) {
  const type = (request.headers.get("content-type") || "").toLowerCase();
  if (!type.includes("application/json")) {
    throw new HttpError(415, "Le corps de la requête doit être en JSON.");
  }
  const text = await request.text();
  if (text.length > 4096) {
    throw new HttpError(413, "Requête trop volumineuse.");
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Requête JSON invalide.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpError(400, "Requête JSON invalide.");
  }
  return data;
}

function validVisitor(value) {
  if (typeof value !== "string" || !VISITOR_RE.test(value)) {
    throw new HttpError(400, "Identifiant de visiteur invalide.");
  }
  return value;
}

function validCode(value) {
  if (typeof value !== "string" || !CODE_RE.test(value)) {
    throw new HttpError(400, "Code de partage invalide.");
  }
  return value;
}

/* ---------- origine et limitation de débit ---------- */

function isLocalDev() {
  const context = process.env.CONTEXT;
  return !context || context === "dev";
}

function allowedOrigins() {
  const origins = new Set([SITE_ORIGIN]);
  for (const value of [process.env.URL, process.env.DEPLOY_PRIME_URL]) {
    if (!value) continue;
    try {
      origins.add(new URL(value).origin);
    } catch {
      /* variable ignorée */
    }
  }
  return origins;
}

function requestOrigin(request) {
  const origin = request.headers.get("origin");
  if (origin) {
    if (origin === "null") return null;
    try {
      return new URL(origin).origin;
    } catch {
      return null;
    }
  }
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

function assertSameSite(request) {
  const origin = requestOrigin(request);
  if (!origin) throw new HttpError(403, "Origine non autorisée.");
  if (allowedOrigins().has(origin)) return;
  if (isLocalDev()) {
    try {
      const parsed = new URL(origin);
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return;
    } catch {
      /* refusé */
    }
  }
  throw new HttpError(403, "Origine non autorisée.");
}

function clientIp(request, context) {
  if (context && typeof context.ip === "string" && context.ip.trim()) {
    return context.ip.trim();
  }
  const header = request.headers.get("x-nf-client-connection-ip");
  if (header) return header.split(",")[0].trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

function hashIp(ip) {
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

async function countMatching(blobs, prefix, pattern) {
  let count = 0;
  for await (const page of blobs.list({ prefix, paginate: true })) {
    for (const blob of page.blobs || []) {
      if (pattern.test(blob.key.slice(prefix.length))) count += 1;
    }
  }
  return count;
}

/**
 * Limitation de débit sans compteur atomique : chaque requête dépose sa propre
 * clé dans la fenêtre (minute et heure), compte les clés présentes, puis
 * retire sa clé si le quota est dépassé. Les requêtes concurrentes ne peuvent
 * donc pas laisser plus de clés que la limite dans une fenêtre.
 */
async function consumeRateLimit(blobs, scope, ip, limits) {
  const now = Date.now();
  const hourBucket = Math.floor(now / HOUR_MS);
  const minuteBucket = Math.floor(now / MINUTE_MS);
  const base = `${RATE_KEY_PREFIX}${scope}/${hashIp(ip)}/${hourBucket}`;
  const minutePrefix = `${base}/${minuteBucket}/`;
  const key = `${minutePrefix}${String(now).padStart(13, "0")}-${randomBytes(3).toString("hex")}`;

  await blobs.set(key, "1");

  const minuteCount = await countMatching(blobs, minutePrefix, RATE_MINUTE_RE);
  if (minuteCount > limits.minute) {
    await blobs.delete(key).catch(() => {});
    const retryAfter = Math.max(1, Math.ceil(((minuteBucket + 1) * MINUTE_MS - now) / 1000));
    throw new HttpError(429, "Trop de requêtes. Réessayez dans quelques secondes.", {
      "retry-after": String(retryAfter),
    });
  }

  const hourCount = await countMatching(blobs, `${base}/`, RATE_HOUR_RE);
  if (hourCount > limits.hour) {
    await blobs.delete(key).catch(() => {});
    const retryAfter = Math.max(1, Math.ceil(((hourBucket + 1) * HOUR_MS - now) / 1000));
    throw new HttpError(429, "Trop de requêtes. Réessayez plus tard.", {
      "retry-after": String(retryAfter),
    });
  }
}

/* ---------- votes ---------- */

function voteEventKey(visitor, choice) {
  const stamp = String(Date.now()).padStart(13, "0");
  const rand = randomBytes(3).toString("hex");
  return `${VOTE_KEY_PREFIX}${visitor}/${stamp}-${rand}-${choice === "up" ? "u" : "d"}`;
}

function parseVoteEvent(key) {
  if (!key.startsWith(VOTE_KEY_PREFIX)) return null;
  const parts = key.slice(VOTE_KEY_PREFIX.length).split("/");
  if (parts.length !== 2) return null;
  const [visitor, tail] = parts;
  if (!VISITOR_RE.test(visitor)) return null;
  const match = EVENT_TAIL_RE.exec(tail);
  if (!match) return null;
  return { visitor, stamp: Number(match[1]), key, choice: match[3] === "u" ? "up" : "down" };
}

/**
 * Recalcule les totaux à partir du dernier événement de chaque visiteur.
 * Aucune écriture partagée : deux votes simultanés de deux visiteurs créent
 * deux clés distinctes, tous deux comptés.
 */
async function computeVotes(blobs, visitor) {
  const latest = new Map();
  for await (const page of blobs.list({ prefix: VOTE_KEY_PREFIX, paginate: true })) {
    for (const blob of page.blobs || []) {
      const event = parseVoteEvent(blob.key);
      if (!event) continue;
      const current = latest.get(event.visitor);
      if (
        !current ||
        event.stamp > current.stamp ||
        (event.stamp === current.stamp && event.key > current.key)
      ) {
        latest.set(event.visitor, event);
      }
    }
  }

  let up = 0;
  let down = 0;
  let myVote = null;
  for (const [key, event] of latest) {
    if (event.choice === "up") up += 1;
    else down += 1;
    if (key === visitor) myVote = event.choice;
  }
  return { up, down, myVote };
}

/** Retire les anciens événements d'un visiteur : le plus récent est conservé. */
async function pruneVoteEvents(blobs, visitor) {
  const prefix = `${VOTE_KEY_PREFIX}${visitor}/`;
  const events = [];
  for await (const page of blobs.list({ prefix, paginate: true })) {
    for (const blob of page.blobs || []) {
      const event = parseVoteEvent(blob.key);
      if (event) events.push(event);
    }
  }
  if (events.length <= 1) return;
  events.sort((a, b) => b.stamp - a.stamp || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  for (const event of events.slice(1)) {
    await blobs.delete(event.key).catch(() => {});
  }
}

async function handleVoteGet(url, request, context) {
  const blobs = store();
  await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
  const raw = url.searchParams.get("visitor");
  const visitor = raw ? validVisitor(raw) : "";
  return json(await computeVotes(blobs, visitor));
}

async function handleVotePost(request, context) {
  assertSameSite(request);
  const blobs = store();
  await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
  const body = await readJson(request);
  const visitor = validVisitor(body.visitor);
  const choice = body.vote;
  if (choice !== "up" && choice !== "down") {
    throw new HttpError(400, "Vote invalide.");
  }

  const key = voteEventKey(visitor, choice);
  await blobs.set(key, "1");
  await pruneVoteEvents(blobs, visitor).catch(() => {});
  return json(await computeVotes(blobs, visitor));
}

/* ---------- parrainage ---------- */

function countVisits(blobs, code) {
  return countMatching(blobs, `${VISIT_KEY_PREFIX}${code}/`, VISITOR_RE);
}

async function handleReferral(request, context) {
  assertSameSite(request);
  const blobs = store();
  await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
  const body = await readJson(request);
  const code = validCode(body.code);
  const visitor = validVisitor(body.visitor);

  await blobs.set(`${VISIT_KEY_PREFIX}${code}/${visitor}`, "1");
  const visits = await countVisits(blobs, code);
  return json({ ok: true, visits });
}

async function handleContest(url, request, context) {
  const blobs = store();
  await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
  const code = validCode(url.searchParams.get("code") || "");
  const visits = await countVisits(blobs, code);
  return json({ visits });
}

export default async function handler(request, context) {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method.toUpperCase();

    if (path === "/api/vote") {
      if (method === "GET") return await handleVoteGet(url, request, context);
      if (method === "POST") return await handleVotePost(request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
    }

    if (path === "/api/ref") {
      if (method === "POST") return await handleReferral(request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    if (path === "/api/contest") {
      if (method === "GET") return await handleContest(url, request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
    }

    return json({ error: NOT_LINKED }, 404);
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.message }, error.status, error.headers);
    }
    console.error("[api] erreur inattendue", error);
    return json(
      { error: "Service momentanément indisponible. Réessayez dans un instant." },
      503,
    );
  }
}

export const config = { path: "/api/*" };
