import { createServer } from "node:http";
import { readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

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
/* API locale — même contrat officiel que netlify/functions/api.mjs            */
/* Vote vérifié par e-mail (lien local affiché, aucun e-mail réel) ou compte. */
/* -------------------------------------------------------------------------- */

const LOCAL_STORE = join(tmpdir(), "miles-local-votes.json");
const LOCAL_SECRET = "miles-local-preview-cookie-secret";
const ACCOUNT_COOKIE = "miles_account";
const VERIFIED_COOKIE = "miles_verified";
const COOKIE_MAX_AGE = 31_536_000;
const PENDING_TTL_MS = 30 * 60_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_HASH_RE = /^[0-9a-f]{64}$/;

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

function html(response, body, status = 200, extraHeaders = {}) {
  response.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  response.end(body);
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

function signPayload(payload, scope) {
  return createHmac("sha256", LOCAL_SECRET).update(`${scope}:${payload}`).digest("hex").slice(0, 32);
}

function encodeSignedCookie(data, scope) {
  const payload = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  return `${payload}.${signPayload(payload, scope)}`;
}

function decodeSignedCookie(raw, scope) {
  if (typeof raw !== "string") return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const a = Buffer.from(signature);
  const b = Buffer.from(signPayload(payload, scope));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

function makeCookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

function hashEmail(email) {
  return createHash("sha256").update(email).digest("hex");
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

async function readState() {
  try {
    const parsed = JSON.parse(await readFile(LOCAL_STORE, "utf8"));
    return {
      accounts: parsed && typeof parsed.accounts === "object" ? parsed.accounts : {},
      official: parsed && typeof parsed.official === "object" ? parsed.official : {},
      pending: parsed && typeof parsed.pending === "object" ? parsed.pending : {},
      throttle: parsed && typeof parsed.throttle === "object" ? parsed.throttle : {},
    };
  } catch {
    return { accounts: {}, official: {}, pending: {}, throttle: {} };
  }
}

async function saveState(state) {
  try {
    await writeFile(LOCAL_STORE, JSON.stringify(state), "utf8");
  } catch {
    /* stockage local indisponible : l'état reste en mémoire de requête */
  }
}

function readAccountIdentity(request, state) {
  const cookies = parseCookies(request.headers.cookie || "");
  const data = decodeSignedCookie(cookies[ACCOUNT_COOKIE] || "", "miles-account");
  if (!data || typeof data.e !== "string" || !EMAIL_HASH_RE.test(data.e)) return null;
  if (typeof data.x !== "number" || data.x < Date.now()) return null;
  const account = state.accounts[data.e];
  if (!account || typeof account.email !== "string") return null;
  return { emailHash: data.e, email: account.email, method: "account" };
}

function readIdentity(request, state) {
  const account = readAccountIdentity(request, state);
  if (account) return account;
  const cookies = parseCookies(request.headers.cookie || "");
  const data = decodeSignedCookie(cookies[VERIFIED_COOKIE] || "", "miles-verified");
  if (!data || typeof data.e !== "string" || typeof data.m !== "string") return null;
  if (!EMAIL_HASH_RE.test(data.e) || hashEmail(data.m) !== data.e) return null;
  return { emailHash: data.e, email: data.m, method: "email" };
}

function computeVotes(state, identity) {
  let up = 0;
  let down = 0;
  let myVote = null;
  let myStamp = null;
  let firstVoteAt = null;
  let lastVoteAt = null;
  const events = [];
  for (const [hash, entry] of Object.entries(state.official || {})) {
    if (!entry || (entry.choice !== "up" && entry.choice !== "down")) continue;
    const stamp = Number(entry.stamp) || 0;
    if (entry.choice === "up") up += 1;
    else down += 1;
    if (firstVoteAt === null || stamp < firstVoteAt) firstVoteAt = stamp;
    if (lastVoteAt === null || stamp > lastVoteAt) lastVoteAt = stamp;
    if (identity && hash === identity.emailHash) {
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
    verified: Boolean(identity),
    method: identity ? identity.method : null,
    email: identity ? identity.email : null,
  };
}

async function parseJsonRequest(request) {
  const type = String(request.headers["content-type"] || "").toLowerCase();
  if (!type.includes("application/json")) {
    return { ok: false, status: 415, error: "Le corps de la requête doit être en JSON." };
  }
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 4096) {
      return { ok: false, status: 413, error: "Requête trop volumineuse." };
    }
  }
  try {
    const data = JSON.parse(text || "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("invalid");
    return { ok: true, data };
  } catch {
    return { ok: false, status: 400, error: "Requête JSON invalide." };
  }
}

function confirmationPage({ ok, title, message, detail }) {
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
  <a class="btn" href="/">Retour au site MILES</a>
</main>
</body>
</html>`;
}

async function handleApi(request, response, pathname, url) {
  const method = String(request.method || "GET").toUpperCase();
  const state = await readState();

  if (pathname === "/api/vote") {
    if (method === "GET") {
      const identity = readIdentity(request, state);
      json(response, computeVotes(state, identity));
      return;
    }
    if (method === "POST") {
      const identity = readIdentity(request, state);
      if (!identity) {
        json(
          response,
          {
            error:
              "Pour voter officiellement, confirmez votre vote par e-mail ou connectez-vous à votre compte.",
          },
          403,
        );
        return;
      }
      const parsed = await parseJsonRequest(request);
      if (!parsed.ok) {
        json(response, { error: parsed.error }, parsed.status);
        return;
      }
      const choice = parsed.data.vote;
      if (choice !== "up" && choice !== "down" && choice !== "none") {
        json(response, { error: "Vote invalide." }, 400);
        return;
      }
      if (choice === "none") delete state.official[identity.emailHash];
      else state.official[identity.emailHash] = { choice, stamp: Date.now() };
      await saveState(state);
      json(response, computeVotes(state, identity));
      return;
    }
  }

  if (pathname === "/api/vote/request") {
    if (method !== "POST") {
      json(response, { error: "Méthode non autorisée." }, 405, { Allow: "POST" });
      return;
    }
    const parsed = await parseJsonRequest(request);
    if (!parsed.ok) {
      json(response, { error: parsed.error }, parsed.status);
      return;
    }
    const email = normalizeEmail(parsed.data.email);
    if (!email) {
      json(response, { error: "Adresse e-mail invalide." }, 400);
      return;
    }
    const choice = parsed.data.vote;
    if (choice !== "up" && choice !== "down") {
      json(response, { error: "Vote invalide." }, 400);
      return;
    }
    const hash = hashEmail(email);
    const last = Number(state.throttle?.[hash]) || 0;
    if (last && Date.now() - last < 30_000) {
      const retryAfter = Math.ceil((30_000 - (Date.now() - last)) / 1000);
      json(
        response,
        {
          error: `Un e-mail de confirmation vient déjà d'être envoyé. Patientez ${retryAfter} seconde${retryAfter > 1 ? "s" : ""} avant d'en redemander un.`,
        },
        429,
        { "Retry-After": String(Math.max(1, retryAfter)) },
      );
      return;
    }
    const token = randomBytes(24).toString("hex");
    const expiresAt = Date.now() + PENDING_TTL_MS;
    state.pending[token] = { emailHash: hash, email, choice, exp: expiresAt };
    state.throttle = state.throttle || {};
    state.throttle[hash] = Date.now();
    await saveState(state);
    const localConfirmUrl = `/api/vote/confirm?token=${token}`;
    console.log(`[vote local] Lien de confirmation pour ${email} : http://127.0.0.1:${port}${localConfirmUrl}`);
    json(response, {
      ok: true,
      sent: false,
      email,
      expiresAt,
      localConfirmUrl,
      message:
        "Aperçu local : aucun e-mail réel n'est envoyé. Cliquez sur le bouton ci-dessous pour confirmer votre vote officiel.",
    });
    return;
  }

  if (pathname === "/api/vote/confirm") {
    if (method !== "GET") {
      json(response, { error: "Méthode non autorisée." }, 405, { Allow: "GET" });
      return;
    }
    const token = url.searchParams.get("token") || "";
    if (!/^[0-9a-f]{48}$/.test(token)) {
      html(
        response,
        confirmationPage({
          ok: false,
          title: "Lien invalide",
          message: "Ce lien de confirmation n'est pas valide.",
          detail: "Retournez sur le site MILES et recommencez votre vote.",
        }),
        400,
      );
      return;
    }
    const pending = state.pending[token];
    if (!pending) {
      html(
        response,
        confirmationPage({
          ok: false,
          title: "Lien déjà utilisé ou introuvable",
          message: "Ce lien de confirmation n'est plus valide.",
          detail: "Chaque lien ne fonctionne qu'une seule fois. Vous pouvez revoter depuis le site.",
        }),
        410,
      );
      return;
    }
    delete state.pending[token];
    if (typeof pending.exp !== "number" || pending.exp < Date.now()) {
      await saveState(state);
      html(
        response,
        confirmationPage({
          ok: false,
          title: "Lien expiré",
          message: "Ce lien de confirmation a expiré (validité 30 minutes).",
          detail: "Retournez sur le site MILES pour demander un nouveau lien.",
        }),
        410,
      );
      return;
    }
    state.official[pending.emailHash] = { choice: pending.choice, stamp: Date.now() };
    await saveState(state);
    const cookie = makeCookie(
      VERIFIED_COOKIE,
      encodeSignedCookie({ e: pending.emailHash, m: pending.email }, "miles-verified"),
      COOKIE_MAX_AGE,
    );
    const choiceLabel = pending.choice === "up" ? "J'aime" : "J'aime pas";
    html(
      response,
      confirmationPage({
        ok: true,
        title: "Vote officiel confirmé",
        message: `Merci ! Votre vote « ${choiceLabel} » est maintenant compté officiellement.`,
        detail: "Vous pouvez modifier ou retirer votre vote à tout moment depuis le pied de page du site.",
      }),
      200,
      { "Set-Cookie": cookie },
    );
    return;
  }

  if (pathname === "/api/account/register") {
    if (method !== "POST") {
      json(response, { error: "Méthode non autorisée." }, 405, { Allow: "POST" });
      return;
    }
    const parsed = await parseJsonRequest(request);
    if (!parsed.ok) {
      json(response, { error: parsed.error }, parsed.status);
      return;
    }
    const email = normalizeEmail(parsed.data.email);
    if (!email) {
      json(response, { error: "Adresse e-mail invalide." }, 400);
      return;
    }
    const password = typeof parsed.data.password === "string" ? parsed.data.password : "";
    if (password.length < 8 || password.length > 128) {
      json(response, { error: "Le mot de passe doit contenir entre 8 et 128 caractères." }, 400);
      return;
    }
    const hash = hashEmail(email);
    if (state.accounts[hash]) {
      json(response, { error: "Un compte existe déjà avec cette adresse e-mail. Connectez-vous." }, 409);
      return;
    }
    const salt = randomBytes(16).toString("hex");
    state.accounts[hash] = {
      email,
      salt,
      passwordHash: hashPassword(password, salt),
      createdAt: Date.now(),
    };
    await saveState(state);
    const exp = Date.now() + COOKIE_MAX_AGE * 1000;
    const cookie = makeCookie(
      ACCOUNT_COOKIE,
      encodeSignedCookie({ e: hash, x: exp }, "miles-account"),
      COOKIE_MAX_AGE,
    );
    json(response, { ok: true, email }, 200, { "Set-Cookie": cookie });
    return;
  }

  if (pathname === "/api/account/login") {
    if (method !== "POST") {
      json(response, { error: "Méthode non autorisée." }, 405, { Allow: "POST" });
      return;
    }
    const parsed = await parseJsonRequest(request);
    if (!parsed.ok) {
      json(response, { error: parsed.error }, parsed.status);
      return;
    }
    const email = normalizeEmail(parsed.data.email);
    const password = typeof parsed.data.password === "string" ? parsed.data.password : "";
    const hash = email ? hashEmail(email) : "";
    const account = email ? state.accounts[hash] : null;
    if (!account || !verifyPassword(password, account.salt, account.passwordHash)) {
      json(response, { error: "E-mail ou mot de passe incorrect." }, 401);
      return;
    }
    const exp = Date.now() + COOKIE_MAX_AGE * 1000;
    const cookie = makeCookie(
      ACCOUNT_COOKIE,
      encodeSignedCookie({ e: hash, x: exp }, "miles-account"),
      COOKIE_MAX_AGE,
    );
    json(response, { ok: true, email: account.email }, 200, { "Set-Cookie": cookie });
    return;
  }

  if (pathname === "/api/account/logout") {
    if (method !== "POST") {
      json(response, { error: "Méthode non autorisée." }, 405, { Allow: "POST" });
      return;
    }
    json(response, { ok: true }, 200, { "Set-Cookie": makeCookie(ACCOUNT_COOKIE, "", 0) });
    return;
  }

  if (pathname === "/api/account/me") {
    if (method !== "GET") {
      json(response, { error: "Méthode non autorisée." }, 405, { Allow: "GET" });
      return;
    }
    const account = readAccountIdentity(request, state);
    json(response, { account: account ? { email: account.email } : null });
    return;
  }

  json(response, { error: "Route API locale inconnue." }, 404);
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      await handleApi(request, response, pathname.replace(/\/+$/, "") || "/api", url);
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
  } catch (error) {
    console.error("[static-server] erreur", error);
    if (!response.headersSent) {
      json(response, { error: "Erreur interne du serveur local." }, 500);
    } else {
      response.end();
    }
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`site cross-origin sur http://127.0.0.1:${port}/ (${root})`);
});
