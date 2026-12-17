/**
 * Préversion Freebuff Sites (Cloudflare Worker + D1) du site Miles Companion.
 *
 * - Sert le build statique `dist/` et renvoie `index.html` pour les routes de
 *   l'application (`/connexion`, `/presentation`…) ;
 * - Reprend les contrats de `netlify/functions/api.mjs` :
 *     GET/POST /api/vote, POST /api/ref, GET /api/contest ;
 *   pour le vote, le Worker remet à chaque navigateur un identifiant
 *   aléatoire signé (cookie HttpOnly) : un seul vote par navigateur, modifiable
 *   (changer d'avis, ou retirer son vote avec { "vote": "none" }), et les
 *   compteurs publics viennent tous de la table D1 `votes` (zéro au départ,
 *   aucun jeu de données de démonstration).
 * - Reçoit le formulaire de contact (`POST /__forms.html`, formulaire
 *   « contact ») et l'enregistre dans D1. Sur Netlify, c'est Netlify Forms
 *   qui joue ce rôle. Ici, si le secret `BREVO_API_KEY` est configuré, une
 *   notification part aussi par e-mail (Brevo) ; sinon le message reste
 *   simplement enregistré dans D1, rien n'est perdu.
 * - Compte les partages du site : GET/POST /api/share (table D1 `shares`).
 * - Liste les messages enregistrés pour les développeurs :
 *   `GET /api/contact/messages`, protégé par le secret `CONTACT_READ_KEY`
 *   (en-tête `Authorization: Bearer …`, voir docs/CONTACT_PREVERSION.md).
 * - Supprime tous les messages de contact (nettoyage des essais) :
 *   `DELETE /api/contact/messages`, même clé `CONTACT_READ_KEY` ;
 *   commande : `node scripts/delete-contact-messages.mjs`.
 * - Remet à zéro les compteurs publics (votes, partages, visites de
 *   parrainage, fenêtres de limitation) : `POST /api/admin/reset-counters`,
 *   même clé `CONTACT_READ_KEY` ; commande : `node scripts/reset-public-counters.mjs`.
 *
 * Secrets manipulés (fournis par la plateforme, jamais journalisés) :
 * `CONTACT_READ_KEY` (lecture des messages) et, en option, `BREVO_API_KEY`
 * (notification e-mail du formulaire) ; la base D1 est fournie par la plateforme.
 */

const SITE_ORIGIN = "https://miles-companion.netlify.app";
const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VOTER_COOKIE = "miles_voter";
const VOTER_COOKIE_MAX_AGE = 31_536_000;
const CODE_RE = /^[A-Z2-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NOT_LINKED =
  "Cette copie publique n'est reliée à aucune Miles Box. Le cockpit s'ouvre sur votre box, sur le réseau local.";
const DEFAULT_CONTACT_EMAIL = "contact.sellisphere@hotmail.com";

const RATE_LIMITS = {
  write: { minute: 30, hour: 300 },
  read: { minute: 120, hour: 1200 },
};
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self' https://*.ngrok-free.app https://*.ngrok-free.dev https://*.trycloudflare.com; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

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

let schemaReady = null;

function ensureSchema(env) {
  if (!env.DB) {
    return Promise.reject(new HttpError(503, "Base de données indisponible sur cette préversion."));
  }
  if (!schemaReady) {
    schemaReady = env.DB.batch([
      env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS votes (visitor TEXT PRIMARY KEY, choice TEXT NOT NULL, stamp INTEGER NOT NULL)",
      ),
      env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
      ),
      env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS visits (code TEXT NOT NULL, visitor TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (code, visitor))",
      ),
      env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS contact_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL, message TEXT NOT NULL, created_at INTEGER NOT NULL)",
      ),
      env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS shares (visitor TEXT PRIMARY KEY, created_at INTEGER NOT NULL)",
      ),
      env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS rate_events (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, ip_hash TEXT NOT NULL, minute_bucket INTEGER NOT NULL, hour_bucket INTEGER NOT NULL, created_at INTEGER NOT NULL)",
      ),
      env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_rate_window ON rate_events (scope, ip_hash, hour_bucket, minute_bucket)",
      ),
    ]).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

async function readJson(request) {
  const type = (request.headers.get("content-type") || "").toLowerCase();
  if (!type.includes("application/json")) {
    throw new HttpError(415, "Le corps de la requête doit être en JSON.");
  }
  const text = await request.text();
  if (text.length > 4096) throw new HttpError(413, "Requête trop volumineuse.");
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
  const own = new URL(request.url).origin;
  if (origin === own || origin === SITE_ORIGIN) return;
  throw new HttpError(403, "Origine non autorisée.");
}

