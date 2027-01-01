/**
 * Cœur de l'API publique MILES.
 *
 * Cette fonction est partagée entre la Netlify Function (`netlify/functions/api.mjs`)
 * et le serveur d'aperçu local (`e2e/static-server.mjs`) afin de garantir le même
 * contrat JSON de bout en bout. Le stockage (`@netlify/blobs` en production, fichier
 * JSON local en aperçu) et l'envoi d'e-mails sont injectés par l'appelant.
 *
 * Routes :
 * - Vote officiel : GET/POST /api/vote, POST /api/vote/request, POST /api/vote/confirm
 *   (GET /api/vote/confirm redirige en 302 vers /soutenir?confirmation=<token>).
 * - Carte de soutien : GET /api/card, POST /api/card/pseudo, POST /api/card/recover,
 *   POST /api/card/recover/confirm.
 * - Vérification d'identité : POST /api/identity/request, POST /api/identity/confirm.
 * - Vérification Google (optionnelle, inactive si variables absentes) :
 *   GET /api/auth/google/status, GET /api/auth/google/start?next=vote|idea,
 *   GET /api/auth/google/callback.
 * - Idées : GET/POST /api/ideas, POST /api/ideas/<id>/support.
 * - Administration : GET /api/admin/ideas, POST /api/admin/ideas/<id>.
 * - Legacy conservé : /api/account/*, /api/ref, /api/contest.
 */
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

