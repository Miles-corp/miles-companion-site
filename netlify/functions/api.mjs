/**
 * API publique du site MILES.
 *
 * Vote officiel vérifié :
 * - GET  /api/vote                  : totaux officiels + statut de l'identité vérifiée.
 * - POST /api/vote                  : vote officiel (compte connecté ou e-mail vérifié).
 * - POST /api/vote/request          : demande de confirmation par e-mail (lien à usage unique).
 * - GET  /api/vote/confirm?token=   : confirme le vote officiel depuis le bouton de l'e-mail.
 * - POST /api/account/register      : crée un compte (e-mail + mot de passe).
 * - POST /api/account/login         : ouvre une session de compte.
 * - POST /api/account/logout        : ferme la session de compte.
 * - GET  /api/account/me            : compte connecté (ou null).
 * - POST /api/ref                   : compte une visite de parrainage.
 * - GET  /api/contest?code=         : nombre de visites d'un code de partage.
 *
 * Un vote n'est compté comme officiel que si l'identité est vérifiée :
 * - par un compte du site (session signée), ou
 * - par un clic sur le bouton reçu par e-mail (jeton à usage unique, 30 min).
 * Un même e-mail (même compte ou même confirmation) ne peut voter qu'une fois ;
 * son vote reste modifiable ou retirable.
 *
 * Stockage : Netlify Blobs, store « miles-public-v2 ».
 * E-mail : API Brevo via les variables d'environnement BREVO_API_KEY,
 * BREVO_FROM_EMAIL (et en option BREVO_FROM_NAME, PUBLIC_SITE_URL).
 */
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { getDeployStore, getStore } from "@netlify/blobs";