function clientIp(request) {
  const direct = request.headers.get("cf-connecting-ip");
  if (direct) return direct.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

async function hashIp(ip) {
  const data = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

/** Limitation de débit : comptage minute + heure en une requête, puis enregistrement. */
async function consumeRateLimit(env, scope, ip, limits) {
  const now = Date.now();
  const minuteBucket = Math.floor(now / MINUTE_MS);
  const hourBucket = Math.floor(now / HOUR_MS);
  const ipHash = await hashIp(ip);
  const counts = await env.DB.prepare(
    "SELECT COALESCE(SUM(CASE WHEN minute_bucket = ? THEN 1 ELSE 0 END), 0) AS minute_count, COUNT(*) AS hour_count FROM rate_events WHERE scope = ? AND ip_hash = ? AND hour_bucket = ?",
  )
    .bind(minuteBucket, scope, ipHash, hourBucket)
    .first();
  const minuteCount = Number(counts?.minute_count) || 0;
  if (minuteCount >= limits.minute) {
    const retryAfter = Math.max(1, Math.ceil(((minuteBucket + 1) * MINUTE_MS - now) / 1000));
    throw new HttpError(429, "Trop de requêtes. Réessayez dans quelques secondes.", {
      "retry-after": String(retryAfter),
    });
  }
  const hourCount = Number(counts?.hour_count) || 0;
  if (hourCount >= limits.hour) {
    const retryAfter = Math.max(1, Math.ceil(((hourBucket + 1) * HOUR_MS - now) / 1000));
    throw new HttpError(429, "Trop de requêtes. Réessayez plus tard.", {
      "retry-after": String(retryAfter),
    });
  }
  await env.DB.prepare(
    "INSERT INTO rate_events (scope, ip_hash, minute_bucket, hour_bucket, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(scope, ipHash, minuteBucket, hourBucket, now)
    .run();

  // Nettoyage opportuniste des fenêtres anciennes (2 % des requêtes).
  if (Math.random() < 0.02) {
    await env.DB.prepare("DELETE FROM rate_events WHERE created_at < ?")
      .bind(now - 2 * HOUR_MS)
      .run()
      .catch(() => {});
  }
}

/* ---------- votes ---------- */

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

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

/** Secret de signature des cookies de vote : variable VOTE_SECRET ou clé aléatoire gardée dans D1. */
let voteSecretPromise = null;
async function voteSecret(env) {
  const fromEnv = typeof env.VOTE_SECRET === "string" ? env.VOTE_SECRET.trim() : "";
  if (fromEnv) return fromEnv;
  if (!voteSecretPromise) {
    voteSecretPromise = (async () => {
      const row = await env.DB.prepare("SELECT value FROM meta WHERE key = 'vote_secret'").first();
      if (row && typeof row.value === "string" && row.value.length >= 32) return row.value;
      const created = toHex(crypto.getRandomValues(new Uint8Array(32)));
      await env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('vote_secret', ?)")
        .bind(created)
        .run();
      const stored = await env.DB.prepare("SELECT value FROM meta WHERE key = 'vote_secret'").first();
      return stored && typeof stored.value === "string" && stored.value ? stored.value : created;
    })().catch((error) => {
      voteSecretPromise = null;
      throw error;
    });
  }
  return voteSecretPromise;
}

async function voterSignature(id, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`miles-voter:${id}`));
  return toHex(signature).slice(0, 32);
}

/** Identifiant de votant lu dans le cookie signé ; renvoie "" si absent ou falsifié. */
async function readVoter(request, env) {
  const raw = parseCookies(request.headers.get("cookie") || "")[VOTER_COOKIE] || "";
  const [id, signature] = raw.split(".");
  if (!id || !signature || !/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{32}$/.test(signature)) return "";
  const expected = await voterSignature(id, await voteSecret(env));
  return safeEqual(signature, expected) ? id : "";
}

async function issueVoterCookie(request, env) {
  const id = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const signature = await voterSignature(id, await voteSecret(env));
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const cookie = `${VOTER_COOKIE}=${id}.${signature}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${VOTER_COOKIE_MAX_AGE}${secure}`;
  return { id, cookie };
}

/**
 * Compteurs publics calculés directement depuis la table `votes` : totaux,
 * horodatages réels (premier vote, dernier vote, vote du visiteur) et derniers
 * votes horodatés. Aucune valeur n'est inventée côté page.
 */
async function computeVotes(env, voter) {
  const [totals, recent] = await env.DB.batch([
    env.DB.prepare(
      "SELECT COALESCE(SUM(CASE WHEN choice = 'up' THEN 1 ELSE 0 END), 0) AS up, COALESCE(SUM(CASE WHEN choice = 'down' THEN 1 ELSE 0 END), 0) AS down, MIN(stamp) AS firstVoteAt, MAX(stamp) AS lastVoteAt, (SELECT choice FROM votes WHERE visitor = ?) AS myVote, (SELECT stamp FROM votes WHERE visitor = ?) AS myStamp FROM votes",
    ).bind(voter, voter),
    env.DB.prepare("SELECT choice, stamp FROM votes ORDER BY stamp DESC LIMIT 4"),
  ]);
  const row = totals?.results?.[0] || {};
  const up = Number(row.up) || 0;
  const down = Number(row.down) || 0;
  return {
    up,
    down,
    total: up + down,
    myVote: row.myVote === "up" || row.myVote === "down" ? row.myVote : null,
    myStamp: row.myStamp != null && Number.isFinite(Number(row.myStamp)) ? Number(row.myStamp) : null,
    firstVoteAt:
      row.firstVoteAt != null && Number.isFinite(Number(row.firstVoteAt)) ? Number(row.firstVoteAt) : null,
    lastVoteAt:
      row.lastVoteAt != null && Number.isFinite(Number(row.lastVoteAt)) ? Number(row.lastVoteAt) : null,
    recent: (recent?.results || []).map((item) => ({
      choice: item.choice === "down" ? "down" : "up",
      stamp: Number(item.stamp) || 0,
    })),
  };
}

async function handleVoteGet(request, env) {
  await consumeRateLimit(env, "read", clientIp(request), RATE_LIMITS.read);
  let voter = await readVoter(request, env);
  const headers = {};
  if (!voter) {
    const issued = await issueVoterCookie(request, env);
    voter = issued.id;
    headers["set-cookie"] = issued.cookie;
  }
  return json(await computeVotes(env, voter), 200, headers);
}

async function handleVotePost(request, env) {
  assertSameSite(request);
  await consumeRateLimit(env, "write", clientIp(request), RATE_LIMITS.write);
  const voter = await readVoter(request, env);
  if (!voter) {
    throw new HttpError(401, "Votre session de vote a expiré. Rechargez la page pour voter.");
  }
  const body = await readJson(request);
  const choice = body.vote;
  if (choice !== "up" && choice !== "down" && choice !== "none") {
    throw new HttpError(400, "Vote invalide.");
  }
  if (choice === "none") {
    // Retrait : le vote du navigateur est supprimé, les compteurs baissent d'autant.
    await env.DB.prepare("DELETE FROM votes WHERE visitor = ?").bind(voter).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO votes (visitor, choice, stamp) VALUES (?, ?, ?) ON CONFLICT(visitor) DO UPDATE SET choice = excluded.choice, stamp = excluded.stamp",
    )
      .bind(voter, choice, Date.now())
      .run();
  }
  return json(await computeVotes(env, voter));
}

