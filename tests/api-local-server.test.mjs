import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PROJECT_ROOT = process.cwd();

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(baseUrl, child, logs) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`serveur local arrêté prématurément : ${logs.join("")}`);
    }
    try {
      const response = await fetch(`${baseUrl}/__ping`);
      if (response.status) return;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  throw new Error(`serveur local non démarré : ${logs.join("")}`);
}

async function startLocalServer(t, { env = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "miles-local-test-"));
  const root = join(dir, "site");
  const statePath = join(dir, "state.json");
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const { mkdir } = await import("node:fs/promises");
  await mkdir(root, { recursive: true });
  await writeFile(join(root, "index.html"), "<!doctype html><title>MILES test</title>", "utf8");
  const logs = [];
  const child = spawn(
    process.execPath,
    ["e2e/static-server.mjs", root, String(port)],
    {
      cwd: PROJECT_ROOT,
      env: { ...process.env, MILES_LOCAL_STATE: statePath, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", (chunk) => logs.push(String(chunk)));
  child.stderr.on("data", (chunk) => logs.push(String(chunk)));
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });
  await waitForServer(baseUrl, child, logs);
  return { baseUrl, port, statePath, root, logs };
}

let ipCounter = 0;
function nextForwardedIp() {
  ipCounter += 1;
  return `192.0.2.${(ipCounter % 250) + 1}`;
}

function client(baseUrl) {
  return async function call(path, options = {}) {
    const {
      method = "GET",
      json,
      body,
      headers = {},
      origin = baseUrl,
      redirect = "manual",
      cookie,
      forwardedIp,
    } = options;
    const finalHeaders = new Headers(headers);
    let payload = body;
    if (json !== undefined) {
      if (!finalHeaders.has("content-type")) {
        finalHeaders.set("content-type", "application/json");
      }
      payload = JSON.stringify(json);
    }
    if (method !== "GET" && origin !== null && origin !== undefined) {
      finalHeaders.set("origin", origin);
    }
    if (cookie) finalHeaders.set("cookie", cookie);
    finalHeaders.set("x-forwarded-for", forwardedIp || nextForwardedIp());
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: finalHeaders,
      body: payload,
      redirect,
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    let cookieHeader = "";
    if (typeof response.headers.getSetCookie === "function") {
      const list = response.headers.getSetCookie();
      if (list.length) cookieHeader = list[0];
    }
    if (!cookieHeader) cookieHeader = response.headers.get("set-cookie") || "";
    return {
      response,
      status: response.status,
      data,
      text,
      headers: response.headers,
      setCookie: cookieHeader,
      cookie: cookieHeader ? cookieHeader.split(";")[0] : "",
    };
  };
}