const STORE_NAME = "miles-public-v2";
const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CODE_RE = /^[A-Z2-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_HASH_RE = /^[0-9a-f]{64}$/;
const TOKEN_RE = /^[0-9a-f]{48}$/i;
const IDEA_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;
const PENDING_TTL_MS = 30 * 60_000;
const COOKIE_MAX_AGE = 31_536_000;
const NOT_LINKED =
  "Cette copie publique n'est reliée à aucune Miles Box. Le cockpit s'ouvre sur votre box, sur le réseau local.";

const SITE_ORIGIN = "https://miles-companion.netlify.app";
const ACCOUNT_COOKIE = "miles_account";
const VERIFIED_COOKIE = "miles_verified";
const OAUTH_STATE_COOKIE = "miles_oauth_state";
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_DEFAULT_REDIRECT_URI =
  "https://miles-companion.netlify.app/api/auth/google/callback";
const GOOGLE_OAUTH_TTL_MS = 10 * 60_000;
const GOOGLE_OAUTH_PREFIX = "pending-action/oauth-google/";
const GOOGLE_STATE_RE = /^[0-9a-f]{48}$/;
const GOOGLE_RATE_LIMITS = { minute: 20, hour: 120 };
const VOTE_KEY_PREFIX = "official/";
const PENDING_KEY_PREFIX = "pending-vote/";
const PENDING_ACTION_PREFIX = "pending-action/";
const CARD_KEY_PREFIX = "card/";
const CARD_RECOVER_PREFIX = "card-recover/";
const IDEA_KEY_PREFIX = "ideas/";
const IDEA_SUPPORT_PREFIX = "idea-support/";
const IDEA_QUOTA_PREFIX = "idea-quota/";
const IDEA_QUOTA_WINDOW_MS = 24 * 60 * 60_000;
const ACCOUNT_KEY_PREFIX = "account/";
const VISIT_KEY_PREFIX = "visit/";
const RATE_KEY_PREFIX = "rate/";
const THROTTLE_KEY_PREFIX = "vote-throttle/";
const IDENTITY_THROTTLE_PREFIX = "identity-throttle/";
const RECOVER_THROTTLE_PREFIX = "recover-throttle/";
const AUDIT_ADMIN_PREFIX = "audit-admin/";
const EMAIL_COOLDOWN_MS = 30_000;
const DEFAULT_EMAIL_DAILY_LIMIT = 250;

export const IDEA_STATUSES = [
  "a_letude",
  "retenue",
  "en_developpement",
  "integree",
  "non_retenue",
];

const STATUSES = IDEA_STATUSES;
const CARD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const RATE_LIMITS = {
  write: { minute: 30, hour: 300 },
  email: { minute: 5, hour: 25 },
  read: { minute: 120, hour: 1200 },
  admin: { minute: 60, hour: 600 },
};
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const RATE_TAIL = "\\d{13,16}-[0-9a-f]{6}";
const RATE_MINUTE_RE = new RegExp(`^${RATE_TAIL}$`);
const RATE_HOUR_RE = new RegExp(`^\\d+\\/${RATE_TAIL}$`);
const OFFICIAL_TAIL_RE = /^(\d{13,16})-([0-9a-f]{6})-([ud])$/;

/* ---------- utilitaires purs ---------- */

class HttpError extends Error {
  constructor(status, message, headers = {}, extra = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
    this.code = extra.code || null;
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

function redirect(location, cookies = []) {
  const headers = new Headers({
    location,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  });
  for (const cookie of cookies) {
    if (cookie) headers.append("set-cookie", cookie);
  }
  return new Response(null, { status: 302, headers });
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

function sha256Hex(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

/** Numéro de carte déterministe : M-XXXX-XXXX, base32 sans caractères ambigus. */
export function deriveCardNumber(secret, emailHash) {
  const digest = createHmac("sha256", secret).update(`card:${emailHash}`).digest();
  let chars = "";
  for (let index = 0; index < 8; index += 1) {
    chars += CARD_ALPHABET[digest[index] % CARD_ALPHABET.length];
  }
  return `M-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

function parseStoredJson(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "object") return raw;
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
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
  return sha256Hex(email);
}

function normalizePseudo(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new HttpError(400, "Le pseudo doit contenir entre 2 et 24 caractères.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed) || /[<>]/.test(trimmed)) {
    throw new HttpError(
      400,
      "Le pseudo ne doit contenir ni caractère de contrôle ni caractère HTML.",
    );
  }
  const cleaned = trimmed.replace(/\s+/g, " ");
  const length = Array.from(cleaned).length;
  if (length < 2 || length > 24) {
    throw new HttpError(400, "Le pseudo doit contenir entre 2 et 24 caractères.");
  }
  return cleaned;
}

function sanitizeMultiline(value) {
  let text = String(value).replace(/\r\n?/g, "\n");
  // Retire les caractères de contrôle sauf tabulation et saut de ligne.
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/ +$/g, ""))
    .join("\n");
  return text.replace(/^\s+|\s+$/g, "");
}

function normalizeIdeaTitle(value) {
  if (typeof value !== "string") {
    throw new HttpError(400, "Le titre doit contenir entre 5 et 120 caractères.");
  }
  const cleaned = value
    .replace(/\r\n?/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const length = Array.from(cleaned).length;
  if (length < 5 || length > 120) {
    throw new HttpError(400, "Le titre doit contenir entre 5 et 120 caractères.");
  }
  return cleaned;
}

function normalizeIdeaBody(value) {
  if (typeof value !== "string") {
    throw new HttpError(400, "La description doit contenir entre 20 et 2 000 caractères.");
  }
  const cleaned = sanitizeMultiline(value);
  const length = Array.from(cleaned).length;
  if (length < 20 || length > 2000) {
    throw new HttpError(400, "La description doit contenir entre 20 et 2 000 caractères.");
  }
  return cleaned;
}

function normalizeResponseText(value) {
  if (typeof value !== "string") {
    throw new HttpError(400, "Le texte de la réponse officielle est invalide.");
  }
  const cleaned = sanitizeMultiline(value);
  if (Array.from(cleaned).length > 2000) {
    throw new HttpError(400, "La réponse officielle ne doit pas dépasser 2 000 caractères.");
  }
  return cleaned;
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

/* ---------- fabrique de l'API ---------- */

export function createApi(options = {}) {
  const {
    getBlobs,
    env = process.env,
    fetchImpl = (url, init) => fetch(url, init),
    localPreview = false,
    logger = console,
    now = () => Date.now(),
  } = options;
  if (typeof getBlobs !== "function") {
    throw new TypeError("createApi : getBlobs doit être une fonction");
  }

  function logError(...args) {
    if (logger && typeof logger.error === "function") logger.error(...args);
  }

  /* ---------- lecture des requêtes ---------- */

  async function readJson(request, maxBytes = 4096) {
    const type = (request.headers.get("content-type") || "").toLowerCase();
    if (!type.includes("application/json")) {
      throw new HttpError(415, "Le corps de la requête doit être en JSON.");
    }
    // Refus précoce si l'en-tête annonce déjà un corps trop grand (avant lecture).
    const declared = Number.parseInt(request.headers.get("content-length") || "", 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, "Requête trop volumineuse.");
    }
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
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

  function requireToken(value) {
    const token = typeof value === "string" ? value.trim() : "";
    if (!TOKEN_RE.test(token)) {
      throw new HttpError(400, "Ce lien n'est pas valide.", {}, { code: "invalid" });
    }
    return token.toLowerCase();
  }

  /* ---------- origine et limitation de débit ---------- */

  function isLocalDev() {
    if (localPreview) return true;
    const context = env.CONTEXT;
    return !context || context === "dev";
  }

  function allowedOrigins() {
    const origins = new Set([SITE_ORIGIN]);
    for (const value of [env.URL, env.DEPLOY_PRIME_URL]) {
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
    return sha256Hex(ip).slice(0, 32);
  }

  async function listKeys(blobs, prefix) {
    const keys = [];
    for await (const page of blobs.list({ prefix, paginate: true })) {
      for (const blob of page.blobs || []) keys.push(blob.key);
    }
    return keys;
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

  async function countPrefix(blobs, prefix) {
    let count = 0;
    for await (const page of blobs.list({ prefix, paginate: true })) {
      for (const blob of page.blobs || []) {
        if (blob.key.length > prefix.length) count += 1;
      }
    }
    return count;
  }

  async function consumeRateLimit(blobs, scope, ip, limits) {
    const currentNow = now();
    const hourBucket = Math.floor(currentNow / HOUR_MS);
    const minuteBucket = Math.floor(currentNow / MINUTE_MS);
    const base = `${RATE_KEY_PREFIX}${scope}/${hashIp(ip)}/${hourBucket}`;
    const minutePrefix = `${base}/${minuteBucket}/`;
    const key = `${minutePrefix}${String(currentNow).padStart(13, "0")}-${randomBytes(3).toString("hex")}`;

    await blobs.set(key, "1");

    const minuteCount = await countMatching(blobs, minutePrefix, RATE_MINUTE_RE);
    if (minuteCount > limits.minute) {
      await blobs.delete(key).catch(() => {});
      const retryAfter = Math.max(
        1,
        Math.ceil(((minuteBucket + 1) * MINUTE_MS - currentNow) / 1000),
      );
      throw new HttpError(429, "Trop de requêtes. Réessayez dans quelques secondes.", {
        "retry-after": String(retryAfter),
      });
    }

    const hourCount = await countMatching(blobs, `${base}/`, RATE_HOUR_RE);
    if (hourCount > limits.hour) {
      await blobs.delete(key).catch(() => {});
      const retryAfter = Math.max(1, Math.ceil(((hourBucket + 1) * HOUR_MS - currentNow) / 1000));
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

  async function cookieSecret(blobs) {
    const existing = await blobs.get("meta/vote-secret").catch(() => null);
    if (typeof existing === "string" && existing.length >= 32) return existing;
    const fromEnv = typeof env.VOTE_SECRET === "string" ? env.VOTE_SECRET.trim() : "";
    if (fromEnv.length >= 32) return fromEnv;
    const created = randomBytes(32).toString("hex");
    await blobs.set("meta/vote-secret", created);
    return created;
  }

  async function cardSecret(blobs) {
    const explicit =
      typeof env.CARD_NUMBER_SECRET === "string" ? env.CARD_NUMBER_SECRET.trim() : "";
    if (explicit) return explicit;
    return await cookieSecret(blobs);
  }

  function signPayload(payload, secret, scope) {
    return createHmac("sha256", secret)
      .update(`${scope}:${payload}`)
      .digest("hex")
      .slice(0, 32);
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

  function verifiedCookieHeader(request, secret, emailHashValue, email) {
    const payload =
      typeof email === "string"
        ? { e: emailHashValue, m: email }
        : { e: emailHashValue, v: 2 };
    const value = encodeSignedCookie(payload, secret, "miles-verified");
    return makeCookie(request, VERIFIED_COOKIE, value, COOKIE_MAX_AGE);
  }

  async function readAccount(blobs, hash) {
    const raw = await blobs.get(`${ACCOUNT_KEY_PREFIX}${hash}`).catch(() => null);
    if (!raw) return null;
    const parsed = parseStoredJson(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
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
    if (!data || typeof data.e !== "string" || !EMAIL_HASH_RE.test(data.e)) return null;
    if (typeof data.m === "string") {
      if (!data.m || emailHash(data.m) !== data.e) return null;
      return { emailHash: data.e, email: data.m, method: "email" };
    }
    if (data.m === undefined || data.m === null) {
      // Cookie minimisé émis par la récupération de carte : identité = hash signé.
      return { emailHash: data.e, email: null, method: "email" };
    }
    return null;
  }

  /* ---------- cartes de soutien ---------- */

  function publicCard(card) {
    if (!card || typeof card.number !== "string") return null;
    return {
      number: card.number,
      pseudo: typeof card.pseudo === "string" && card.pseudo ? card.pseudo : null,
      confirmedAt: typeof card.confirmedAt === "number" ? card.confirmedAt : null,
      active: card.active !== false,
    };
  }

  async function readCard(blobs, hash) {
    const raw = await blobs.get(`${CARD_KEY_PREFIX}${hash}`).catch(() => null);
    const card = parseStoredJson(raw);
    if (!card || typeof card !== "object" || typeof card.number !== "string") return null;
    return card;
  }

  async function writeCard(blobs, hash, card) {
    await blobs.set(`${CARD_KEY_PREFIX}${hash}`, JSON.stringify(card));
    return card;
  }

  /**
   * Crée ou met à jour la carte d'une identité.
   * - le numéro et la date de première confirmation sont permanents ;
   * - un pseudo fourni remplace l'ancien, un pseudo absent/null conserve l'ancien ;
   * - aucun e-mail n'est stocké dans la carte.
   */
  async function upsertCard(blobs, hash, { pseudo = null, confirmedAt = null, currentNow }) {
    const existing = await readCard(blobs, hash);
    if (existing) {
      const next = {
        number: existing.number,
        pseudo:
          typeof pseudo === "string" && pseudo
            ? pseudo
            : typeof existing.pseudo === "string" && existing.pseudo
              ? existing.pseudo
              : null,
        confirmedAt:
          typeof existing.confirmedAt === "number"
            ? existing.confirmedAt
            : typeof confirmedAt === "number"
              ? confirmedAt
              : currentNow,
        updatedAt: currentNow,
        active: true,
      };
      return await writeCard(blobs, hash, next);
    }
    const secret = await cardSecret(blobs);
    const number = deriveCardNumber(secret, hash);
    const next = {
      number,
      pseudo: typeof pseudo === "string" && pseudo ? pseudo : null,
      confirmedAt: typeof confirmedAt === "number" ? confirmedAt : currentNow,
      updatedAt: currentNow,
      active: true,
    };
    return await writeCard(blobs, hash, next);
  }

  async function readLatestOfficialForHash(blobs, hash) {
    let latest = null;
    const prefix = `${VOTE_KEY_PREFIX}${hash}/`;
    for await (const page of blobs.list({ prefix, paginate: true })) {
      for (const blob of page.blobs || []) {
        const event = parseOfficialEvent(blob.key);
        if (!event || event.emailHash !== hash) continue;
        if (
          !latest ||
          event.stamp > latest.stamp ||
          (event.stamp === latest.stamp && event.key > latest.key)
        ) {
          latest = event;
        }
      }
    }
    return latest;
  }

  /** Retourne la carte existante, ou la crée à la demande pour un votant officiel existant. */
  async function ensureCardForHash(blobs, hash, currentNow) {
    const existing = await readCard(blobs, hash);
    if (existing) return existing;
    const official = await readLatestOfficialForHash(blobs, hash);
    if (!official) return null;
    return await upsertCard(blobs, hash, {
      pseudo: null,
      confirmedAt: official.stamp,
      currentNow,
    });
  }

  async function cardForIdentity(blobs, identity, currentNow) {
    if (!identity) return null;
    const stored = await ensureCardForHash(blobs, identity.emailHash, currentNow);
    return publicCard(stored);
  }

  /* ---------- votes officiels ---------- */

  function officialEventKey(hash, choice, currentNow) {
    const stamp = String(currentNow).padStart(13, "0");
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

  async function clearOfficialVotes(blobs, hash, keepKey = null) {
    const prefix = `${VOTE_KEY_PREFIX}${hash}/`;
    for await (const page of blobs.list({ prefix, paginate: true })) {
      for (const blob of page.blobs || []) {
        if (keepKey && blob.key === keepKey) continue;
        await blobs.delete(blob.key).catch(() => {});
      }
    }
  }

  /**
   * Enregistre le nouvel événement officiel AVANT de supprimer les anciens :
   * en cas d'interruption entre les deux, le dernier événement (le nouveau)
   * reste gagnant dans computeVotes, sans période sans vote. Pour un retrait
   * (`none`), tous les événements du hash sont supprimés comme auparavant.
   */
  async function replaceOfficialVote(blobs, hash, choice, currentNow) {
    if (choice === "none") {
      await clearOfficialVotes(blobs, hash);
      return;
    }
    const key = officialEventKey(hash, choice, currentNow);
    await blobs.set(key, "1");
    await clearOfficialVotes(blobs, hash, key);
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

  async function votesPayload(blobs, identity, currentNow) {
    const votes = await computeVotes(blobs, identity);
    const card = identity
      ? await cardForIdentity(blobs, identity, currentNow)
      : null;
    return { ...votes, card, googleAuth: Boolean(googleAuthConfig()) };
  }

  /* ---------- e-mails (Brevo ou aperçu local) ---------- */

  function emailEnabled() {
    const raw = env.EMAIL_ENABLED;
    if (raw === undefined || raw === null || raw === "") return true;
    const value = String(raw).trim().toLowerCase();
    return !(value === "0" || value === "false" || value === "off" || value === "no");
  }

  function dailyEmailLimit() {
    const raw = env.EMAIL_DAILY_LIMIT;
    const parsed = Number.parseInt(String(raw ?? ""), 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_EMAIL_DAILY_LIMIT;
  }

  function emailDayKey(currentNow) {
    return `meta/email-day/${new Date(currentNow).toISOString().slice(0, 10)}`;
  }

  function originFor(request) {
    const configured =
      typeof env.PUBLIC_SITE_URL === "string" ? env.PUBLIC_SITE_URL.trim() : "";
    if (configured) return configured.replace(/\/+$/, "");
    try {
      return new URL(request.url).origin;
    } catch {
      return SITE_ORIGIN;
    }
  }

  function emailLayout({ kicker, heading, intro, ctaLabel, link, footer }) {
    const safeLink = escapeHtml(link);
    const safeKicker = escapeHtml(kicker);
    const safeHeading = escapeHtml(heading);
    const safeIntro = escapeHtml(intro);
    const safeCta = escapeHtml(ctaLabel);
    const safeFooter = escapeHtml(footer);
    return `<!doctype html>
<html lang="fr"><body style="margin:0;background:#04070f;color:#f4f2ec;font-family:Arial,Helvetica,sans-serif;">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;">
  <p style="margin:0 0 10px;color:#9cc8ff;font-size:12px;letter-spacing:.16em;text-transform:uppercase;">${safeKicker}</p>
  <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:28px;line-height:1.15;color:#f4f2ec;">${safeHeading}</h1>
  <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#c2ccdd;">${safeIntro}</p>
  <p style="margin:24px 0;">
    <a href="${safeLink}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#2f66e8;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;">${safeCta}</a>
  </p>
  <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#8fa2bf;">${safeFooter}</p>
  <p style="margin:14px 0 0;font-size:12px;line-height:1.6;color:#6f7f99;word-break:break-all;">
    Lien direct : <a href="${safeLink}" style="color:#9cc8ff;">${safeLink}</a>
  </p>
</div>
</body></html>`;
  }

  async function sendEmail(blobs, { to, subject, htmlContent, textContent, currentNow }) {
    if (!emailEnabled()) {
      throw new HttpError(
        503,
        "L'envoi d'e-mails est temporairement désactivé. Réessayez plus tard.",
      );
    }
    if (localPreview) return { simulated: true };

    const apiKey = typeof env.BREVO_API_KEY === "string" ? env.BREVO_API_KEY.trim() : "";
    if (!apiKey) {
      throw new HttpError(
        503,
        "L'envoi d'e-mails n'est pas encore configuré sur ce site. Réessayez plus tard.",
      );
    }

    const quotaKey = emailDayKey(currentNow);
    const sentToday = Number(await blobs.get(quotaKey).catch(() => null)) || 0;
    const limit = dailyEmailLimit();
    if (sentToday >= limit) {
      const nextDay = new Date(currentNow);
      nextDay.setUTCHours(24, 0, 0, 0);
      const retryAfter = Math.max(60, Math.ceil((nextDay.getTime() - currentNow) / 1000));
      throw new HttpError(
        429,
        "La limite quotidienne d'envoi d'e-mails est atteinte. Réessayez demain.",
        { "retry-after": String(retryAfter) },
      );
    }

    const fromEmail = (
      env.BREVO_FROM_EMAIL ||
      env.CONTACT_FROM_EMAIL ||
      "contact.sellisphere@hotmail.com"
    ).trim();
    const fromName = (env.BREVO_FROM_NAME || "MILES").trim();

    let response;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9_000);
      try {
        response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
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
            subject,
            htmlContent,
            textContent,
          }),
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      logError("[api] Brevo injoignable", error && error.name ? error.name : "erreur");
      throw new HttpError(502, "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant.");
    }
    if (!response || !response.ok) {
      logError("[api] Brevo a refusé l'envoi", response ? response.status : "sans réponse");
      throw new HttpError(502, "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant.");
    }

    await blobs.set(quotaKey, String(sentToday + 1)).catch(() => {});
    return { simulated: false };
  }

  async function assertEmailCooldown(blobs, key, currentNow, label) {
    const last = Number(await blobs.get(key).catch(() => null)) || 0;
    if (last && currentNow - last < EMAIL_COOLDOWN_MS) {
      const retryAfter = Math.max(
        1,
        Math.ceil((EMAIL_COOLDOWN_MS - (currentNow - last)) / 1000),
      );
      throw new HttpError(
        429,
        `${label} vient déjà d'être envoyé. Patientez ${retryAfter} seconde${retryAfter > 1 ? "s" : ""} avant d'en redemander un.`,
        { "retry-after": String(retryAfter) },
      );
    }
  }

  function expiresLabel(expiresAt) {
    return new Date(expiresAt).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Paris",
    });
  }

  async function sendVoteConfirmation(request, blobs, { to, choice, token, exp, currentNow }) {
    const link = `${originFor(request)}/soutenir?confirmation=${encodeURIComponent(token)}`;
    const choiceLabel = choice === "up" ? "J'aime" : "J'aime pas";
    const time = expiresLabel(exp);
    const subject = "Confirmez votre avis — MILES";
    const footer = `Ce lien est valable 30 minutes (jusqu'à ${time}, heure de Paris) et ne fonctionne qu'une seule fois. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail : aucun avis ne sera enregistré.`;
    const htmlContent = emailLayout({
      kicker: "MILES — avis vérifié",
      heading: `Confirmez votre avis « ${choiceLabel} »`,
      intro:
        "Vous avez demandé à enregistrer votre avis sur le site MILES. Un seul clic suffit pour confirmer votre avis et afficher votre carte de soutien.",
      ctaLabel: "Confirmer mon avis",
      link,
      footer,
    });
    const textContent = `MILES — avis vérifié\n\nConfirmez votre avis « ${choiceLabel} » en ouvrant ce lien (valable 30 minutes, usage unique) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : aucun avis ne sera enregistré.`;
    await sendEmail(blobs, { to, subject, htmlContent, textContent, currentNow });
  }

  async function sendIdentityVerification(
    request,
    blobs,
    { to, token, exp, currentNow, idea = false },
  ) {
    const link = `${originFor(request)}/soutenir?verification=${encodeURIComponent(token)}`;
    const time = expiresLabel(exp);
    const subject = idea
      ? "Confirmez votre idée — MILES"
      : "Vérifiez votre adresse e-mail — MILES";
    const heading = idea ? "Confirmez votre proposition d'idée" : "Vérifiez votre adresse e-mail";
    const intro = idea
      ? "Vous avez proposé une idée pour MILES. Un seul clic suffit pour vérifier votre adresse e-mail et envoyer votre proposition à la modération. Aucune publication n'est automatique."
      : "Vous avez demandé à vérifier votre adresse e-mail sur le site MILES. Un seul clic suffit pour confirmer votre identité.";
    const footer = `Ce lien est valable 30 minutes (jusqu'à ${time}, heure de Paris) et ne fonctionne qu'une seule fois. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail : rien ne sera fait.`;
    const htmlContent = emailLayout({
      kicker: "MILES — vérification",
      heading,
      intro,
      ctaLabel: idea ? "Confirmer et envoyer mon idée" : "Confirmer mon adresse e-mail",
      link,
      footer,
    });
    const textContent = `MILES — vérification\n\n${intro}\nOuvrez ce lien (valable 30 minutes, usage unique) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : rien ne sera fait.`;
    await sendEmail(blobs, { to, subject, htmlContent, textContent, currentNow });
  }

  async function sendCardRecovery(request, blobs, { to, token, exp, currentNow }) {
    const link = `${originFor(request)}/soutenir?recuperation=${encodeURIComponent(token)}`;
    const time = expiresLabel(exp);
    const subject = "Récupérez votre carte de soutien — MILES";
    const footer = `Ce lien est valable 30 minutes (jusqu'à ${time}, heure de Paris) et ne fonctionne qu'une seule fois. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail : aucune carte ne sera affichée.`;
    const htmlContent = emailLayout({
      kicker: "MILES — carte de soutien",
      heading: "Récupérez votre carte de soutien",
      intro:
        "Vous avez demandé à retrouver votre carte de soutien MILES sur un autre appareil. Un seul clic suffit pour vous reconnecter à votre carte.",
      ctaLabel: "Afficher ma carte",
      link,
      footer,
    });
    const textContent = `MILES — carte de soutien\n\nPour retrouver votre carte de soutien, ouvrez ce lien (valable 30 minutes, usage unique) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : aucune carte ne sera affichée.`;
    await sendEmail(blobs, { to, subject, htmlContent, textContent, currentNow });
  }

  /* ---------- handlers vote ---------- */

  async function handleVoteGet(request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    const secret = await cookieSecret(blobs);
    const identity = await readVerifiedIdentity(request, blobs, secret);
    return json(await votesPayload(blobs, identity, now()));
  }

  async function handleVotePost(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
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
    const currentNow = now();
    await replaceOfficialVote(blobs, identity.emailHash, choice, currentNow);
    if (choice !== "none") {
      await upsertCard(blobs, identity.emailHash, {
        pseudo: null,
        confirmedAt: currentNow,
        currentNow,
      });
    }
    return json(await votesPayload(blobs, identity, currentNow));
  }

  async function handleVoteRequest(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "email", clientIp(request, context), RATE_LIMITS.email);
    const body = await readJson(request);
    const email = normalizeEmail(body.email);
    const choice = body.vote;
    if (choice !== "up" && choice !== "down") throw new HttpError(400, "Vote invalide.");
    const pseudo = normalizePseudo(body.pseudo);
    const hash = emailHash(email);
    const currentNow = now();
    await assertEmailCooldown(
      blobs,
      `${THROTTLE_KEY_PREFIX}${hash}`,
      currentNow,
      "Un e-mail de confirmation",
    );

    const token = randomBytes(24).toString("hex");
    const exp = currentNow + PENDING_TTL_MS;
    const key = `${PENDING_KEY_PREFIX}${sha256Hex(token)}`;
    await blobs.set(
      key,
      JSON.stringify({
        v: 2,
        emailHash: hash,
        email,
        choice,
        pseudo,
        exp,
        createdAt: currentNow,
      }),
    );
    try {
      await sendVoteConfirmation(request, blobs, { to: email, choice, token, exp, currentNow });
      await blobs.set(`${THROTTLE_KEY_PREFIX}${hash}`, String(currentNow)).catch(() => {});
    } catch (error) {
      await blobs.delete(key).catch(() => {});
      throw error;
    }

    const response = {
      ok: true,
      sent: true,
      email,
      expiresAt: exp,
      message: localPreview
        ? "Aperçu local : aucun e-mail réel n'est envoyé. Ouvrez le lien de confirmation pour valider votre avis et afficher votre carte."
        : "Un e-mail de confirmation vous a été envoyé. Ouvrez-le et cliquez sur le lien pour valider votre avis et afficher votre carte de soutien.",
    };
    if (localPreview) response.localConfirmUrl = `/soutenir?confirmation=${token}`;
    return json(response);
  }

  function validPendingVote(pending) {
    return (
      pending &&
      typeof pending === "object" &&
      typeof pending.emailHash === "string" &&
      EMAIL_HASH_RE.test(pending.emailHash) &&
      typeof pending.email === "string" &&
      pending.email.length <= 254 &&
      EMAIL_RE.test(pending.email) &&
      emailHash(pending.email) === pending.emailHash &&
      (pending.choice === "up" || pending.choice === "down") &&
      typeof pending.exp === "number" &&
      Number.isFinite(pending.exp)
    );
  }

  async function findPendingVote(blobs, token) {
    const hashedKey = `${PENDING_KEY_PREFIX}${sha256Hex(token)}`;
    const hashedRaw = await blobs.get(hashedKey).catch(() => null);
    if (hashedRaw !== null && hashedRaw !== undefined) return { key: hashedKey, raw: hashedRaw };
    const legacyKey = `${PENDING_KEY_PREFIX}${token}`;
    const legacyRaw = await blobs.get(legacyKey).catch(() => null);
    if (legacyRaw !== null && legacyRaw !== undefined) return { key: legacyKey, raw: legacyRaw };
    return { key: hashedKey, raw: null };
  }

  async function handleVoteConfirm(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const body = await readJson(request);
    const token = requireToken(body.token);

    const { key, raw } = await findPendingVote(blobs, token);
    if (raw === null || raw === undefined) {
      throw new HttpError(
        410,
        "Ce lien de confirmation a déjà été utilisé ou n'est plus valide.",
        {},
        { code: "used" },
      );
    }
    const pending = parseStoredJson(raw);
    if (!validPendingVote(pending)) {
      await blobs.delete(key).catch(() => {});
      throw new HttpError(
        400,
        "Ce lien de confirmation est invalide.",
        {},
        { code: "invalid" },
      );
    }
    const currentNow = now();
    if (pending.exp < currentNow) {
      await blobs.delete(key).catch(() => {});
      throw new HttpError(
        410,
        "Ce lien de confirmation a expiré (validité 30 minutes). Demandez un nouveau lien depuis le site.",
        {},
        { code: "expired" },
      );
    }
    await blobs.delete(key).catch(() => {});

    let pseudo = null;
    if (typeof pending.pseudo === "string" && pending.pseudo) {
      try {
        pseudo = normalizePseudo(pending.pseudo);
      } catch {
        pseudo = null;
      }
    }

    await replaceOfficialVote(blobs, pending.emailHash, pending.choice, currentNow);
    const card = await upsertCard(blobs, pending.emailHash, {
      pseudo,
      confirmedAt: currentNow,
      currentNow,
    });
    const secret = await cookieSecret(blobs);
    const cookie = verifiedCookieHeader(request, secret, pending.emailHash, pending.email);
    const identity = { emailHash: pending.emailHash, email: pending.email, method: "email" };
    const votes = await votesPayload(blobs, identity, currentNow);
    return json({ ok: true, card: publicCard(card), votes }, 200, { "set-cookie": cookie });
  }

  /* ---------- handlers carte ---------- */

  async function handleCardGet(request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    const secret = await cookieSecret(blobs);
    const identity = await readVerifiedIdentity(request, blobs, secret);
    if (!identity) return json({ card: null });
    const card = await cardForIdentity(blobs, identity, now());
    return json({ card });
  }

  /**
   * Arborescence publique des cartes de soutien.
   * Ne renvoie que des données déjà publiques sur la carte (numéro, pseudo
   * facultatif, date de confirmation) : jamais d'e-mail, de hash ni de choix
   * d'avis. Liste triée par date de confirmation croissante, plafonnée à 300.
   */
  async function handleCardsGet(request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    const keys = await listKeys(blobs, CARD_KEY_PREFIX);
    const cards = [];
    for (const key of keys) {
      if (!key.startsWith(CARD_KEY_PREFIX)) continue;
      const parsed = parseStoredJson(await blobs.get(key).catch(() => null));
      if (!parsed || typeof parsed !== "object" || typeof parsed.number !== "string") continue;
      const pub = publicCard(parsed);
      if (pub && pub.active) cards.push(pub);
    }
    cards.sort((a, b) => (Number(a.confirmedAt) || 0) - (Number(b.confirmedAt) || 0));
    const total = cards.length;
    const capped = cards.slice(-300);
    return json({ total, cards: capped });
  }

  async function handleCardPseudoPost(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const secret = await cookieSecret(blobs);
    const identity = await readVerifiedIdentity(request, blobs, secret);
    if (!identity) {
      throw new HttpError(403, "Identité vérifiée requise pour modifier votre carte.");
    }
    const body = await readJson(request);
    const pseudo = normalizePseudo(body.pseudo);
    const currentNow = now();
    const card = await ensureCardForHash(blobs, identity.emailHash, currentNow);
    if (!card) {
      throw new HttpError(404, "Aucune carte de soutien n'est associée à cette identité.");
    }
    const next = {
      number: card.number,
      pseudo,
      confirmedAt: card.confirmedAt,
      updatedAt: currentNow,
      active: true,
    };
    await writeCard(blobs, identity.emailHash, next);
    return json({ ok: true, card: publicCard(next) });
  }

  async function handleCardRecoverPost(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "email", clientIp(request, context), RATE_LIMITS.email);
    const body = await readJson(request);
    const email = normalizeEmail(body.email);
    const hash = emailHash(email);
    const currentNow = now();
    const message =
      "Si un soutien existe pour cette adresse, un e-mail de récupération vient d'être envoyé.";
    const response = { ok: true, message };

    const existingCard = await readCard(blobs, hash);
    if (!existingCard) {
      const official = await readLatestOfficialForHash(blobs, hash);
      if (!official) return json(response);
    }

    const throttleKey = `${RECOVER_THROTTLE_PREFIX}${hash}`;
    const last = Number(await blobs.get(throttleKey).catch(() => null)) || 0;
    if (last && currentNow - last < EMAIL_COOLDOWN_MS) return json(response);

    const token = randomBytes(24).toString("hex");
    const exp = currentNow + PENDING_TTL_MS;
    const key = `${CARD_RECOVER_PREFIX}${sha256Hex(token)}`;
    await blobs.set(
      key,
      JSON.stringify({ emailHash: hash, exp, createdAt: currentNow }),
    );
    try {
      await sendCardRecovery(request, blobs, { to: email, token, exp, currentNow });
      await blobs.set(throttleKey, String(currentNow)).catch(() => {});
      if (localPreview) response.localRecoverUrl = `/soutenir?recuperation=${token}`;
    } catch (error) {
      await blobs.delete(key).catch(() => {});
      // Réponse volontairement identique pour toutes les adresses.
      logError("[api] Envoi de récupération impossible");
    }
    return json(response);
  }

  async function handleCardRecoverConfirm(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const body = await readJson(request);
    const token = requireToken(body.token);
    const key = `${CARD_RECOVER_PREFIX}${sha256Hex(token)}`;
    const raw = await blobs.get(key).catch(() => null);
    if (raw === null || raw === undefined) {
      throw new HttpError(
        410,
        "Ce lien de récupération a déjà été utilisé ou n'est plus valide.",
        {},
        { code: "used" },
      );
    }
    const pending = parseStoredJson(raw);
    if (
      !pending ||
      typeof pending !== "object" ||
      typeof pending.emailHash !== "string" ||
      !EMAIL_HASH_RE.test(pending.emailHash) ||
      typeof pending.exp !== "number" ||
      !Number.isFinite(pending.exp)
    ) {
      await blobs.delete(key).catch(() => {});
      throw new HttpError(
        400,
        "Ce lien de récupération est invalide.",
        {},
        { code: "invalid" },
      );
    }
    const currentNow = now();
    if (pending.exp < currentNow) {
      await blobs.delete(key).catch(() => {});
      throw new HttpError(
        410,
        "Ce lien de récupération a expiré (validité 30 minutes). Demandez un nouveau lien depuis le site.",
        {},
        { code: "expired" },
      );
    }
    await blobs.delete(key).catch(() => {});
    const card = await ensureCardForHash(blobs, pending.emailHash, currentNow);
    if (!card) {
      throw new HttpError(
        410,
        "Ce lien de récupération n'est plus valide.",
        {},
        { code: "used" },
      );
    }
    const secret = await cookieSecret(blobs);
    const cookie = verifiedCookieHeader(request, secret, pending.emailHash, null);
    return json({ ok: true, card: publicCard(card) }, 200, { "set-cookie": cookie });
  }

  /* ---------- handlers identité ---------- */

  async function handleIdentityRequest(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "email", clientIp(request, context), RATE_LIMITS.email);
    const body = await readJson(request);
    const email = normalizeEmail(body.email);
    const hash = emailHash(email);
    const currentNow = now();
    await assertEmailCooldown(
      blobs,
      `${IDENTITY_THROTTLE_PREFIX}${hash}`,
      currentNow,
      "Un e-mail de vérification",
    );

    const token = randomBytes(24).toString("hex");
    const exp = currentNow + PENDING_TTL_MS;
    const key = `${PENDING_ACTION_PREFIX}${sha256Hex(token)}`;
    await blobs.set(
      key,
      JSON.stringify({
        kind: "identity",
        emailHash: hash,
        email,
        exp,
        createdAt: currentNow,
      }),
    );
    try {
      await sendIdentityVerification(request, blobs, {
        to: email,
        token,
        exp,
        currentNow,
        idea: false,
      });
      await blobs.set(`${IDENTITY_THROTTLE_PREFIX}${hash}`, String(currentNow)).catch(() => {});
    } catch (error) {
      await blobs.delete(key).catch(() => {});
      throw error;
    }

    const response = {
      ok: true,
      sent: true,
      email,
      expiresAt: exp,
      message: localPreview
        ? "Aperçu local : aucun e-mail réel n'est envoyé. Ouvrez le lien de vérification pour confirmer votre identité."
        : "Un e-mail de vérification vous a été envoyé. Ouvrez-le et cliquez sur le lien pour confirmer votre identité.",
    };
    if (localPreview) response.localVerifyUrl = `/soutenir?verification=${token}`;
    return json(response);
  }

  function validPendingAction(pending) {
    return (
      pending &&
      typeof pending === "object" &&
      typeof pending.emailHash === "string" &&
      EMAIL_HASH_RE.test(pending.emailHash) &&
      typeof pending.email === "string" &&
      pending.email.length <= 254 &&
      EMAIL_RE.test(pending.email) &&
      emailHash(pending.email) === pending.emailHash &&
      typeof pending.exp === "number" &&
      Number.isFinite(pending.exp) &&
      (pending.kind === "identity" || pending.kind === "idea")
    );
  }

  async function handleIdentityConfirm(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const body = await readJson(request);
    const token = requireToken(body.token);
    const key = `${PENDING_ACTION_PREFIX}${sha256Hex(token)}`;
    const raw = await blobs.get(key).catch(() => null);
    if (raw === null || raw === undefined) {
      throw new HttpError(
        410,
        "Ce lien de vérification a déjà été utilisé ou n'est plus valide.",
        {},
        { code: "used" },
      );
    }
    const pending = parseStoredJson(raw);
    if (!validPendingAction(pending)) {
      await blobs.delete(key).catch(() => {});
      throw new HttpError(
        400,
        "Ce lien de vérification est invalide.",
        {},
        { code: "invalid" },
      );
    }
    let ideaData = null;
    if (pending.kind === "idea") {
      try {
        const rawIdea = pending.idea;
        if (!rawIdea || typeof rawIdea !== "object") throw new Error("invalid");
        ideaData = {
          title: normalizeIdeaTitle(rawIdea.title),
          body: normalizeIdeaBody(rawIdea.body),
          pseudo: normalizePseudo(rawIdea.pseudo),
        };
      } catch {
        await blobs.delete(key).catch(() => {});
        throw new HttpError(
          400,
          "Ce lien de vérification est invalide.",
          {},
          { code: "invalid" },
        );
      }
    }
    const currentNow = now();
    if (pending.exp < currentNow) {
      await blobs.delete(key).catch(() => {});
      throw new HttpError(
        410,
        "Ce lien de vérification a expiré (validité 30 minutes). Demandez un nouveau lien depuis le site.",
        {},
        { code: "expired" },
      );
    }
    await blobs.delete(key).catch(() => {});

    let ideaSubmitted = false;
    if (ideaData) {
      await assertIdeaQuota(blobs, pending.emailHash, currentNow);
      await createIdea(blobs, { ...ideaData, currentNow });
      await recordIdeaQuota(blobs, pending.emailHash, currentNow);
      ideaSubmitted = true;
    }
    const secret = await cookieSecret(blobs);
    const cookie = verifiedCookieHeader(request, secret, pending.emailHash, pending.email);
    return json({ ok: true, ideaSubmitted }, 200, { "set-cookie": cookie });
  }

  /* ---------- vérification Google (OAuth 2.0 / OpenID Connect) ---------- */

  /**
   * Configuration Google lue à chaque requête. Tout est inactif tant que
   * GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_SECRET manque : aucune route publique
   * ne divulgue de secret, et le bouton front n'apparaît que si `googleAuth`.
   */
  function googleAuthConfig() {
    const controlRe = /[\u0000-\u001F\u007F]/;
    const rawClientId =
      typeof env.GOOGLE_CLIENT_ID === "string" ? env.GOOGLE_CLIENT_ID : "";
    const rawClientSecret =
      typeof env.GOOGLE_CLIENT_SECRET === "string" ? env.GOOGLE_CLIENT_SECRET : "";
    if (controlRe.test(rawClientId) || controlRe.test(rawClientSecret)) return null;
    const clientId = rawClientId.trim();
    const clientSecret = rawClientSecret.trim();
    if (!clientId || !clientSecret) return null;
    if (clientId.length > 512 || clientSecret.length > 512) return null;
    const rawRedirect =
      typeof env.GOOGLE_REDIRECT_URI === "string" ? env.GOOGLE_REDIRECT_URI : "";
    if (controlRe.test(rawRedirect)) return null;
    const redirectUri = rawRedirect.trim() || GOOGLE_DEFAULT_REDIRECT_URI;
    try {
      const parsed = new URL(redirectUri);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    } catch {
      return null;
    }
    return { clientId, clientSecret, redirectUri };
  }

  async function handleGoogleStatus(request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    return json({ googleAuth: Boolean(googleAuthConfig()) });
  }

  async function handleGoogleStart(url, request, context) {
    const config = googleAuthConfig();
    if (!config) {
      throw new HttpError(
        503,
        "La vérification avec Google n'est pas configurée sur ce site.",
        {},
        { code: "google_unavailable" },
      );
    }
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "google", clientIp(request, context), GOOGLE_RATE_LIMITS);
    const nextRaw = url.searchParams.get("next");
    const next = nextRaw === null || nextRaw === "" ? "vote" : nextRaw.trim();
    if (next !== "vote" && next !== "idea") {
      throw new HttpError(400, "Action de vérification invalide.");
    }

    const state = randomBytes(24).toString("hex");
    const currentNow = now();
    const exp = currentNow + GOOGLE_OAUTH_TTL_MS;
    await blobs.set(
      `${GOOGLE_OAUTH_PREFIX}${sha256Hex(state)}`,
      JSON.stringify({ next, exp, createdAt: currentNow }),
    );

    const target = new URL(GOOGLE_AUTH_ENDPOINT);
    target.searchParams.set("client_id", config.clientId);
    target.searchParams.set("redirect_uri", config.redirectUri);
    target.searchParams.set("response_type", "code");
    target.searchParams.set("scope", "openid email profile");
    target.searchParams.set("state", state);
    target.searchParams.set("prompt", "select_account");
    const cookie = makeCookie(
      request,
      OAUTH_STATE_COOKIE,
      state,
      GOOGLE_OAUTH_TTL_MS / 1000,
    );
    return redirect(target.toString(), [cookie]);
  }

  async function handleGoogleCallback(url, request, context) {
    const config = googleAuthConfig();
    if (!config) {
      throw new HttpError(
        503,
        "La vérification avec Google n'est pas configurée sur ce site.",
        {},
        { code: "google_unavailable" },
      );
    }
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "google", clientIp(request, context), GOOGLE_RATE_LIMITS);

    const clearStateCookie = () => makeCookie(request, OAUTH_STATE_COOKIE, "", 0);
    const fail = (reason) =>
      redirect(`/carte?google=error&reason=${encodeURIComponent(reason)}`, [
        clearStateCookie(),
      ]);

    const state = (url.searchParams.get("state") || "").trim();
    const cookies = parseCookies(request.headers.get("cookie") || "");
    const cookieState = cookies[OAUTH_STATE_COOKIE] || "";
    if (
      !GOOGLE_STATE_RE.test(state) ||
      !GOOGLE_STATE_RE.test(cookieState) ||
      !safeEqual(state, cookieState)
    ) {
      return fail("state");
    }

    const stateKey = `${GOOGLE_OAUTH_PREFIX}${sha256Hex(state)}`;
    const rawRecord = await blobs.get(stateKey).catch(() => null);
    if (rawRecord === null || rawRecord === undefined) {
      return fail("state");
    }
    const record = parseStoredJson(rawRecord);
    if (
      !record ||
      typeof record !== "object" ||
      (record.next !== "vote" && record.next !== "idea") ||
      typeof record.exp !== "number" ||
      !Number.isFinite(record.exp)
    ) {
      await blobs.delete(stateKey).catch(() => {});
      return fail("state");
    }
    const currentNow = now();
    if (record.exp < currentNow) {
      await blobs.delete(stateKey).catch(() => {});
      return fail("state");
    }
    // Usage unique : le state est consommé avant tout appel à Google.
    await blobs.delete(stateKey).catch(() => {});

    const providerError = url.searchParams.get("error");
    if (providerError) {
      return fail(providerError === "access_denied" ? "denied" : "exchange");
    }
    const code = (url.searchParams.get("code") || "").trim();
    if (!code || code.length > 2048 || !/^[\x21-\x7e]+$/.test(code)) {
      return fail("invalid");
    }

    let tokenPayload;
    try {
      const body = new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9_000);
      let response;
      try {
        response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            accept: "application/json",
          },
          body: body.toString(),
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!response || !response.ok) {
        logError(
          "[api] Google a refusé l'échange de code",
          response ? response.status : "sans réponse",
        );
        return fail("exchange");
      }
      tokenPayload = await response.json().catch(() => null);
    } catch (error) {
      logError(
        "[api] Google injoignable (échange de code)",
        error && error.name ? error.name : "erreur",
      );
      return fail("exchange");
    }
    const accessToken =
      tokenPayload && typeof tokenPayload.access_token === "string"
        ? tokenPayload.access_token.trim()
        : "";
    if (!accessToken) {
      logError("[api] Réponse Google sans jeton d'accès");
      return fail("exchange");
    }

    let userinfo;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9_000);
      let response;
      try {
        response = await fetchImpl(GOOGLE_USERINFO_ENDPOINT, {
          method: "GET",
          signal: controller.signal,
          headers: {
            authorization: `Bearer ${accessToken}`,
            accept: "application/json",
          },
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!response || !response.ok) {
        logError(
          "[api] Google a refusé le profil",
          response ? response.status : "sans réponse",
        );
        return fail("exchange");
      }
      userinfo = await response.json().catch(() => null);
    } catch (error) {
      logError(
        "[api] Google injoignable (profil)",
        error && error.name ? error.name : "erreur",
      );
      return fail("exchange");
    }

    if (!userinfo || typeof userinfo !== "object" || userinfo.email_verified !== true) {
      return fail("unverified");
    }
    let email;
    try {
      email = normalizeEmail(userinfo.email);
    } catch {
      return fail("unverified");
    }

    const secret = await cookieSecret(blobs);
    const hash = emailHash(email);
    const verifiedCookie = verifiedCookieHeader(request, secret, hash, email);
    return redirect("/carte?google=ok", [clearStateCookie(), verifiedCookie]);
  }

  /* ---------- idées ---------- */

  async function newIdeaId(blobs) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const id = randomBytes(12).toString("base64url");
      const existing = await blobs.get(`${IDEA_KEY_PREFIX}${id}`).catch(() => null);
      if (!existing) return id;
    }
    return randomBytes(16).toString("base64url");
  }

  async function assertIdeaQuota(blobs, emailHashValue, currentNow) {
    const prefix = `${IDEA_QUOTA_PREFIX}${emailHashValue}/`;
    const keys = await listKeys(blobs, prefix);
    const recent = [];
    for (const key of keys) {
      const rest = key.slice(prefix.length);
      const stamp = Number(rest.split("-")[0]);
      if (!Number.isFinite(stamp) || currentNow - stamp >= IDEA_QUOTA_WINDOW_MS) {
        await blobs.delete(key).catch(() => {});
        continue;
      }
      recent.push(stamp);
    }
    if (recent.length >= 1) {
      const oldest = Math.min(...recent);
      const retrySeconds = Math.max(
        1,
        Math.ceil((oldest + IDEA_QUOTA_WINDOW_MS - currentNow) / 1000),
      );
      throw new HttpError(
        429,
        "Vous avez déjà proposé une idée ces dernières 24 heures. Vous pourrez en proposer une nouvelle plus tard.",
        { "retry-after": String(retrySeconds) },
        { code: "idea_quota" },
      );
    }
  }

  async function recordIdeaQuota(blobs, emailHashValue, currentNow) {
    const key = `${IDEA_QUOTA_PREFIX}${emailHashValue}/${String(currentNow).padStart(13, "0")}-${randomBytes(3).toString("hex")}`;
    await blobs.set(key, "1");
  }

  async function createIdea(blobs, { title, body, pseudo, currentNow }) {
    const id = await newIdeaId(blobs);
    const idea = {
      id,
      title,
      body,
      pseudo: pseudo ?? null,
      status: "a_letude",
      moderation: "pending",
      published: false,
      createdAt: currentNow,
      updatedAt: currentNow,
      publishedAt: null,
      officialResponse: null,
    };
    await blobs.set(`${IDEA_KEY_PREFIX}${id}`, JSON.stringify(idea));
    return idea;
  }

  function normalizeOfficialResponse(value) {
    if (!value || typeof value !== "object") return null;
    if (typeof value.text !== "string" || !value.text) return null;
    return {
      text: value.text,
      at: typeof value.at === "number" ? value.at : null,
    };
  }

  function ideaIsPublic(idea) {
    return Boolean(
      idea && typeof idea === "object" && idea.published === true && idea.moderation !== "refused",
    );
  }

  async function readAllIdeas(blobs) {
    const keys = await listKeys(blobs, IDEA_KEY_PREFIX);
    const ideas = [];
    for (const key of keys) {
      const parsed = parseStoredJson(await blobs.get(key).catch(() => null));
      if (!parsed || typeof parsed !== "object" || typeof parsed.id !== "string") continue;
      if (`${IDEA_KEY_PREFIX}${parsed.id}` !== key) continue;
      ideas.push(parsed);
    }
    return ideas;
  }

  async function supportCountsMap(blobs) {
    const counts = new Map();
    for await (const page of blobs.list({ prefix: IDEA_SUPPORT_PREFIX, paginate: true })) {
      for (const blob of page.blobs || []) {
        const rest = blob.key.slice(IDEA_SUPPORT_PREFIX.length);
        const slash = rest.indexOf("/");
        if (slash < 0) continue;
        const id = rest.slice(0, slash);
        const hash = rest.slice(slash + 1);
        if (!hash) continue;
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return counts;
  }

  async function handleIdeasGet(url, request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    const statut = (url.searchParams.get("statut") || "").trim();
    if (statut && !STATUSES.includes(statut)) {
      throw new HttpError(400, "Statut inconnu.");
    }
    const triRaw = (url.searchParams.get("tri") || "recent").trim() || "recent";
    if (triRaw !== "recent" && triRaw !== "soutenues") {
      throw new HttpError(400, "Tri invalide.");
    }
    const pageRaw = url.searchParams.get("page");
    let page = 1;
    if (pageRaw !== null && pageRaw !== "") {
      if (!/^\d+$/.test(pageRaw) || Number(pageRaw) < 1 || !Number.isSafeInteger(Number(pageRaw))) {
        throw new HttpError(400, "Page invalide.");
      }
      page = Number(pageRaw);
    }

    const secret = await cookieSecret(blobs);
    const identity = await readVerifiedIdentity(request, blobs, secret);
    const all = await readAllIdeas(blobs);
    const counts = await supportCountsMap(blobs);
    const mySupports = new Set();
    if (identity) {
      for (const idea of all) {
        if (!ideaIsPublic(idea)) continue;
        const has = await blobs
          .get(`${IDEA_SUPPORT_PREFIX}${idea.id}/${identity.emailHash}`)
          .catch(() => null);
        if (has !== null && has !== undefined) mySupports.add(idea.id);
      }
    }

    let ideas = all
      .filter((idea) => ideaIsPublic(idea))
      .filter((idea) => (statut ? idea.status === statut : true))
      .map((idea) => ({
        id: idea.id,
        title: typeof idea.title === "string" ? idea.title : "",
        body: typeof idea.body === "string" ? idea.body : "",
        pseudo: typeof idea.pseudo === "string" && idea.pseudo ? idea.pseudo : null,
        status: idea.status,
        publishedAt: typeof idea.publishedAt === "number" ? idea.publishedAt : null,
        createdAt: typeof idea.createdAt === "number" ? idea.createdAt : null,
        supportCount: counts.get(idea.id) || 0,
        supportedByMe: mySupports.has(idea.id),
        officialResponse: normalizeOfficialResponse(idea.officialResponse),
      }));

    const recency = (idea) => idea.publishedAt ?? idea.createdAt ?? 0;
    if (triRaw === "soutenues") {
      ideas.sort(
        (a, b) =>
          b.supportCount - a.supportCount ||
          recency(b) - recency(a) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    } else {
      ideas.sort(
        (a, b) =>
          recency(b) - recency(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    }

    const pageSize = 30;
    const total = ideas.length;
    const start = (page - 1) * pageSize;
    const slice = ideas.slice(start, start + pageSize);
    return json({
      ideas: slice,
      total,
      page,
      pageSize,
      hasMore: start + slice.length < total,
    });
  }

  async function handleIdeasPost(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    const ip = clientIp(request, context);
    await consumeRateLimit(blobs, "write", ip, RATE_LIMITS.write);
    const body = await readJson(request, 8192);
    const title = normalizeIdeaTitle(body.title);
    const ideaBody = normalizeIdeaBody(body.body);
    const pseudo = normalizePseudo(body.pseudo);
    const secret = await cookieSecret(blobs);
    const identity = await readVerifiedIdentity(request, blobs, secret);
    const currentNow = now();

    if (identity) {
      await assertIdeaQuota(blobs, identity.emailHash, currentNow);
      await createIdea(blobs, { title, body: ideaBody, pseudo, currentNow });
      await recordIdeaQuota(blobs, identity.emailHash, currentNow);
      return json({
        ok: true,
        submitted: true,
        pendingModeration: true,
        message:
          "Votre idée a été envoyée à la modération. Elle ne sera publiée qu'après relecture.",
      });
    }

    if (typeof body.email !== "string" || !body.email.trim()) {
      throw new HttpError(
        400,
        "Une adresse e-mail est requise pour vérifier votre identité avant l'envoi.",
      );
    }
    const email = normalizeEmail(body.email);
    await consumeRateLimit(blobs, "email", ip, RATE_LIMITS.email);
    const hash = emailHash(email);
    await assertIdeaQuota(blobs, hash, currentNow);
    await assertEmailCooldown(
      blobs,
      `${IDENTITY_THROTTLE_PREFIX}${hash}`,
      currentNow,
      "Un e-mail de vérification",
    );

    const token = randomBytes(24).toString("hex");
    const exp = currentNow + PENDING_TTL_MS;
    const key = `${PENDING_ACTION_PREFIX}${sha256Hex(token)}`;
    await blobs.set(
      key,
      JSON.stringify({
        kind: "idea",
        emailHash: hash,
        email,
        exp,
        createdAt: currentNow,
        idea: { title, body: ideaBody, pseudo },
      }),
    );
    try {
      await sendIdentityVerification(request, blobs, {
        to: email,
        token,
        exp,
        currentNow,
        idea: true,
      });
      await blobs.set(`${IDENTITY_THROTTLE_PREFIX}${hash}`, String(currentNow)).catch(() => {});
    } catch (error) {
      await blobs.delete(key).catch(() => {});
      throw error;
    }

    const response = {
      ok: true,
      verificationRequired: true,
      message: localPreview
        ? "Aperçu local : aucun e-mail réel n'est envoyé. Ouvrez le lien de vérification pour confirmer votre adresse et envoyer votre idée."
        : "Un e-mail de vérification vous a été envoyé. Ouvrez-le pour confirmer votre adresse et envoyer votre idée à la modération.",
    };
    if (localPreview) response.localVerifyUrl = `/soutenir?verification=${token}`;
    return json(response);
  }

  async function handleIdeaSupportPost(request, context, ideaId) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const secret = await cookieSecret(blobs);
    const identity = await readVerifiedIdentity(request, blobs, secret);
    if (!identity) {
      throw new HttpError(403, "Identité vérifiée requise pour soutenir une idée.");
    }
    const body = await readJson(request);
    if (typeof body.support !== "boolean") {
      throw new HttpError(400, "Le champ support doit être un booléen.");
    }
    const idea = parseStoredJson(
      await blobs.get(`${IDEA_KEY_PREFIX}${ideaId}`).catch(() => null),
    );
    if (!ideaIsPublic(idea)) throw new HttpError(404, "Idée introuvable.");
    const key = `${IDEA_SUPPORT_PREFIX}${ideaId}/${identity.emailHash}`;
    if (body.support) {
      await blobs.set(key, "1");
    } else {
      await blobs.delete(key).catch(() => {});
    }
    const supportCount = await countPrefix(blobs, `${IDEA_SUPPORT_PREFIX}${ideaId}/`);
    return json({ ok: true, supported: body.support, supportCount });
  }

  /* ---------- administration des idées ---------- */

  function adminAuthorized(request) {
    const expected =
      typeof env.ADMIN_MODERATION_TOKEN === "string"
        ? env.ADMIN_MODERATION_TOKEN.trim()
        : "";
    if (!expected) return false;
    const header = (request.headers.get("authorization") || "").trim();
    const match = /^Bearer\s+(\S+)$/.exec(header);
    if (!match) return false;
    const provided = match[1];
    const expectedDigest = createHash("sha256").update(expected).digest();
    const providedDigest = createHash("sha256").update(provided).digest();
    return timingSafeEqual(expectedDigest, providedDigest);
  }

  async function requireAdmin(request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "admin", clientIp(request, context), RATE_LIMITS.admin);
    if (!adminAuthorized(request)) throw new HttpError(401, "Non autorisé.");
    return blobs;
  }

  function adminIdeaView(idea, supportCount) {
    return {
      id: idea.id,
      title: typeof idea.title === "string" ? idea.title : "",
      body: typeof idea.body === "string" ? idea.body : "",
      pseudo: typeof idea.pseudo === "string" && idea.pseudo ? idea.pseudo : null,
      status: idea.status,
      published: idea.published === true,
      moderation: idea.moderation || "pending",
      createdAt: typeof idea.createdAt === "number" ? idea.createdAt : null,
      updatedAt: typeof idea.updatedAt === "number" ? idea.updatedAt : null,
      publishedAt: typeof idea.publishedAt === "number" ? idea.publishedAt : null,
      supportCount,
      officialResponse: normalizeOfficialResponse(idea.officialResponse),
    };
  }

  async function handleAdminIdeasGet(url, request, context) {
    const blobs = await requireAdmin(request, context);
    const etatRaw = (url.searchParams.get("etat") || "toutes").trim() || "toutes";
    if (etatRaw !== "en_attente" && etatRaw !== "publiees" && etatRaw !== "toutes") {
      throw new HttpError(400, "Filtre inconnu.");
    }
    const all = await readAllIdeas(blobs);
    const filtered = all.filter((idea) => {
      if (etatRaw === "en_attente") {
        return idea.published !== true && idea.moderation !== "refused";
      }
      if (etatRaw === "publiees") {
        return idea.published === true && idea.moderation !== "refused";
      }
      return true;
    });
    filtered.sort(
      (a, b) =>
        (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    const counts = await supportCountsMap(blobs);
    return json({
      ideas: filtered.map((idea) => adminIdeaView(idea, counts.get(idea.id) || 0)),
    });
  }

  async function handleAdminIdeaPost(request, context, ideaId) {
    const blobs = await requireAdmin(request, context);
    assertSameSite(request);
    const body = await readJson(request, 8192);
    const action = body.action;
    const allowed = ["publier", "refuser", "modifier", "statut", "reponse", "depublier"];
    if (typeof action !== "string" || !allowed.includes(action)) {
      throw new HttpError(400, "Action inconnue.");
    }
    const key = `${IDEA_KEY_PREFIX}${ideaId}`;
    const idea = parseStoredJson(await blobs.get(key).catch(() => null));
    if (!idea || typeof idea !== "object" || idea.id !== ideaId) {
      throw new HttpError(404, "Idée introuvable.");
    }
    const currentNow = now();
    const next = { ...idea };

    if (action === "publier") {
      next.published = true;
      next.moderation = "published";
      next.publishedAt =
        idea.published === true && typeof idea.publishedAt === "number"
          ? idea.publishedAt
          : currentNow;
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) throw new HttpError(400, "Statut invalide.");
        next.status = body.status;
      } else if (!STATUSES.includes(next.status)) {
        next.status = "a_letude";
      } else if (idea.published !== true) {
        next.status = next.status || "a_letude";
      }
    } else if (action === "refuser") {
      next.moderation = "refused";
      next.published = false;
    } else if (action === "modifier") {
      let changed = false;
      if (Object.prototype.hasOwnProperty.call(body, "title")) {
        next.title = normalizeIdeaTitle(body.title);
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(body, "body")) {
        next.body = normalizeIdeaBody(body.body);
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(body, "pseudo")) {
        next.pseudo = normalizePseudo(body.pseudo);
        changed = true;
      }
      if (!changed) throw new HttpError(400, "Aucune modification fournie.");
    } else if (action === "statut") {
      if (!STATUSES.includes(body.status)) throw new HttpError(400, "Statut invalide.");
      next.status = body.status;
    } else if (action === "reponse") {
      if (typeof body.text !== "string") {
        throw new HttpError(400, "Le texte de la réponse officielle est invalide.");
      }
      const text = normalizeResponseText(body.text);
      next.officialResponse = text ? { text, at: currentNow } : null;
    } else if (action === "depublier") {
      next.published = false;
    }

    next.updatedAt = currentNow;
    await blobs.set(key, JSON.stringify(next));
    const auditKey = `${AUDIT_ADMIN_PREFIX}${String(currentNow).padStart(13, "0")}-${randomBytes(4).toString("hex")}`;
    await blobs
      .set(auditKey, JSON.stringify({ action, ideaId, at: currentNow }))
      .catch(() => {});

    const supportCount = await countPrefix(blobs, `${IDEA_SUPPORT_PREFIX}${ideaId}/`);
    return json({ ok: true, idea: adminIdeaView(next, supportCount) });
  }

  /* ---------- comptes legacy et parrainage (conservés) ---------- */

  async function handleAccountRegister(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const body = await readJson(request);
    const email = normalizeEmail(body.email);
    const password = validPassword(body.password);
    const hash = emailHash(email);
    const existing = await readAccount(blobs, hash);
    if (existing) {
      throw new HttpError(
        409,
        "Un compte existe déjà avec cette adresse e-mail. Connectez-vous.",
      );
    }
    const salt = randomBytes(16).toString("hex");
    const passwordHash = hashPassword(password, salt);
    await blobs.set(
      `${ACCOUNT_KEY_PREFIX}${hash}`,
      JSON.stringify({ email, salt, passwordHash, createdAt: now() }),
    );
    const secret = await cookieSecret(blobs);
    const exp = now() + COOKIE_MAX_AGE * 1000;
    const value = encodeSignedCookie({ e: hash, x: exp }, secret, "miles-account");
    const cookie = makeCookie(request, ACCOUNT_COOKIE, value, COOKIE_MAX_AGE);
    return json({ ok: true, email }, 200, { "set-cookie": cookie });
  }

  async function handleAccountLogin(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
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
    const exp = now() + COOKIE_MAX_AGE * 1000;
    const value = encodeSignedCookie({ e: hash, x: exp }, secret, "miles-account");
    const cookie = makeCookie(request, ACCOUNT_COOKIE, value, COOKIE_MAX_AGE);
    return json({ ok: true, email: account.email }, 200, { "set-cookie": cookie });
  }

  async function handleAccountLogout(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const cookie = makeCookie(request, ACCOUNT_COOKIE, "", 0);
    return json({ ok: true }, 200, { "set-cookie": cookie });
  }

  async function handleAccountMe(request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    const secret = await cookieSecret(blobs);
    const account = await readAccountIdentity(request, blobs, secret);
    return json({ account: account ? { email: account.email } : null });
  }

  async function handleReferral(request, context) {
    assertSameSite(request);
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "write", clientIp(request, context), RATE_LIMITS.write);
    const body = await readJson(request);
    const code = validCode(body.code);
    const visitor = validVisitor(body.visitor);
    await blobs.set(`${VISIT_KEY_PREFIX}${code}/${visitor}`, "1");
    const visits = await countMatching(blobs, `${VISIT_KEY_PREFIX}${code}/`, VISITOR_RE);
    return json({ ok: true, visits });
  }

  async function handleContest(url, request, context) {
    const blobs = getBlobs();
    await consumeRateLimit(blobs, "read", clientIp(request, context), RATE_LIMITS.read);
    const code = validCode(url.searchParams.get("code") || "");
    const visits = await countMatching(blobs, `${VISIT_KEY_PREFIX}${code}/`, VISITOR_RE);
    return json({ visits });
  }

  /* ---------- routeur ---------- */

  async function handle(request, context) {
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
        if (method === "GET") {
          const token = url.searchParams.get("token") || "";
          return redirect(`/soutenir?confirmation=${encodeURIComponent(token)}`);
        }
        if (method === "POST") return await handleVoteConfirm(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
      }

      if (path === "/api/card") {
        if (method === "GET") return await handleCardGet(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
      }

      if (path === "/api/cards") {
        if (method === "GET") return await handleCardsGet(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
      }

      if (path === "/api/card/pseudo") {
        if (method === "POST") return await handleCardPseudoPost(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/card/recover") {
        if (method === "POST") return await handleCardRecoverPost(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/card/recover/confirm") {
        if (method === "POST") return await handleCardRecoverConfirm(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/identity/request") {
        if (method === "POST") return await handleIdentityRequest(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/identity/confirm") {
        if (method === "POST") return await handleIdentityConfirm(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/auth/google/status") {
        if (method === "GET") return await handleGoogleStatus(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
      }

      if (path === "/api/auth/google/start") {
        if (method === "GET") return await handleGoogleStart(url, request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
      }

      if (path === "/api/auth/google/callback") {
        if (method === "GET") return await handleGoogleCallback(url, request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
      }

      if (path === "/api/ideas") {
        if (method === "GET") return await handleIdeasGet(url, request, context);
        if (method === "POST") return await handleIdeasPost(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
      }

      const supportMatch = /^\/api\/ideas\/([^/]+)\/support$/.exec(path);
      if (supportMatch) {
        let ideaId;
        try {
          ideaId = decodeURIComponent(supportMatch[1]);
        } catch {
          ideaId = "";
        }
        if (method === "POST") {
          if (!IDEA_ID_RE.test(ideaId)) throw new HttpError(404, "Idée introuvable.");
          return await handleIdeaSupportPost(request, context, ideaId);
        }
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/admin/ideas") {
        if (method === "GET") return await handleAdminIdeasGet(url, request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
      }

      const adminMatch = /^\/api\/admin\/ideas\/([^/]+)$/.exec(path);
      if (adminMatch) {
        if (method === "POST") {
          let ideaId;
          try {
            ideaId = decodeURIComponent(adminMatch[1]);
          } catch {
            ideaId = "";
          }
          if (!IDEA_ID_RE.test(ideaId)) throw new HttpError(404, "Idée introuvable.");
          return await handleAdminIdeaPost(request, context, ideaId);
        }
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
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
        if (method === "POST") return await handleAccountLogout(request, context);
        throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
      }

      if (path === "/api/account/me") {
        if (method === "GET") return await handleAccountMe(request, context);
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
        const body = { error: error.message };
        if (error.code) body.code = error.code;
        return json(body, error.status, error.headers);
      }
      logError("[api] erreur inattendue", error && error.name ? error.name : "erreur");
      return json(
        { error: "Service momentanément indisponible. Réessayez dans un instant." },
        503,
      );
    }
  }

  return { handle };
}

export const __internal = {
  STORE_NAME,
  CARD_ALPHABET,
  STATUSES,
  deriveCardNumber,
  normalizePseudo,
};
