import { createServer } from "node:http";
import { readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import { createApi } from "../netlify/functions/lib/api-core.mjs";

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
/* API locale — même contrat JSON que netlify/functions/api.mjs                */
/* Vote vérifié, carte, récupération, identité, idées, administration.         */
/* Stockage JSON local (fichier temporaire), aucun e-mail réel n'est envoyé.    */
/* -------------------------------------------------------------------------- */

const LOCAL_STORE =
  process.env.MILES_LOCAL_STATE || join(tmpdir(), "miles-local-votes.json");

let localKv = null;
let localLoadPromise = null;
let localSaveChain = Promise.resolve();

function migrateLegacyState(parsed) {
  const kv = {};
  if (!parsed || typeof parsed !== "object") return kv;
  if (parsed.accounts && typeof parsed.accounts === "object") {
    for (const [hash, account] of Object.entries(parsed.accounts)) {
      kv[`account/${hash}`] = JSON.stringify(account);
    }
  }
  if (parsed.official && typeof parsed.official === "object") {
    for (const [hash, entry] of Object.entries(parsed.official)) {
      if (!entry || (entry.choice !== "up" && entry.choice !== "down")) continue;
      const stamp = String(Number(entry.stamp) || Date.now()).padStart(13, "0");
      const suffix = entry.choice === "up" ? "u" : "d";
      kv[`official/${hash}/${stamp}-000000-${suffix}`] = "1";
    }
  }
  if (parsed.pending && typeof parsed.pending === "object") {
    for (const [token, pending] of Object.entries(parsed.pending)) {
      kv[`pending-vote/${token}`] = JSON.stringify(pending);
    }
  }
  if (parsed.throttle && typeof parsed.throttle === "object") {
    for (const [hash, stamp] of Object.entries(parsed.throttle)) {
      kv[`vote-throttle/${hash}`] = String(Number(stamp) || 0);
    }
  }
  return kv;
}

async function loadLocalKv() {
  try {
    const parsed = JSON.parse(await readFile(LOCAL_STORE, "utf8"));
    if (parsed && parsed.v === 2 && parsed.kv && typeof parsed.kv === "object") {
      return parsed.kv;
    }
    return migrateLegacyState(parsed);
  } catch {
    return {};
  }
}

async function getLocalKv() {
  if (localKv) return localKv;
  if (!localLoadPromise) {
    localLoadPromise = loadLocalKv().then((kv) => {
      localKv = kv;
      return kv;
    });
  }
  return await localLoadPromise;
}

function persistLocalKv() {
  const snapshot = JSON.stringify({ v: 2, kv: localKv || {} });
  localSaveChain = localSaveChain
    .then(() => writeFile(LOCAL_STORE, snapshot, "utf8"))
    .catch(() => {});
  return localSaveChain;
}

function createLocalBlobs() {
  return {
    async get(key) {
      const kv = await getLocalKv();
      return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : null;
    },
    async set(key, value) {
      const kv = await getLocalKv();
      kv[key] = typeof value === "string" ? value : JSON.stringify(value);
      await persistLocalKv();
    },
    async delete(key) {
      const kv = await getLocalKv();
      if (!Object.prototype.hasOwnProperty.call(kv, key)) return;
      delete kv[key];
      await persistLocalKv();
    },
    list({ prefix = "" } = {}) {
      return {
        async *[Symbol.asyncIterator]() {
          const kv = await getLocalKv();
          const keys = Object.keys(kv)
            .filter((key) => key.startsWith(prefix))
            .sort();
          for (let index = 0; index < keys.length; index += 1000) {
            yield {
              blobs: keys.slice(index, index + 1000).map((key) => ({ key })),
            };
          }
        },
      };
    },
  };
}

const localEnv = {
  ...process.env,
  CONTEXT: "dev",
  ADMIN_MODERATION_TOKEN: process.env.ADMIN_MODERATION_TOKEN || "local-admin-token",
};

const localApi = createApi({
  getBlobs: () => createLocalBlobs(),
  env: localEnv,
  localPreview: true,
  logger: console,
});

const SKIP_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "keep-alive",
  "upgrade",
  "expect",
]);

async function handleApi(request, response) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    if (SKIP_REQUEST_HEADERS.has(name.toLowerCase())) continue;
    headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value));
  }
  const method = String(request.method || "GET").toUpperCase();
  let body;
  if (method !== "GET" && method !== "HEAD") {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 1024 * 1024) {
        response.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: "Requête trop volumineuse." }));
        return;
      }
      chunks.push(chunk);
    }
    if (chunks.length) body = Buffer.concat(chunks);
  }
  const webRequest = new Request(`http://127.0.0.1:${port}${request.url || "/"}`, {
    method,
    headers,
    body: body && body.length ? body : undefined,
  });
  const forwarded = String(request.headers["x-forwarded-for"] || "")
    .split(",")[0]
    .trim();
  const ip = forwarded || request.socket?.remoteAddress || "127.0.0.1";
  const webResponse = await localApi.handle(webRequest, { ip });

  const outHeaders = {};
  webResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    outHeaders[key] = value;
  });
  let cookies = [];
  if (typeof webResponse.headers.getSetCookie === "function") {
    cookies = webResponse.headers.getSetCookie();
  } else {
    const single = webResponse.headers.get("set-cookie");
    if (single) cookies = [single];
  }
  if (cookies.length) outHeaders["Set-Cookie"] = cookies.length === 1 ? cookies[0] : cookies;
  const buffer = Buffer.from(await webResponse.arrayBuffer());
  if (!outHeaders["content-length"] && buffer.length) {
    outHeaders["Content-Length"] = String(buffer.length);
  }
  response.writeHead(webResponse.status, outHeaders);
  response.end(buffer);
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      await handleApi(request, response);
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
      response.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Erreur interne du serveur local." }));
    } else {
      response.end();
    }
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`site cross-origin sur http://127.0.0.1:${port}/ (${root})`);
});