test("Serveur local : statique, vote JSON, carte, récupération, pseudo et redirection legacy", async (t) => {
  const server = await startLocalServer(t);
  const call = client(server.baseUrl);

  // Le serveur statique existant fonctionne toujours (fichier et fallback SPA).
  const home = await call("/");
  assert.equal(home.status, 200);
  assert.match(home.text, /MILES test/);
  const spa = await call("/soutenir");
  assert.equal(spa.status, 200);
  assert.match(spa.text, /MILES test/);

  // Same-site obligatoire sur les POST.
  const noOrigin = await call("/api/vote/request", {
    method: "POST",
    json: { email: "local@example.test", vote: "up" },
    origin: null,
  });
  assert.equal(noOrigin.status, 403);
  const evilOrigin = await call("/api/vote/request", {
    method: "POST",
    json: { email: "local@example.test", vote: "up" },
    origin: "https://evil.example",
  });
  assert.equal(evilOrigin.status, 403);

  const requested = await call("/api/vote/request", {
    method: "POST",
    json: { email: "local@example.test", vote: "up", pseudo: "Local" },
  });
  assert.equal(requested.status, 200);
  assert.equal(requested.data.ok, true);
  assert.equal(requested.data.sent, true);
  assert.equal(requested.data.email, "local@example.test");
  assert.equal(typeof requested.data.expiresAt, "number");
  assert.match(requested.data.localConfirmUrl, /^\/soutenir\?confirmation=[0-9a-f]{48}$/);
  const token = requested.data.localConfirmUrl.split("confirmation=")[1];
  assert.ok(!requested.text.includes("https://api.brevo.com"));

  // Throttle 30 s par e-mail, même depuis une autre IP.
  const throttled = await call("/api/vote/request", {
    method: "POST",
    json: { email: "local@example.test", vote: "up" },
    forwardedIp: "192.0.2.200",
  });
  assert.equal(throttled.status, 429);
  assert.ok(Number(throttled.headers.get("retry-after")) >= 1);

  // Ancien GET de confirmation : redirection 302 vers la popup du site.
  const legacyGet = await call(`/api/vote/confirm?token=${token}`, { origin: null });
  assert.equal(legacyGet.status, 302);
  assert.equal(legacyGet.headers.get("location"), `/soutenir?confirmation=${token}`);
  assert.equal(legacyGet.text, "");
  assert.equal(legacyGet.headers.get("content-type"), null);

  const confirmed = await call("/api/vote/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.ok, true);
  assert.match(confirmed.data.card.number, /^M-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(confirmed.data.card.pseudo, "Local");
  assert.equal(confirmed.data.card.active, true);
  assert.equal(confirmed.data.votes.up, 1);
  assert.match(confirmed.setCookie, /^miles_verified=/);
  assert.match(confirmed.setCookie, /HttpOnly/);
  assert.match(confirmed.setCookie, /SameSite=Lax/);
  assert.ok(!JSON.stringify(confirmed.data.card).includes("local@example.test"));

  const replay = await call("/api/vote/confirm", { method: "POST", json: { token } });
  assert.equal(replay.status, 410);
  assert.equal(replay.data.code, "used");

  const vote = await call("/api/vote", { cookie: confirmed.cookie });
  assert.equal(vote.status, 200);
  assert.equal(vote.data.verified, true);
  assert.equal(vote.data.method, "email");
  assert.equal(vote.data.email, "local@example.test");
  assert.equal(vote.data.myVote, "up");
  assert.deepEqual(vote.data.card, confirmed.data.card);

  const card = await call("/api/card", { cookie: confirmed.cookie });
  assert.equal(card.status, 200);
  assert.deepEqual(card.data.card, confirmed.data.card);

  const rename = await call("/api/card/pseudo", {
    method: "POST",
    json: { pseudo: "Local Deux" },
    cookie: confirmed.cookie,
  });
  assert.equal(rename.status, 200);
  assert.equal(rename.data.card.pseudo, "Local Deux");
  assert.equal(rename.data.card.number, confirmed.data.card.number);

  // Récupération sur un autre appareil (cookie absent).
  const recover = await call("/api/card/recover", {
    method: "POST",
    json: { email: "local@example.test" },
  });
  assert.equal(recover.status, 200);
  assert.equal(
    recover.data.message,
    "Si un soutien existe pour cette adresse, un e-mail de récupération vient d'être envoyé.",
  );
  assert.match(recover.data.localRecoverUrl, /^\/soutenir\?recuperation=[0-9a-f]{48}$/);
  const recoverUnknown = await call("/api/card/recover", {
    method: "POST",
    json: { email: "personne@example.test" },
  });
  assert.equal(recoverUnknown.status, 200);
  assert.equal(recoverUnknown.data.localRecoverUrl, undefined);
  assert.equal(recoverUnknown.data.message, recover.data.message);

  const recoverToken = recover.data.localRecoverUrl.split("recuperation=")[1];
  const recoverConfirm = await call("/api/card/recover/confirm", {
    method: "POST",
    json: { token: recoverToken },
  });
  assert.equal(recoverConfirm.status, 200);
  assert.equal(recoverConfirm.data.card.number, confirmed.data.card.number);
  assert.equal(recoverConfirm.data.card.pseudo, "Local Deux");
  assert.match(recoverConfirm.setCookie, /^miles_verified=/);
  const recoveredCard = await call("/api/card", { cookie: recoverConfirm.cookie });
  assert.equal(recoveredCard.status, 200);
  assert.equal(recoveredCard.data.card.number, confirmed.data.card.number);

  // Persistance JSON locale.
  const rawState = JSON.parse(await readFile(server.statePath, "utf8"));
  assert.equal(rawState.v, 2);
  assert.ok(Object.keys(rawState.kv).some((key) => key.startsWith("card/")));
  assert.ok(Object.keys(rawState.kv).some((key) => key.startsWith("official/")));
  assert.ok(!Object.keys(rawState.kv).some((key) => key.startsWith("pending-vote/")));
  assert.ok(!Object.keys(rawState.kv).some((key) => key.startsWith("card-recover/")));
});

test("Serveur local : identité, idées, modération admin et soutiens", async (t) => {
  const server = await startLocalServer(t);
  const call = client(server.baseUrl);

  const identityReq = await call("/api/identity/request", {
    method: "POST",
    json: { email: "auteur-local@example.test" },
  });
  assert.equal(identityReq.status, 200);
  assert.equal(identityReq.data.ok, true);
  assert.equal(identityReq.data.sent, true);
  assert.match(identityReq.data.localVerifyUrl, /^\/soutenir\?verification=[0-9a-f]{48}$/);
  const identityToken = identityReq.data.localVerifyUrl.split("verification=")[1];
  const identityConfirm = await call("/api/identity/confirm", {
    method: "POST",
    json: { token: identityToken },
  });
  assert.equal(identityConfirm.status, 200);
  assert.deepEqual(identityConfirm.data, { ok: true, ideaSubmitted: false });
  assert.match(identityConfirm.setCookie, /^miles_verified=/);
  assert.match(identityConfirm.setCookie, /HttpOnly/);

  // Idée soumise avec cookie vérifié : en attente, invisible publiquement.
  const ideaVerified = await call("/api/ideas", {
    method: "POST",
    json: {
      title: "Idée locale vérifiée",
      body: "Une description locale suffisamment longue pour être valide.",
      pseudo: "Auteur Local",
    },
    cookie: identityConfirm.cookie,
  });
  assert.equal(ideaVerified.status, 200);
  assert.equal(ideaVerified.data.ok, true);
  assert.equal(ideaVerified.data.submitted, true);
  assert.equal(ideaVerified.data.pendingModeration, true);

  // Idée soumise sans cookie : lien de vérification local puis création.
  const ideaEmail = "sans-cookie@example.test";
  const ideaUnverified = await call("/api/ideas", {
    method: "POST",
    json: {
      title: "Idée locale à vérifier",
      body: "Une autre description locale assez longue pour être valide.",
      email: ideaEmail,
    },
  });
  assert.equal(ideaUnverified.status, 200);
  assert.equal(ideaUnverified.data.ok, true);
  assert.equal(ideaUnverified.data.verificationRequired, true);
  assert.match(ideaUnverified.data.localVerifyUrl, /^\/soutenir\?verification=[0-9a-f]{48}$/);
  const ideaToken = ideaUnverified.data.localVerifyUrl.split("verification=")[1];
  const ideaConfirm = await call("/api/identity/confirm", {
    method: "POST",
    json: { token: ideaToken },
  });
  assert.equal(ideaConfirm.status, 200);
  assert.deepEqual(ideaConfirm.data, { ok: true, ideaSubmitted: true });
  assert.match(ideaConfirm.setCookie, /^miles_verified=/);

  const publicBefore = await call("/api/ideas");
  assert.equal(publicBefore.status, 200);
  assert.equal(publicBefore.data.total, 0);
  assert.deepEqual(publicBefore.data.ideas, []);

  // Admin : token par défaut local-admin-token.
  const adminNoAuth = await call("/api/admin/ideas?etat=en_attente");
  assert.equal(adminNoAuth.status, 401);
  const adminWrong = await call("/api/admin/ideas?etat=en_attente", {
    headers: { authorization: "Bearer mauvais" },
  });
  assert.equal(adminWrong.status, 401);
  const adminQueue = await call("/api/admin/ideas?etat=en_attente", {
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(adminQueue.status, 200);
  assert.equal(adminQueue.data.ideas.length, 2);
  assert.ok(!adminQueue.text.includes(ideaEmail));
  assert.ok(!adminQueue.text.includes("auteur-local@example.test"));
  const firstIdea = adminQueue.data.ideas.find(
    (idea) => idea.title === "Idée locale vérifiée",
  );
  const secondIdea = adminQueue.data.ideas.find(
    (idea) => idea.title === "Idée locale à vérifier",
  );
  assert.ok(firstIdea && secondIdea);

  const publish = await call(`/api/admin/ideas/${firstIdea.id}`, {
    method: "POST",
    json: { action: "publier", status: "a_letude" },
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(publish.status, 200);
  assert.equal(publish.data.ok, true);
  assert.equal(publish.data.idea.published, true);
  assert.equal(publish.data.idea.moderation, "published");
  assert.equal(publish.data.idea.status, "a_letude");
  assert.equal(typeof publish.data.idea.publishedAt, "number");

  const modify = await call(`/api/admin/ideas/${firstIdea.id}`, {
    method: "POST",
    json: { action: "modifier", title: "Idée locale publiée" },
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(modify.status, 200);
  assert.equal(modify.data.idea.title, "Idée locale publiée");

  const reply = await call(`/api/admin/ideas/${firstIdea.id}`, {
    method: "POST",
    json: { action: "reponse", text: "Merci pour votre idée locale." },
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.data.idea.officialResponse.text, "Merci pour votre idée locale.");

  const refuse = await call(`/api/admin/ideas/${secondIdea.id}`, {
    method: "POST",
    json: { action: "refuser" },
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(refuse.status, 200);
  assert.equal(refuse.data.idea.moderation, "refused");
  assert.equal(refuse.data.idea.published, false);

  const publicAfter = await call("/api/ideas?statut=a_letude&tri=recent&page=1");
  assert.equal(publicAfter.status, 200);
  assert.equal(publicAfter.data.total, 1);
  assert.equal(publicAfter.data.ideas[0].id, firstIdea.id);
  assert.equal(publicAfter.data.ideas[0].title, "Idée locale publiée");
  assert.equal(publicAfter.data.ideas[0].pseudo, "Auteur Local");
  assert.equal(publicAfter.data.ideas[0].supportCount, 0);
  assert.equal(publicAfter.data.ideas[0].supportedByMe, false);
  assert.equal(publicAfter.data.ideas[0].officialResponse.text, "Merci pour votre idée locale.");
  assert.ok(!publicAfter.text.includes("@"));

  // Soutien d'une idée par l'identité vérifiée de l'auteur.
  const support = await call(`/api/ideas/${firstIdea.id}/support`, {
    method: "POST",
    json: { support: true },
    cookie: identityConfirm.cookie,
  });
  assert.equal(support.status, 200);
  assert.deepEqual(support.data, { ok: true, supported: true, supportCount: 1 });
  const supportedList = await call("/api/ideas", { cookie: identityConfirm.cookie });
  assert.equal(supportedList.data.ideas[0].supportCount, 1);
  assert.equal(supportedList.data.ideas[0].supportedByMe, true);
  const unsupport = await call(`/api/ideas/${firstIdea.id}/support`, {
    method: "POST",
    json: { support: false },
    cookie: identityConfirm.cookie,
  });
  assert.deepEqual(unsupport.data, { ok: true, supported: false, supportCount: 0 });

  const adminAll = await call("/api/admin/ideas?etat=toutes", {
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(adminAll.data.ideas.length, 2);
  assert.ok(adminAll.data.ideas.some((idea) => idea.moderation === "refused"));

  // L'état local contient bien les idées et aucun e-mail dans les idées.
  const rawState = JSON.parse(await readFile(server.statePath, "utf8"));
  const ideaEntries = Object.entries(rawState.kv).filter(([key]) => key.startsWith("ideas/"));
  assert.equal(ideaEntries.length, 2);
  for (const [, value] of ideaEntries) {
    assert.ok(!value.includes("@"));
  }
});

test("Serveur local : comptes legacy conservés et jeton admin configurable par variable d'environnement", async (t) => {
  const server = await startLocalServer(t, {
    env: { ADMIN_MODERATION_TOKEN: "jeton-local-perso" },
  });
  const call = client(server.baseUrl);

  const register = await call("/api/account/register", {
    method: "POST",
    json: { email: "compte-local@example.test", password: "motdepasse-local" },
  });
  assert.equal(register.status, 200);
  assert.equal(register.data.ok, true);
  assert.match(register.setCookie, /^miles_account=/);
  const accountCookie = register.cookie;

  const me = await call("/api/account/me", { cookie: accountCookie });
  assert.equal(me.status, 200);
  assert.deepEqual(me.data, { account: { email: "compte-local@example.test" } });

  const vote = await call("/api/vote", {
    method: "POST",
    json: { vote: "up" },
    cookie: accountCookie,
  });
  assert.equal(vote.status, 200);
  assert.equal(vote.data.total, 1);
  assert.equal(vote.data.verified, true);
  assert.equal(vote.data.method, "account");
  assert.equal(vote.data.email, "compte-local@example.test");
  assert.match(vote.data.card.number, /^M-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

  const login = await call("/api/account/login", {
    method: "POST",
    json: { email: "compte-local@example.test", password: "motdepasse-local" },
  });
  assert.equal(login.status, 200);
  assert.match(login.setCookie, /^miles_account=/);
  const logout = await call("/api/account/logout", {
    method: "POST",
    cookie: login.cookie,
  });
  assert.equal(logout.status, 200);
  assert.match(logout.setCookie, /Max-Age=0/);

  const defaultToken = await call("/api/admin/ideas?etat=toutes", {
    headers: { authorization: "Bearer local-admin-token" },
  });
  assert.equal(defaultToken.status, 401);
  const customToken = await call("/api/admin/ideas?etat=toutes", {
    headers: { authorization: "Bearer jeton-local-perso" },
  });
  assert.equal(customToken.status, 200);
  assert.deepEqual(customToken.data, { ideas: [] });

  const ref = await call("/api/ref", {
    method: "POST",
    json: { code: "ABC234", visitor: "visiteur-local-1" },
  });
  assert.equal(ref.status, 200);
  assert.equal(ref.data.visits, 1);
  const contest = await call("/api/contest?code=ABC234");
  assert.equal(contest.status, 200);
  assert.equal(contest.data.visits, 1);
});

test("Serveur local : Google OAuth inactif par défaut, actif avec variables et callback sans réseau", async (t) => {
  const inactive = await startLocalServer(t, {
    env: { GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GOOGLE_REDIRECT_URI: "" },
  });
  const callInactive = client(inactive.baseUrl);
  const voteInactive = await callInactive("/api/vote");
  assert.equal(voteInactive.status, 200);
  assert.equal(voteInactive.data.googleAuth, false);
  const statusInactive = await callInactive("/api/auth/google/status");
  assert.equal(statusInactive.status, 200);
  assert.deepEqual(statusInactive.data, { googleAuth: false });
  const startInactive = await callInactive("/api/auth/google/start?next=vote", { origin: null });
  assert.equal(startInactive.status, 503);
  assert.equal(startInactive.data.code, "google_unavailable");
  assert.equal(startInactive.headers.get("location"), null);
  assert.equal(startInactive.cookies || startInactive.setCookie, "");

  const active = await startLocalServer(t, {
    env: {
      GOOGLE_CLIENT_ID: "client-local-test",
      GOOGLE_CLIENT_SECRET: "secret-local-test",
      GOOGLE_REDIRECT_URI: "http://127.0.0.1:4181/api/auth/google/callback",
    },
  });
  const callActive = client(active.baseUrl);
  const voteActive = await callActive("/api/vote");
  assert.equal(voteActive.data.googleAuth, true);
  const statusActive = await callActive("/api/auth/google/status");
  assert.deepEqual(statusActive.data, { googleAuth: true });
  assert.ok(!statusActive.text.includes("secret-local-test"));

  const started = await callActive("/api/auth/google/start?next=idea", { origin: null });
  assert.equal(started.status, 302);
  const location = new URL(started.headers.get("location"));
  assert.equal(location.origin + location.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(location.searchParams.get("client_id"), "client-local-test");
  assert.equal(
    location.searchParams.get("redirect_uri"),
    "http://127.0.0.1:4181/api/auth/google/callback",
  );
  assert.equal(location.searchParams.get("scope"), "openid email profile");
  const state = location.searchParams.get("state");
  assert.match(state, /^[0-9a-f]{48}$/);
  assert.match(started.setCookie, /^miles_oauth_state=/);
  assert.match(started.setCookie, /HttpOnly/);
  assert.match(started.setCookie, /SameSite=Lax/);
  assert.match(started.setCookie, /Max-Age=600/);
  assert.ok(!started.setCookie.includes("Secure"));
  const stateCookie = started.cookie;

  // Callback avec refus Google : aucun appel réseau, state consommé, redirection popup.
  const denied = await callActive(
    `/api/auth/google/callback?error=access_denied&state=${state}`,
    { origin: null, cookie: stateCookie },
  );
  assert.equal(denied.status, 302);
  assert.equal(denied.headers.get("location"), "/carte?google=error&reason=denied");
  assert.match(denied.setCookie, /^miles_oauth_state=;/);
  assert.match(denied.setCookie, /Max-Age=0/);
  const replay = await callActive(
    `/api/auth/google/callback?error=access_denied&state=${state}`,
    { origin: null, cookie: stateCookie },
  );
  assert.equal(replay.status, 302);
  assert.equal(replay.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(active.logs.join("").includes("secret-local-test"), false);
});
