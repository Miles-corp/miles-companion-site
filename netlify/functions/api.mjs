/**
 * API publique de la page de présentation Miles Box.
 *
 * - GET/POST /api/vote    : compteurs publics et vote unique par navigateur.
 * - POST     /api/ref     : compte une visite arrivée par un lien de partage.
 * - GET      /api/contest : nombre de visites d'un code de partage.
 *
 * Toute autre route /api/* répond un 404 JSON explicite, sans version ni
 * chemin. Les données tiennent dans le store Netlify Blobs « miles-public ».
 */
import { getStore } from "@netlify/blobs";

const STORE_NAME = "miles-public";
const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CODE_RE = /^[A-Z2-9]{6}$/;
const NOT_LINKED =
  "Cette copie publique n'est reliée à aucune Miles Box. Le cockpit s'ouvre sur votre box, sur le réseau local.";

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

async function countPrefix(blobs, prefix) {
  let count = 0;
  for await (const page of blobs.list({ prefix, paginate: true })) {
    count += Array.isArray(page.blobs) ? page.blobs.length : 0;
  }
  return count;
}

async function voteCounts(blobs, visitor) {
  const [up, down, upMine, downMine] = await Promise.all([
    countPrefix(blobs, "vote/up/"),
    countPrefix(blobs, "vote/down/"),
    visitor ? blobs.get(`vote/up/${visitor}`) : Promise.resolve(null),
    visitor ? blobs.get(`vote/down/${visitor}`) : Promise.resolve(null),
  ]);
  const myVote = upMine !== null ? "up" : downMine !== null ? "down" : null;
  return { up, down, myVote };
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

async function handleVoteGet(url) {
  const raw = url.searchParams.get("visitor");
  const visitor = raw ? validVisitor(raw) : "";
  return json(await voteCounts(store(), visitor));
}

async function handleVotePost(request) {
  const body = await readJson(request);
  const visitor = validVisitor(body.visitor);
  const choice = body.vote;
  if (choice !== "up" && choice !== "down") {
    throw new HttpError(400, "Vote invalide.");
  }

  const blobs = store();
  const [upMine, downMine] = await Promise.all([
    blobs.get(`vote/up/${visitor}`),
    blobs.get(`vote/down/${visitor}`),
  ]);

  if (choice === "up") {
    if (downMine !== null) await blobs.delete(`vote/down/${visitor}`);
    if (upMine === null) await blobs.set(`vote/up/${visitor}`, "1");
  } else {
    if (upMine !== null) await blobs.delete(`vote/up/${visitor}`);
    if (downMine === null) await blobs.set(`vote/down/${visitor}`, "1");
  }

  return json(await voteCounts(blobs, visitor));
}

async function handleReferral(request) {
  const body = await readJson(request);
  const code = validCode(body.code);
  const visitor = validVisitor(body.visitor);
  const blobs = store();
  await blobs.set(`visit/${code}/${visitor}`, "1");
  const visits = await countPrefix(blobs, `visit/${code}/`);
  return json({ ok: true, visits });
}

async function handleContest(url) {
  const code = validCode(url.searchParams.get("code") || "");
  const visits = await countPrefix(store(), `visit/${code}/`);
  return json({ visits });
}

export default async function handler(request) {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method.toUpperCase();

    if (path === "/api/vote") {
      if (method === "GET") return await handleVoteGet(url);
      if (method === "POST") return await handleVotePost(request);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "GET, POST" });
    }

    if (path === "/api/ref") {
      if (method === "POST") return await handleReferral(request);
      throw new HttpError(405, "Méthode non autorisée.", { allow: "POST" });
    }

    if (path === "/api/contest") {
      if (method === "GET") return await handleContest(url);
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