/* ---------- parrainage (visites par lien de soutien) ---------- */

async function countVisits(env, code) {
  const value = await env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE code = ?").bind(code).first("n");
  return Number(value) || 0;
}

async function handleReferral(request, env) {
  assertSameSite(request);
  await consumeRateLimit(env, "write", clientIp(request), RATE_LIMITS.write);
  const body = await readJson(request);
  const code = validCode(body.code);
  const visitor = validVisitor(body.visitor);
  await env.DB.prepare("INSERT OR IGNORE INTO visits (code, visitor, created_at) VALUES (?, ?, ?)")
    .bind(code, visitor, Date.now())
    .run();
  return json({ ok: true, visits: await countVisits(env, code) });
}

async function handleContest(url, request, env) {
  await consumeRateLimit(env, "read", clientIp(request), RATE_LIMITS.read);
  const code = validCode(url.searchParams.get("code") || "");
  return json({ visits: await countVisits(env, code) });
}

/* ---------- compteur public de partages ---------- */

async function countShares(env) {
  const value = await env.DB.prepare("SELECT COUNT(*) AS n FROM shares").first("n");
  return Number(value) || 0;
}

async function handleShareGet(request, env) {
  await consumeRateLimit(env, "read", clientIp(request), RATE_LIMITS.read);
  return json({ count: await countShares(env) });
}