const STORE_NAME = "miles-public-v2";
const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CODE_RE = /^[A-Z2-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_HASH_RE = /^[0-9a-f]{64}$/;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;
const PENDING_TTL_MS = 30 * 60_000;
const COOKIE_MAX_AGE = 31_536_000;
const NOT_LINKED =
  "Cette copie publique n'est reliée à aucune Miles Box. Le cockpit s'ouvre sur votre box, sur le réseau local.";

const SITE_ORIGIN = "https://miles-companion.netlify.app";
const ACCOUNT_COOKIE = "miles_account";
const VERIFIED_COOKIE = "miles_verified";
const VOTE_KEY_PREFIX = "official/";
const PENDING_KEY_PREFIX = "pending-vote/";
const ACCOUNT_KEY_PREFIX = "account/";
const VISIT_KEY_PREFIX = "visit/";
const RATE_KEY_PREFIX = "rate/";
const THROTTLE_KEY_PREFIX = "vote-throttle/";
const EMAIL_COOLDOWN_MS = 30_000;

const RATE_LIMITS = {
  write: { minute: 30, hour: 300 },
  email: { minute: 5, hour: 25 },
  read: { minute: 120, hour: 1200 },
};
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const RATE_TAIL = "\\d{13,16}-[0-9a-f]{6}";
const RATE_MINUTE_RE = new RegExp(`^${RATE_TAIL}$`);
const RATE_HOUR_RE = new RegExp(`^\\d+\\/${RATE_TAIL}$`);
const OFFICIAL_TAIL_RE = /^(\d{13,16})-([0-9a-f]{6})-([ud])$/;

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

function htmlPage(body, status = 200, extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function store() {
  const context = process.env.CONTEXT;
  if (context === "deploy-preview" || context === "branch-deploy") {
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

function normalizeEmail(value) {
  if (typeof value !== "string") throw new HttpError(400, "Adresse e-mail invalide.");
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new HttpError(400, "Adresse e-mail invalide.");
  }
  return email;
}

function emailHash(email) {
  return createHash("sha256").update(email).digest("hex");
}

function validPassword(value) {
  if (typeof value !== "string" || value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) {
    throw new HttpError(
      400,
      `Le mot de passe doit contenir entre ${PASSWORD_MIN} et ${PASSWORD_MAX} caractères.`,
    );
  }
  return value;
}

function hashPassword(password, salt) {
  return scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password, salt, expectedHex) {
  try {
    const actual = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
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

/* ---------- cookies et identité vérifiée ---------- */

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name && !(name in cookies)) cookies[name] = value;
  }
  return cookies;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Secret de signature des cookies, créé une fois dans le store. */
async function cookieSecret(blobs) {
  const existing = await blobs.get("meta/vote-secret").catch(() => null);
  if (typeof existing === "string" && existing.length >= 32) return existing;
  if (typeof process.env.VOTE_SECRET === "string" && process.env.VOTE_SECRET.trim().length >= 32) {
    return process.env.VOTE_SECRET.trim();
  }
  const created = randomBytes(32).toString("hex");
  await blobs.set("meta/vote-secret", created);
  return created;
}

function signPayload(payload, secret, scope) {
  return createHmac("sha256", secret).update(`${scope}:${payload}`).digest("hex").slice(0, 32);
}

function encodeSignedCookie(data, secret, scope) {
  const payload = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  return `${payload}.${signPayload(payload, secret, scope)}`;
}

function decodeSignedCookie(raw, secret, scope) {
  if (typeof raw !== "string") return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  if (!safeEqual(signature, signPayload(payload, secret, scope))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

function makeCookie(request, name, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

async function readAccount(blobs, hash) {
  const raw = await blobs.get(`${ACCOUNT_KEY_PREFIX}${hash}`).catch(() => null);
  if (!raw) return null;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

async function readAccountIdentity(request, blobs, secret) {
  const cookies = parseCookies(request.headers.get("cookie") || "");
  const data = decodeSignedCookie(cookies[ACCOUNT_COOKIE] || "", secret, "miles-account");
  if (!data || typeof data.e !== "string" || !EMAIL_HASH_RE.test(data.e)) return null;
  if (typeof data.x !== "number" || data.x < Date.now()) return null;
  const account = await readAccount(blobs, data.e);
  if (!account || typeof account.email !== "string") return null;
  return { emailHash: data.e, email: account.email, method: "account" };
}

async function readVerifiedIdentity(request, blobs, secret) {
  const account = await readAccountIdentity(request, blobs, secret);
  if (account) return account;
  const cookies = parseCookies(request.headers.get("cookie") || "");
  const data = decodeSignedCookie(cookies[VERIFIED_COOKIE] || "", secret, "miles-verified");
  if (!data || typeof data.e !== "string" || typeof data.m !== "string") return null;
  if (!EMAIL_HASH_RE.test(data.e) || emailHash(data.m) !== data.e) return null;
  return { emailHash: data.e, email: data.m, method: "email" };
}

/* ---------- votes officiels ---------- */

function officialEventKey(hash, choice) {
  const stamp = String(Date.now()).padStart(13, "0");
  const rand = randomBytes(3).toString("hex");
  return `${VOTE_KEY_PREFIX}${hash}/${stamp}-${rand}-${choice === "up" ? "u" : "d"}`;
}

function parseOfficialEvent(key) {
  if (!key.startsWith(VOTE_KEY_PREFIX)) return null;
  const parts = key.slice(VOTE_KEY_PREFIX.length).split("/");
  if (parts.length !== 2) return null;
  const [hash, tail] = parts;
  if (!EMAIL_HASH_RE.test(hash)) return null;
  const match = OFFICIAL_TAIL_RE.exec(tail);
  if (!match) return null;
  return {
    emailHash: hash,
    stamp: Number(match[1]),
    choice: match[3] === "u" ? "up" : "down",
    key,
  };
}

async function clearOfficialVotes(blobs, hash) {
  const prefix = `${VOTE_KEY_PREFIX}${hash}/`;
  for await (const page of blobs.list({ prefix, paginate: true })) {
    for (const blob of page.blobs || []) {
      await blobs.delete(blob.key).catch(() => {});
    }
  }
}

async function computeVotes(blobs, identity) {
  const latest = new Map();
  for await (const page of blobs.list({ prefix: VOTE_KEY_PREFIX, paginate: true })) {
    for (const blob of page.blobs || []) {
      const event = parseOfficialEvent(blob.key);
      if (!event) continue;
      const current = latest.get(event.emailHash);
      if (
        !current ||
        event.stamp > current.stamp ||
        (event.stamp === current.stamp && event.key > current.key)
      ) {
        latest.set(event.emailHash, event);
      }
    }
  }

  let up = 0;
  let down = 0;
  let myVote = null;
  let myStamp = null;
  let firstVoteAt = null;
  let lastVoteAt = null;
  const events = [];
  for (const [hash, event] of latest) {
    if (event.choice === "up") up += 1;
    else down += 1;
    if (firstVoteAt === null || event.stamp < firstVoteAt) firstVoteAt = event.stamp;
    if (lastVoteAt === null || event.stamp > lastVoteAt) lastVoteAt = event.stamp;
    if (identity && hash === identity.emailHash) {
      myVote = event.choice;
      myStamp = event.stamp;
    }
    events.push(event);
  }
  events.sort((a, b) => b.stamp - a.stamp || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  return {
    up,
    down,
    total: up + down,
    myVote,
    myStamp,
    firstVoteAt,
    lastVoteAt,
    recent: events.slice(0, 4).map((event) => ({ choice: event.choice, stamp: event.stamp })),
    verified: Boolean(identity),
    method: identity ? identity.method : null,
    email: identity ? identity.email : null,
  };
}

async function handleVoteGet(request, context) {
  const blobs = store();
  await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
  const secret = await cookieSecret(blobs);
  const identity = await readVerifiedIdentity(request, blobs, secret);
  return json(await computeVotes(blobs, identity));
}

async function handleVotePost(request, context) {
  assertSameSite(request);
  const blobs = store();
  await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
  const secret = await cookieSecret(blobs);
  const identity = await readVerifiedIdentity(request, blobs, secret);
  if (!identity) {
    throw new HttpError(
      403,
      "Pour voter officiellement, confirmez votre vote par e-mail ou connectez-vous à votre compte.",
    );
  }
  const body = await readJson(request);
  const choice = body.vote;
  if (choice !== "up" && choice !== "down" && choice !== "none") {
    throw new HttpError(400, "Vote invalide.");
  }
  await clearOfficialVotes(blobs, identity.emailHash);
  if (choice !== "none") {
    await blobs.set(officialEventKey(identity.emailHash, choice), "1");
  }
  return json(await computeVotes(blobs, identity));
}

/* ---------- confirmation par e-mail ---------- */

function confirmationPage({ ok, title, message, detail, link }) {
  const accent = ok ? "#6ee7a8" : "#ff9b9b";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${ok ? "Vote confirmé" : "Confirmation impossible"} — MILES</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    background: radial-gradient(ellipse 70% 50% at 50% 0%, rgba(56,130,246,.22), transparent 65%), #04070f;
    color: #f4f2ec; font: 16px/1.55 "Plus Jakarta Sans", system-ui, sans-serif; }
  main { width: min(520px, 100%); padding: 34px 30px; border-radius: 22px; text-align: center;
    border: 1px solid rgba(148,180,255,.24); background: rgba(12,18,34,.86);
    box-shadow: 0 30px 70px -40px rgba(0,0,0,.95); }
  .check { width: 54px; height: 54px; margin: 0 auto 16px; border-radius: 50%; display: grid; place-items: center;
    font-size: 26px; background: rgba(56,130,246,.16); color: ${accent}; border: 1px solid ${accent}; }
  h1 { margin: 0 0 10px; font: 600 2rem/1.1 Georgia, "Times New Roman", serif; }
  p { margin: 0 0 8px; color: #c2ccdd; }
  .detail { color: #8fa2bf; font-size: 14px; }
  a.btn { display: inline-block; margin-top: 22px; padding: 12px 22px; border-radius: 999px; color: #fff;
    text-decoration: none; font-weight: 600; background: linear-gradient(135deg,#2a63e6,#7355ea);
    box-shadow: 0 12px 30px -14px rgba(56,130,246,.8); }
</style>
</head>
<body>
<main>
  <div class="check" aria-hidden="true">${ok ? "✓" : "!"}</div>
  <h1>${title}</h1>
  <p>${message}</p>
  ${detail ? `<p class="detail">${detail}</p>` : ""}
  <a class="btn" href="${link || "/"}">Retour au site MILES</a>
</main>
</body>
</html>`;
}

async function sendVoteConfirmationEmail(request, { to, choice, token, expiresAt }) {
  const apiKey = typeof process.env.BREVO_API_KEY === "string" ? process.env.BREVO_API_KEY.trim() : "";
  if (!apiKey) {
    throw new HttpError(
      503,
      "L'envoi d'e-mails n'est pas encore configuré sur ce site. Créez un compte pour voter officiellement.",
    );
  }
  const origin = (() => {
    const configured = typeof process.env.PUBLIC_SITE_URL === "string" ? process.env.PUBLIC_SITE_URL.trim() : "";
    if (configured) return configured.replace(/\/+$/, "");
    try {
      return new URL(request.url).origin;
    } catch {
      return SITE_ORIGIN;
    }
  })();
  const link = `${origin}/api/vote/confirm?token=${encodeURIComponent(token)}`;
  const fromEmail = (
    process.env.BREVO_FROM_EMAIL ||
    process.env.CONTACT_FROM_EMAIL ||
    "contact.sellisphere@hotmail.com"
  ).trim();
  const fromName = (process.env.BREVO_FROM_NAME || "MILES").trim();
  const choiceLabel = choice === "up" ? "J'aime" : "J'aime pas";
  const expires = new Date(expiresAt);
  const expiresLabel = expires.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  });
  const htmlContent = `<!doctype html>
<html lang="fr"><body style="margin:0;background:#04070f;color:#f4f2ec;font-family:Arial,Helvetica,sans-serif;">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;">
  <p style="margin:0 0 10px;color:#9cc8ff;font-size:12px;letter-spacing:.16em;text-transform:uppercase;">MILES — vote officiel</p>
  <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:28px;line-height:1.15;color:#f4f2ec;">Confirmez votre vote « ${choiceLabel} »</h1>
  <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#c2ccdd;">
    Vous avez demandé à enregistrer un vote officiel sur le site MILES. Un seul clic sur le bouton ci-dessous suffit pour confirmer votre vote.
  </p>
  <p style="margin:24px 0;">
    <a href="${link}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#2f66e8;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;">Confirmer mon vote</a>
  </p>
  <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#8fa2bf;">
    Ce lien est valable 30 minutes (jusqu'à ${expiresLabel}, heure de Paris) et ne fonctionne qu'une seule fois.
    Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail : aucun vote ne sera compté.
  </p>
  <p style="margin:14px 0 0;font-size:12px;line-height:1.6;color:#6f7f99;word-break:break-all;">
    Lien direct : <a href="${link}" style="color:#9cc8ff;">${link}</a>
  </p>
</div>
</body></html>`;
  const textContent = `MILES — vote officiel\n\nConfirmez votre vote « ${choiceLabel} » en ouvrant ce lien (valable 30 minutes, usage unique) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`;
  let response;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9_000);
    try {
      response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "api-key": apiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: to }],
          subject: "Confirmez votre vote officiel — MILES",
          htmlContent,
          textContent,
        }),
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    console.error("[api] Brevo injoignable", error);
    throw new HttpError(502, "L'e-mail de confirmation n'a pas pu être envoyé. Réessayez ou créez un compte.");
  }
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    console.error("[api] Brevo a refusé l'envoi", response.status, details.slice(0, 300));
    throw new HttpError(502, "L'e-mail de confirmation n'a pas pu être envoyé. Réessayez ou créez un compte.");
  }
}

async function handleVoteRequest(request, context) {
  assertSameSite(request);
  const blobs = store();
  await consumeRateLimit(blobs, "email", clientIp(request, context), RATE_LIMITS.email);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const choice = body.vote;
  if (choice !== "up" && choice !== "down") throw new HttpError(400, "Vote invalide.");
  const hash = emailHash(email);
  const throttleKey = `${THROTTLE_KEY_PREFIX}${hash}`;
  const lastRaw = await blobs.get(throttleKey).catch(() => null);
  const last = Number(lastRaw) || 0;
  if (last && Date.now() - last < EMAIL_COOLDOWN_MS) {
    const retryAfter = Math.ceil((EMAIL_COOLDOWN_MS - (Date.now() - last)) / 1000);
    throw new HttpError(
      429,
      `Un e-mail de confirmation vient déjà d'être envoyé. Patientez ${retryAfter} seconde${retryAfter > 1 ? "s" : ""} avant d'en redemander un.`,
      { "retry-after": String(Math.max(1, retryAfter)) },
    );
  }
  const token = randomBytes(24).toString("hex");
  const expiresAt = Date.now() + PENDING_TTL_MS;
  const key = `${PENDING_KEY_PREFIX}${token}`;
  await blobs.set(
    key,
    JSON.stringify({ emailHash: hash, email, choice, exp: expiresAt, createdAt: Date.now() }),
  );
  try {
    await sendVoteConfirmationEmail(request, { to: email, choice, token, expiresAt });
    await blobs.set(throttleKey, String(Date.now())).catch(() => {});
  } catch (error) {
    await blobs.delete(key).catch(() => {});
    throw error;
  }
  return json({
    ok: true,
    sent: true,
    email,
    expiresAt,
    message:
      "Un e-mail de confirmation vous a été envoyé. Cliquez sur le bouton qu'il contient pour valider votre vote officiel.",
  });
}

async function handleVoteConfirm(url, request) {
  const blobs = store();
  const token = url.searchParams.get("token") || "";
  if (!/^[0-9a-f]{48}$/.test(token)) {
    return htmlPage(
      confirmationPage({
        ok: false,
        title: "Lien invalide",
        message: "Ce lien de confirmation n'est pas valide.",
        detail: "Retournez sur le site MILES et recommencez votre vote.",
      }),
      400,
    );
  }
  const key = `${PENDING_KEY_PREFIX}${token}`;
  const raw = await blobs.get(key).catch(() => null);
  if (!raw) {
    return htmlPage(
      confirmationPage({
        ok: false,
        title: "Lien déjà utilisé ou introuvable",
        message: "Ce lien de confirmation n'est plus valide.",
        detail: "Chaque lien ne fonctionne qu'une seule fois. Vous pouvez revoter depuis le site.",
      }),
      410,
    );
  }
  let pending = null;
  try {
    pending = JSON.parse(typeof raw === "string" ? raw : "");
  } catch {
    pending = null;
  }
  if (
    !pending ||
    typeof pending.emailHash !== "string" ||
    !EMAIL_HASH_RE.test(pending.emailHash) ||
    (pending.choice !== "up" && pending.choice !== "down") ||
    typeof pending.email !== "string" ||
    typeof pending.exp !== "number"
  ) {
    await blobs.delete(key).catch(() => {});
    return htmlPage(
      confirmationPage({
        ok: false,
        title: "Lien invalide",
        message: "Ce lien de confirmation est corrompu ou incomplet.",
      }),
      410,
    );
  }
  if (pending.exp < Date.now()) {
    await blobs.delete(key).catch(() => {});
    return htmlPage(
      confirmationPage({
        ok: false,
        title: "Lien expiré",
        message: "Ce lien de confirmation a expiré (validité 30 minutes).",
        detail: "Retournez sur le site MILES pour demander un nouveau lien.",
      }),
      410,
    );
  }
  await clearOfficialVotes(blobs, pending.emailHash);
  await blobs.set(officialEventKey(pending.emailHash, pending.choice), "1");
  await blobs.delete(key).catch(() => {});
  const secret = await cookieSecret(blobs);
  const value = encodeSignedCookie(
    { e: pending.emailHash, m: pending.email },
    secret,
    "miles-verified",
  );
  const cookie = makeCookie(request, VERIFIED_COOKIE, value, COOKIE_MAX_AGE);
  const choiceLabel = pending.choice === "up" ? "J'aime" : "J'aime pas";
  return htmlPage(
    confirmationPage({
      ok: true,
      title: "Vote officiel confirmé",
      message: `Merci ! Votre vote « ${choiceLabel} » est maintenant compté officiellement.`,
      detail: "Vous pouvez modifier ou retirer votre vote à tout moment depuis le pied de page du site.",
    }),
    200,
    { "set-cookie": cookie },
  );
}

/* ---------- comptes publics ---------- */

async function handleAccountRegister(request, context) {
  assertSameSite(request);
  const blobs = store();
  await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = validPassword(body.password);
  const hash = emailHash(email);
  const existing = await readAccount(blobs, hash);
  if (existing) {
    throw new HttpError(409, "Un compte existe déjà avec cette adresse e-mail. Connectez-vous.");
  }
  const salt = randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  await blobs.set(
    `${ACCOUNT_KEY_PREFIX}${hash}`,
    JSON.stringify({ email, salt, passwordHash, createdAt: Date.now() }),
  );
  const secret = await cookieSecret(blobs);
  const exp = Date.now() + COOKIE_MAX_AGE * 1000;
  const value = encodeSignedCookie({ e: hash, x: exp }, secret, "miles-account");
  const cookie = makeCookie(request, ACCOUNT_COOKIE, value, COOKIE_MAX_AGE);
  return json({ ok: true, email }, 200, { "set-cookie": cookie });
}

async function handleAccountLogin(request, context) {
  assertSameSite(request);
  const blobs = store();
  await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const hash = emailHash(email);
  const account = await readAccount(blobs, hash);
  if (
    !account ||
    typeof account.salt !== "string" ||
    typeof account.passwordHash !== "string" ||
    !verifyPassword(password, account.salt, account.passwordHash)
  ) {
    throw new HttpError(401, "E-mail ou mot de passe incorrect.");
  }
  const secret = await cookieSecret(blobs);
  const exp = Date.now() + COOKIE_MAX_AGE * 1000;
  const value = encodeSignedCookie({ e: hash, x: exp }, secret, "miles-account");
  const cookie = makeCookie(request, ACCOUNT_COOKIE, value, COOKIE_MAX_AGE);
  return json({ ok: true, email: account.email }, 200, { "set-cookie": cookie });
}

async function handleAccountLogout(request) {
  assertSameSite(request);
  const cookie = makeCookie(request, ACCOUNT_COOKIE, "", 0);
  return json({ ok: true }, 200, { "set-cookie": cookie });
}

async function handleAccountMe(request) {
  const blobs = store();
  const secret = await cookieSecret(blobs);
  const account = await readAccountIdentity(request, blobs, secret);
  return json({ account: account ? { email: account.email } : null });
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
      if (method === "GET") return await handleVoteGet(request, context);
      if (method === "POST") return await handleVotePost(request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
    }

    if (path === "/api/vote/request") {
      if (method === "POST") return await handleVoteRequest(request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    if (path === "/api/vote/confirm") {
      if (method === "GET") return await handleVoteConfirm(url, request);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
    }

    if (path === "/api/account/register") {
      if (method === "POST") return await handleAccountRegister(request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    if (path === "/api/account/login") {
      if (method === "POST") return await handleAccountLogin(request, context);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    if (path === "/api/account/logout") {
      if (method === "POST") return await handleAccountLogout(request);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    if (path === "/api/account/me") {
      if (method === "GET") return await handleAccountMe(request);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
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