async function handleSharePost(request, env) {
  assertSameSite(request);
  await consumeRateLimit(env, "write", clientIp(request), RATE_LIMITS.write);
  const body = await readJson(request);
  const visitor = validVisitor(body.visitor);
  await env.DB.prepare("INSERT OR IGNORE INTO shares (visitor, created_at) VALUES (?, ?)")
    .bind(visitor, Date.now())
    .run();
  return json({ count: await countShares(env), shared: true });
}

/* ---------- formulaire de contact ---------- */

/**
 * Prévient les développeurs par e-mail (Brevo) qu'un message vient d'être
 * enregistré. Ne fait rien si `BREVO_API_KEY` n'est pas configurée. En cas
 * d'échec, l'appelant ignore l'erreur : le message reste dans D1.
 */
async function notifyContact(env, { name, email, subject, message }) {
  const key = typeof env.BREVO_API_KEY === "string" ? env.BREVO_API_KEY.trim() : "";
  if (!key) return;
  const to =
    (typeof env.CONTACT_TO_EMAIL === "string" && env.CONTACT_TO_EMAIL.trim()) ||
    DEFAULT_CONTACT_EMAIL;
  const sender =
    (typeof env.CONTACT_FROM_EMAIL === "string" && env.CONTACT_FROM_EMAIL.trim()) || to;
  const textContent = [
    "Nouveau message depuis le formulaire du site Miles Box (préversion).",
    "",
    `Date : ${new Date().toISOString()}`,
    `Nom : ${name}`,
    `E-mail : ${email}`,
    `Sujet : ${subject}`,
    "",
    "Message :",
    message,
    "",
    "Répondre directement à cet e-mail pour joindre la personne (Reply-To).",
  ].join("\n");
  const init = {
    method: "POST",
    headers: {
      "api-key": key,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Miles Box — site", email: sender },
      to: [{ email: to }],
      replyTo: { name: name.slice(0, 80), email },
      subject: `[Miles Box] ${subject} — ${name}`.slice(0, 200),
      textContent,
    }),
  };
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    init.signal = AbortSignal.timeout(8000);
  }
  const response = await fetch("https://api.brevo.com/v3/smtp/email", init);
  if (!response.ok) {
    console.error("[freebuff-contact] notification e-mail échouée", response.status);
  }
}

async function handleFormPost(request, env, ctx) {
  assertSameSite(request);
  await consumeRateLimit(env, "write", clientIp(request), RATE_LIMITS.write);
  const type = (request.headers.get("content-type") || "").toLowerCase();
  if (!type.includes("application/x-www-form-urlencoded")) {
    throw new HttpError(415, "Format de formulaire non pris en charge.");
  }
  const text = await request.text();
  if (text.length > 12_000) throw new HttpError(413, "Message trop volumineux.");
  const params = new URLSearchParams(text);
  if (params.get("form-name") !== "contact") {
    throw new HttpError(404, "Formulaire inconnu.");
  }
  const textResponse = (body, status = 200) =>
    new Response(body, {
      status,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  // Champ piège rempli : on répond « ok » sans rien enregistrer.
  if ((params.get("bot-field") || "").trim()) return textResponse("ok");

  const name = (params.get("name") || "").trim().slice(0, 80);
  const email = (params.get("email") || "").trim().toLowerCase().slice(0, 160);
  const subject = (params.get("subject") || "").trim().slice(0, 120) || "Autre";
  const message = (params.get("message") || "").trim();
  const consent = params.get("consent") === "oui";
  if (name.length < 1) throw new HttpError(400, "Le nom est requis.");
  if (!EMAIL_RE.test(email)) throw new HttpError(400, "L'adresse e-mail n'est pas valide.");
  if (message.length < 10 || message.length > 2500) {
    throw new HttpError(400, "Le message doit contenir entre 10 et 2500 caractères.");
  }
  if (!consent) throw new HttpError(400, "Le consentement est requis.");

  await env.DB.prepare(
    "INSERT INTO contact_messages (name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(name, email, subject, message, Date.now())
    .run();

  // Notification e-mail facultative, en tâche de fond : le visiteur reçoit « ok »
  // dès que le message est enregistré, même si Brevo est lent ou en panne.
  const notification = notifyContact(env, { name, email, subject, message }).catch((error) => {
    console.error(
      "[freebuff-contact] notification e-mail échouée",
      error && error.name ? error.name : "erreur",
    );
  });
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(notification);
  else await notification;
  return textResponse("ok");
}

/* ---------- lecture des messages (développeurs) ---------- */

function safeEqual(left, right) {
  const a = new TextEncoder().encode(String(left));
  const b = new TextEncoder().encode(String(right));
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
  return diff === 0;
}

function bearerToken(request) {
  const header = (request.headers.get("authorization") || "").trim();
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : "";
}

/**
 * Liste les messages du formulaire de contact, du plus récent au plus ancien.
 * Réservé aux développeurs : `Authorization: Bearer <CONTACT_READ_KEY>`.
 * Voir docs/CONTACT_PREVERSION.md et scripts/read-contact-messages.mjs.
 */
async function handleContactMessages(request, env) {
  await consumeRateLimit(env, "read", clientIp(request), RATE_LIMITS.read);
  const expected = typeof env.CONTACT_READ_KEY === "string" ? env.CONTACT_READ_KEY.trim() : "";
  if (!expected) {
    // Détail volontairement générique côté public : la cause est décrite dans
    // docs/CONTACT_PREVERSION.md (secret CONTACT_READ_KEY absent ou Worker non redéployé).
    throw new HttpError(503, "Lecture des messages non configurée sur cette préversion.");
  }
  const provided = bearerToken(request);
  if (!provided || !safeEqual(provided, expected)) {
    throw new HttpError(401, "Clé de lecture manquante ou invalide.", {
      "www-authenticate": "Bearer",
      "x-robots-tag": "noindex, nofollow",
    });
  }
  const rows = await env.DB.prepare(
    "SELECT id, name, email, subject, message, created_at FROM contact_messages ORDER BY created_at DESC, id DESC LIMIT 500",
  ).all();
  const messages = (rows.results || []).map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    message: row.message,
    createdAt: new Date(Number(row.created_at)).toISOString(),
  }));
  return json({ count: messages.length, messages }, 200, { "x-robots-tag": "noindex, nofollow" });
}

/**
 * Supprime tous les messages du formulaire de contact (nettoyage des messages
 * de test). Réservé aux développeurs : `Authorization: Bearer <CONTACT_READ_KEY>`.
 * Utilisé par scripts/delete-contact-messages.mjs.
 */
async function handleDeleteContactMessages(request, env) {
  await consumeRateLimit(env, "read", clientIp(request), RATE_LIMITS.read);
  const expected = typeof env.CONTACT_READ_KEY === "string" ? env.CONTACT_READ_KEY.trim() : "";
  if (!expected) {
    throw new HttpError(503, "Suppression des messages non configurée sur cette préversion.");
  }
  const provided = bearerToken(request);
  if (!provided || !safeEqual(provided, expected)) {
    throw new HttpError(401, "Clé administrateur manquante ou invalide.", {
      "www-authenticate": "Bearer",
      "x-robots-tag": "noindex, nofollow",
    });
  }
  const result = await env.DB.prepare("DELETE FROM contact_messages").run();
  const deleted = Number(result?.meta?.changes) || 0;
  return json({ ok: true, deleted }, 200, { "x-robots-tag": "noindex, nofollow" });
}

/**
 * Remet à zéro les compteurs publics : votes, partages, visites de parrainage
 * et fenêtres de limitation. Réservé aux développeurs (Bearer CONTACT_READ_KEY).
 * Utilisé par scripts/reset-public-counters.mjs avant publication ou après des essais.
 */
async function handleResetCounters(request, env) {
  await consumeRateLimit(env, "read", clientIp(request), RATE_LIMITS.read);
  const expected = typeof env.CONTACT_READ_KEY === "string" ? env.CONTACT_READ_KEY.trim() : "";
  if (!expected) {
    throw new HttpError(503, "Remise à zéro non configurée sur cette préversion.");
  }
  const provided = bearerToken(request);
  if (!provided || !safeEqual(provided, expected)) {
    throw new HttpError(401, "Clé administrateur manquante ou invalide.", {
      "www-authenticate": "Bearer",
      "x-robots-tag": "noindex, nofollow",
    });
  }
  const results = await env.DB.batch([
    env.DB.prepare("DELETE FROM votes"),
    env.DB.prepare("DELETE FROM shares"),
    env.DB.prepare("DELETE FROM visits"),
    env.DB.prepare("DELETE FROM rate_events"),
  ]);
  const deleted = {
    votes: Number(results[0]?.meta?.changes) || 0,
    shares: Number(results[1]?.meta?.changes) || 0,
    visits: Number(results[2]?.meta?.changes) || 0,
    rateEvents: Number(results[3]?.meta?.changes) || 0,
  };
  return json({ ok: true, deleted }, 200, { "x-robots-tag": "noindex, nofollow" });
}

async function handleApi(request, env, url, ctx) {
  try {
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method.toUpperCase();

    if (path === "/__forms.html") {
      if (method === "POST") return await handleFormPost(request, env, ctx);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    await ensureSchema(env);

    if (path === "/api/contact/messages") {
      if (method === "GET") return await handleContactMessages(request, env);
      if (method === "DELETE") return await handleDeleteContactMessages(request, env);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, DELETE" });
    }
    if (path === "/api/admin/reset-counters") {
      if (method === "POST") return await handleResetCounters(request, env);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }
    if (path === "/api/vote") {
      if (method === "GET") return await handleVoteGet(request, env);
      if (method === "POST") return await handleVotePost(request, env);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
    }
    if (path === "/api/share") {
      if (method === "GET") return await handleShareGet(request, env);
      if (method === "POST") return await handleSharePost(request, env);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
    }
    if (path === "/api/ref") {
      if (method === "POST") return await handleReferral(request, env);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }
    if (path === "/api/contest") {
      if (method === "GET") return await handleContest(url, request, env);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET" });
    }
    return json({ error: NOT_LINKED }, 404);
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.message }, error.status, error.headers);
    }
    console.error("[freebuff-api] erreur inattendue", error && error.stack ? error.stack : error);
    return json({ error: "Service momentanément indisponible. Réessayez dans un instant." }, 503);
  }
}

function assetHeaders(response, path) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  if (path.startsWith("/app/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (path.startsWith("/assets/") || path.startsWith("/icons/")) {
    headers.set("Cache-Control", "public, max-age=604800");
  } else if (path === "/sw.js" || path === "/" || path === "/index.html" || headers.get("content-type")?.includes("text/html")) {
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  } else if (path === "/manifest.webmanifest") {
    headers.set("Content-Type", "application/manifest+json");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (path === "/__forms.html") {
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return headers;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method.toUpperCase();

    if (path.startsWith("/api/") || path === "/__forms.html") {
      return handleApi(request, env, url, ctx);
    }

    let response;
    try {
      response = await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("[freebuff-assets] erreur", error && error.message ? error.message : error);
      return new Response("Service momentanément indisponible.", {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    const accept = request.headers.get("accept") || "";
    const hasExtension = /\.[a-z0-9]{1,8}$/i.test(path);
    const wantsHtml = response.headers.get("content-type")?.includes("text/html") ?? false;

    // Le repli SPA des assets renvoie index.html pour un fichier absent : un
    // fichier demandé (image, script, XML…) doit rester un vrai 404.
    if (hasExtension && path !== "/index.html" && wantsHtml) {
      const notFound = new Response("Introuvable.", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
      for (const [key, value] of Object.entries(SECURITY_HEADERS)) notFound.headers.set(key, value);
      return notFound;
    }

    // Repli SPA : toute route HTML sans fichier correspondant rend index.html.
    if (response.status === 404 && (method === "GET" || method === "HEAD") && accept.includes("text/html") && !hasExtension) {
      const fallback = await env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
      if (fallback.ok) {
        response = new Response(method === "HEAD" ? null : fallback.body, {
          status: 200,
          headers: fallback.headers,
        });
      }
    }

    const isHtml = (response.headers.get("content-type") || "").includes("text/html");
    const isPreviewHost = url.hostname !== new URL(SITE_ORIGIN).hostname;

    // Préversion : les balises de partage et le JSON-LD pointent vers l'origine
    // courante (image OG valide) et la page reste hors index des moteurs.
    if (isHtml && isPreviewHost && (method === "GET" || method === "HEAD")) {
      const clean = await env.ASSETS.fetch(
        new Request(`${url.origin}${path === "/" ? "/" : path}`, { headers: { Accept: "text/html" } }),
      ).catch(() => null);
      const raw = clean && clean.ok ? await clean.text() : await response.text();
      const body = raw.split(SITE_ORIGIN).join(url.origin);
      const headers = assetHeaders(response, path);
      headers.set("Content-Type", "text/html; charset=utf-8");
      headers.delete("Content-Encoding");
      headers.delete("Content-Length");
      headers.delete("ETag");
      headers.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(method === "HEAD" ? null : body, {
        status: response.status,
        headers,
      });
    }

    const headers = assetHeaders(response, path);
    return new Response(method === "HEAD" ? null : response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
