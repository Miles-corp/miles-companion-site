import test from "node:test";
import assert from "node:assert/strict";
import {
  SITE_ORIGIN,
  apiFetch,
  confirmVote,
  cookiePair,
  createFetchRecorder,
  createVerifiedIdentity,
  extractToken,
  makeEnv,
  requestVoteToken,
  setCookieHeader,
  setupCore,
  sha256,
} from "./helpers/api-test-utils.mjs";

const CARD_RE = /^M-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

function ideaId(number) {
  return `idee-${String(number).padStart(8, "0")}`;
}

function makeIdea(overrides = {}) {
  const now = 1_700_000_000_000;
  return {
    id: ideaId(1),
    title: "Une idée pour MILES",
    body: "Une description suffisamment longue pour passer la validation.",
    pseudo: null,
    status: "a_letude",
    moderation: "published",
    published: true,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
    officialResponse: null,
    ...overrides,
  };
}

async function seedIdea(blobs, overrides = {}) {
  const idea = makeIdea(overrides);
  await blobs.set(`ideas/${idea.id}`, JSON.stringify(idea));
  return idea;
}

test("GET /api/vote : schéma initial, carte nulle, anciens votes vote/ ignorés et intacts", async () => {
  const ctx = setupCore();
  await ctx.blobs.set("vote/ancien/xyz", "up");
  const { status, data, headers } = await apiFetch(ctx.api, "/api/vote");
  assert.equal(status, 200);
  assert.equal(data.up, 0);
  assert.equal(data.down, 0);
  assert.equal(data.total, 0);
  assert.equal(data.myVote, null);
  assert.equal(data.myStamp, null);
  assert.deepEqual(data.recent, []);
  assert.equal(data.verified, false);
  assert.equal(data.method, null);
  assert.equal(data.email, null);
  assert.equal(data.card, null);
  assert.match(headers.get("content-type"), /application\/json/);
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(await ctx.blobs.get("vote/ancien/xyz"), "up");

  await requestVoteToken(ctx, { email: "ancien@example.test", vote: "up" });
  const token = extractToken(
    ctx.fetchImpl.calls[0].body.textContent,
    "confirmation",
  );
  assert.equal((await confirmVote(ctx, token)).status, 200);
  const after = await apiFetch(ctx.api, "/api/vote");
  assert.equal(after.data.total, 1);
  assert.equal(after.data.up, 1);
  assert.equal(await ctx.blobs.get("vote/ancien/xyz"), "up");
  assert.equal(ctx.blobs.keys("vote/").length, 1);
});

test("POST /api/vote/request : validations email, vote et pseudo", async () => {
  const ctx = setupCore();
  const badCases = [
    { email: "pas-un-email", vote: "up", expected: 400 },
    { email: "a@example.test", vote: "none", expected: 400 },
    { email: "a@example.test", vote: "up", pseudo: "x", expected: 400 },
    { email: "a@example.test", vote: "up", pseudo: "x".repeat(25), expected: 400 },
    { email: "a@example.test", vote: "up", pseudo: "A\u0007B", expected: 400 },
    { email: "a@example.test", vote: "up", pseudo: "<b>moi</b>", expected: 400 },
    { email: "a@example.test", vote: "up", pseudo: 12345, expected: 400 },
  ];
  for (const entry of badCases) {
    const body = { email: entry.email, vote: entry.vote };
    if (entry.pseudo !== undefined) body.pseudo = entry.pseudo;
    const result = await apiFetch(ctx.api, "/api/vote/request", { method: "POST", json: body });
    assert.equal(result.status, entry.expected, JSON.stringify(entry));
  }
  assert.equal(ctx.fetchImpl.calls.length, 0);
  assert.equal(ctx.blobs.keys("pending-vote/").length, 0);

  const emptyPseudo = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "vide@example.test", vote: "up", pseudo: "   " },
  });
  assert.equal(emptyPseudo.status, 200);
  const key = ctx.blobs.keys("pending-vote/")[0];
  const pending = JSON.parse(await ctx.blobs.get(key));
  assert.equal(pending.pseudo, null);

  const missingPseudo = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "absent@example.test", vote: "down" },
  });
  assert.equal(missingPseudo.status, 200);
  const values = ctx.blobs
    .entries("pending-vote/")
    .map(([, value]) => JSON.parse(value));
  assert.ok(values.some((entry) => entry.email === "absent@example.test" && entry.pseudo === null));
});

test("POST /api/vote/request : jeton haché, e-mail Brevo vers le site, quota et throttle", async () => {
  const ctx = setupCore({ PUBLIC_SITE_URL: "https://miles.test/" });
  const result = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "  Camille@Example.COM ", vote: "down", pseudo: "  Camille  " },
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.ok, true);
  assert.equal(result.data.sent, true);
  assert.equal(result.data.email, "camille@example.com");
  assert.equal(result.data.expiresAt, ctx.clock.t + 30 * 60_000);
  assert.equal(typeof result.data.message, "string");
  assert.ok(result.data.message.length > 10);
  assert.equal(result.data.localConfirmUrl, undefined);

  assert.equal(ctx.fetchImpl.calls.length, 1);
  const call = ctx.fetchImpl.calls[0];
  assert.equal(call.url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(call.init.headers["api-key"], "test-brevo-key");
  assert.equal(call.body.sender.email, "miles@example.test");
  assert.equal(call.body.sender.name, "MILES");
  assert.deepEqual(call.body.to, [{ email: "camille@example.com" }]);
  const token = extractToken(call.body.textContent, "confirmation");
  assert.match(token, /^[0-9a-f]{48}$/);
  assert.ok(call.body.textContent.includes(`https://miles.test/soutenir?confirmation=${token}`));
  assert.ok(call.body.htmlContent.includes(`https://miles.test/soutenir?confirmation=${token}`));
  assert.ok(!call.body.htmlContent.includes("<script"));

  const keys = ctx.blobs.keys("pending-vote/");
  assert.deepEqual(keys, [`pending-vote/${sha256(token)}`]);
  assert.equal(await ctx.blobs.get(`pending-vote/${token}`), null);
  const record = JSON.parse(await ctx.blobs.get(keys[0]));
  assert.equal(record.v, 2);
  assert.equal(record.emailHash, sha256("camille@example.com"));
  assert.equal(record.email, "camille@example.com");
  assert.equal(record.choice, "down");
  assert.equal(record.pseudo, "Camille");
  assert.equal(record.exp, ctx.clock.t + 30 * 60_000);
  assert.equal(record.createdAt, ctx.clock.t);
  assert.ok(!JSON.stringify(record).includes(token));

  const dayKey = `meta/email-day/${new Date(ctx.clock.t).toISOString().slice(0, 10)}`;
  assert.equal(await ctx.blobs.get(dayKey), "1");
  assert.equal(await ctx.blobs.get(`vote-throttle/${sha256("camille@example.com")}`), String(ctx.clock.t));

  // Même adresse dans les 30 s : 429 sans nouvel envoi.
  const throttled = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "camille@example.com", vote: "up" },
  });
  assert.equal(throttled.status, 429);
  assert.ok(Number(throttled.headers.get("retry-after")) >= 1);
  assert.equal(ctx.fetchImpl.calls.length, 1);

  ctx.clock.t += 30_001;
  const later = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "camille@example.com", vote: "up" },
  });
  assert.equal(later.status, 200);
  assert.equal(ctx.fetchImpl.calls.length, 2);
});

test("POST /api/vote/request : EMAIL_ENABLED=0, clé Brevo absente et échec d'envoi nettoient le jeton", async () => {
  const disabled = setupCore({ EMAIL_ENABLED: "0" });
  const resDisabled = await apiFetch(disabled.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
  });
  assert.equal(resDisabled.status, 503);
  assert.equal(disabled.fetchImpl.calls.length, 0);
  assert.equal(disabled.blobs.keys("pending-vote/").length, 0);

  const noKey = setupCore({ BREVO_API_KEY: "" });
  const resNoKey = await apiFetch(noKey.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
  });
  assert.equal(resNoKey.status, 503);
  assert.equal(noKey.fetchImpl.calls.length, 0);
  assert.equal(noKey.blobs.keys("pending-vote/").length, 0);

  const failing = setupCore();
  failing.fetchImpl.state.fail = true;
  const resFail = await apiFetch(failing.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
  });
  assert.equal(resFail.status, 502);
  assert.equal(failing.blobs.keys("pending-vote/").length, 0);
  assert.equal(failing.blobs.keys("meta/email-day/").length, 0);
  assert.equal(failing.blobs.keys("vote-throttle/").length, 0);

  failing.fetchImpl.state.fail = false;
  const retry = await apiFetch(failing.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
  });
  assert.equal(retry.status, 200);
});

test("POST /api/vote/request : quota quotidien EMAIL_DAILY_LIMIT et rate-limit e-mail par IP", async () => {
  const ctx = setupCore({ EMAIL_DAILY_LIMIT: "2" });
  for (let index = 0; index < 2; index += 1) {
    const res = await apiFetch(ctx.api, "/api/vote/request", {
      method: "POST",
      json: { email: `q${index}@example.test`, vote: "up" },
      ip: `198.51.100.${index + 1}`,
    });
    assert.equal(res.status, 200);
  }
  const exceeded = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "q3@example.test", vote: "up" },
    ip: "198.51.100.9",
  });
  assert.equal(exceeded.status, 429);
  assert.ok(exceeded.headers.get("retry-after"));
  assert.equal(ctx.fetchImpl.calls.length, 2);
  assert.equal(ctx.blobs.keys("pending-vote/").length, 2);

  const limited = setupCore();
  for (let index = 0; index < 5; index += 1) {
    const res = await apiFetch(limited.api, "/api/vote/request", {
      method: "POST",
      json: { email: `r${index}@example.test`, vote: "up" },
      ip: "203.0.113.77",
    });
    assert.equal(res.status, 200);
  }
  const blocked = await apiFetch(limited.api, "/api/vote/request", {
    method: "POST",
    json: { email: "r6@example.test", vote: "up" },
    ip: "203.0.113.77",
  });
  assert.equal(blocked.status, 429);
  assert.equal(limited.fetchImpl.calls.length, 5);
});

test("POST /api/vote/confirm : erreurs invalid (400), used (410), expired (410) et nettoyage", async () => {
  const ctx = setupCore();
  const invalid = await confirmVote(ctx, "pas-un-jeton");
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.code, "invalid");

  const unknown = await confirmVote(ctx, "f".repeat(48));
  assert.equal(unknown.status, 410);
  assert.equal(unknown.data.code, "used");

  const { token } = await requestVoteToken(ctx, { email: "expire@example.test", vote: "up" });
  ctx.clock.t += 30 * 60_000 + 1;
  const expired = await confirmVote(ctx, token);
  assert.equal(expired.status, 410);
  assert.equal(expired.data.code, "expired");
  assert.equal(ctx.blobs.keys("pending-vote/").length, 0);

  ctx.clock.t += 60_000;
  const { token: token2 } = await requestVoteToken(ctx, { email: "corrompu@example.test", vote: "up" });
  await ctx.blobs.set(`pending-vote/${sha256(token2)}`, "{");
  const corrupt = await confirmVote(ctx, token2);
  assert.equal(corrupt.status, 400);
  assert.equal(corrupt.data.code, "invalid");
  assert.equal(await ctx.blobs.get(`pending-vote/${sha256(token2)}`), null);

  const { token: token3 } = await requestVoteToken(ctx, { email: "origine@example.test", vote: "up" });
  const forbidden = await confirmVote(ctx, token3, { origin: "https://evil.example" });
  assert.equal(forbidden.status, 403);
  assert.equal(ctx.blobs.keys("pending-vote/").length, 1);
});

test("POST /api/vote/confirm : vote, carte neutre, cookie, usage unique et numéro déterministe", async () => {
  const ctx = setupCore({ CARD_NUMBER_SECRET: "secret-carte-test" });
  const email = "camille@example.test";
  const { token, result } = await requestVoteToken(ctx, {
    email,
    vote: "up",
    pseudo: "  Camille  ",
  });
  assert.equal(result.status, 200);
  const confirmed = await confirmVote(ctx, token);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.ok, true);
  assert.equal(confirmed.data.card.number.match(CARD_RE) !== null, true);
  assert.equal(confirmed.data.card.pseudo, "Camille");
  assert.equal(confirmed.data.card.confirmedAt, ctx.clock.t);
  assert.equal(confirmed.data.card.active, true);
  assert.deepEqual(Object.keys(confirmed.data.card).sort(), [
    "active",
    "confirmedAt",
    "number",
    "pseudo",
  ]);
  assert.ok(!JSON.stringify(confirmed.data.card).includes(email));
  assert.ok(!JSON.stringify(confirmed.data.card).includes(token));
  assert.equal(confirmed.data.votes.up, 1);
  assert.equal(confirmed.data.votes.myVote, "up");
  assert.equal(confirmed.data.votes.verified, true);
  assert.equal(confirmed.data.votes.email, email);
  assert.deepEqual(confirmed.data.votes.card, confirmed.data.card);

  const cookieHeader = setCookieHeader(confirmed.response);
  assert.match(cookieHeader, /^miles_verified=/);
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /SameSite=Lax/);
  assert.match(cookieHeader, /Path=\//);
  assert.match(cookieHeader, /Max-Age=31536000/);
  assert.match(cookieHeader, /Secure/);

  const record = JSON.parse(await ctx.blobs.get(`card/${sha256(email)}`));
  assert.equal(record.number, confirmed.data.card.number);
  assert.equal(record.pseudo, "Camille");
  assert.equal(record.confirmedAt, ctx.clock.t);
  assert.equal(record.updatedAt, ctx.clock.t);
  assert.equal(record.active, true);
  assert.ok(!JSON.stringify(record).includes(email));
  assert.ok(!("choice" in record));
  assert.ok(!("firstChoice" in record));
  assert.ok(!JSON.stringify(record).includes('"up"'));
  assert.equal(ctx.blobs.keys("pending-vote/").length, 0);
  const officialKeys = ctx.blobs.keys(`official/${sha256(email)}/`);
  assert.equal(officialKeys.length, 1);
  assert.ok(officialKeys[0].endsWith("-u"));

  const replay = await confirmVote(ctx, token);
  assert.equal(replay.status, 410);
  assert.equal(replay.data.code, "used");

  // Même identité + même secret ⇒ même numéro ; autre identité ⇒ numéro différent.
  const ctx2 = setupCore({ CARD_NUMBER_SECRET: "secret-carte-test" });
  const second = await createVerifiedIdentity(ctx2, { email, vote: "down" });
  assert.equal(second.card.number, confirmed.data.card.number);
  assert.notEqual(second.card.number, "M-AAAA-AAAA");

  const other = await createVerifiedIdentity(ctx, { email: "autre@example.test", vote: "up" });
  assert.notEqual(other.card.number, confirmed.data.card.number);
  assert.equal(other.card.pseudo, null);
});

test("POST /api/vote/confirm : un vote « J'aime pas » reçoit la même carte neutre", async () => {
  const ctx = setupCore();
  const identity = await createVerifiedIdentity(ctx, {
    email: "negatif@example.test",
    vote: "down",
    pseudo: "Alex",
  });
  assert.equal(identity.card.active, true);
  assert.equal(identity.card.pseudo, "Alex");
  assert.match(identity.card.number, CARD_RE);
  assert.equal(identity.confirmResult.data.votes.down, 1);
  assert.equal(identity.confirmResult.data.votes.up, 0);
  assert.equal(identity.confirmResult.data.votes.myVote, "down");
  const stored = JSON.parse(
    await ctx.blobs.get(`card/${sha256("negatif@example.test")}`),
  );
  assert.deepEqual(Object.keys(stored).sort(), [
    "active",
    "confirmedAt",
    "number",
    "pseudo",
    "updatedAt",
  ]);
  assert.ok(!JSON.stringify(stored).includes("down"));
  assert.ok(!JSON.stringify(stored).includes("firstChoice"));
  const official = ctx.blobs.keys(`official/${sha256("negatif@example.test")}/`);
  assert.equal(official.length, 1);
  assert.ok(official[0].endsWith("-d"));
});

test("POST /api/vote/confirm : ancien jeton en clair pending-vote/<token> accepté, pseudo null", async () => {
  const ctx = setupCore();
  const email = "legacy-token@example.test";
  const token = "a".repeat(48);
  const hash = sha256(email);
  await ctx.blobs.set(
    `pending-vote/${token}`,
    JSON.stringify({
      emailHash: hash,
      email,
      choice: "up",
      exp: ctx.clock.t + 60_000,
      createdAt: ctx.clock.t - 1000,
    }),
  );
  const confirmed = await confirmVote(ctx, token);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.card.pseudo, null);
  assert.match(confirmed.data.card.number, CARD_RE);
  assert.equal(await ctx.blobs.get(`pending-vote/${token}`), null);
  assert.equal(ctx.blobs.keys(`official/${hash}/`).length, 1);
});

test("GET/POST /api/vote : création et mise à jour de carte, retrait sans suppression de carte", async () => {
  const ctx = setupCore();
  const identity = await createVerifiedIdentity(ctx, {
    email: "vote@example.test",
    vote: "up",
    pseudo: "Camille",
  });
  const headers = { cookie: identity.cookie };

  const change = await apiFetch(ctx.api, "/api/vote", {
    method: "POST",
    json: { vote: "down" },
    headers,
  });
  assert.equal(change.status, 200);
  assert.equal(change.data.up, 0);
  assert.equal(change.data.down, 1);
  assert.equal(change.data.myVote, "down");
  assert.equal(change.data.card.number, identity.card.number);
  assert.equal(change.data.card.pseudo, "Camille");
  assert.equal(change.data.card.confirmedAt, identity.card.confirmedAt);
  assert.equal(change.data.card.active, true);

  const removed = await apiFetch(ctx.api, "/api/vote", {
    method: "POST",
    json: { vote: "none" },
    headers,
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.data.total, 0);
  assert.equal(removed.data.myVote, null);
  assert.equal(removed.data.card.number, identity.card.number);
  assert.equal(removed.data.card.active, true);
  assert.ok(await ctx.blobs.get(`card/${sha256("vote@example.test")}`));

  const get = await apiFetch(ctx.api, "/api/vote", { headers });
  assert.equal(get.data.verified, true);
  assert.equal(get.data.method, "email");
  assert.equal(get.data.email, "vote@example.test");
  assert.deepEqual(get.data.card, removed.data.card);

  const anonymous = await apiFetch(ctx.api, "/api/vote");
  assert.equal(anonymous.data.verified, false);
  assert.equal(anonymous.data.card, null);
  assert.equal(anonymous.data.total, 0);

  const refused = await apiFetch(ctx.api, "/api/vote", {
    method: "POST",
    json: { vote: "up" },
  });
  assert.equal(refused.status, 403);

  const badVote = await apiFetch(ctx.api, "/api/vote", {
    method: "POST",
    json: { vote: "maybe" },
    headers,
  });
  assert.equal(badVote.status, 400);
});

test("GET /api/vote et /api/card : votant officiel legacy sans carte backfillé, cookie compte accepté", async () => {
  const ctx = setupCore();
  const email = "compte-legacy@example.test";
  const password = "motdepasse-solide";
  const register = await apiFetch(ctx.api, "/api/account/register", {
    method: "POST",
    json: { email, password },
  });
  assert.equal(register.status, 200);
  assert.equal(register.data.ok, true);
  assert.equal(register.data.email, email);
  const accountCookie = cookiePair(register.response);
  assert.match(accountCookie, /^miles_account=/);

  const duplicate = await apiFetch(ctx.api, "/api/account/register", {
    method: "POST",
    json: { email, password },
  });
  assert.equal(duplicate.status, 409);

  const me = await apiFetch(ctx.api, "/api/account/me", {
    headers: { cookie: accountCookie },
  });
  assert.equal(me.status, 200);
  assert.deepEqual(me.data, { account: { email } });

  const stamp = 1_700_123_456_000;
  const hash = sha256(email);
  await ctx.blobs.set(
    `official/${hash}/${String(stamp).padStart(13, "0")}-abcdef-u`,
    "1",
  );

  const vote = await apiFetch(ctx.api, "/api/vote", {
    headers: { cookie: accountCookie },
  });
  assert.equal(vote.status, 200);
  assert.equal(vote.data.verified, true);
  assert.equal(vote.data.method, "account");
  assert.equal(vote.data.email, email);
  assert.equal(vote.data.myVote, "up");
  assert.equal(vote.data.total, 1);
  assert.equal(vote.data.card.confirmedAt, stamp);
  assert.match(vote.data.card.number, CARD_RE);
  assert.equal(vote.data.card.pseudo, null);
  assert.ok(!JSON.stringify(vote.data.card).includes(email));

  const cardRes = await apiFetch(ctx.api, "/api/card", {
    headers: { cookie: accountCookie },
  });
  assert.equal(cardRes.status, 200);
  assert.deepEqual(cardRes.data.card, vote.data.card);

  const logout = await apiFetch(ctx.api, "/api/account/logout", {
    method: "POST",
    headers: { cookie: accountCookie },
  });
  assert.equal(logout.status, 200);
  assert.match(setCookieHeader(logout.response), /Max-Age=0/);

  const login = await apiFetch(ctx.api, "/api/account/login", {
    method: "POST",
    json: { email, password },
  });
  assert.equal(login.status, 200);
  assert.match(cookiePair(login.response), /^miles_account=/);

  const badLogin = await apiFetch(ctx.api, "/api/account/login", {
    method: "POST",
    json: { email, password: "mauvais" },
  });
  assert.equal(badLogin.status, 401);
});

test("GET /api/card : null sans cookie, carte sans e-mail avec cookie", async () => {
  const ctx = setupCore();
  const anonymous = await apiFetch(ctx.api, "/api/card");
  assert.equal(anonymous.status, 200);
  assert.deepEqual(anonymous.data, { card: null });

  const identity = await createVerifiedIdentity(ctx, {
    email: "carte@example.test",
    vote: "up",
    pseudo: "Nina",
  });
  const withCookie = await apiFetch(ctx.api, "/api/card", {
    headers: { cookie: identity.cookie },
  });
  assert.equal(withCookie.status, 200);
  assert.deepEqual(withCookie.data.card, identity.card);
  assert.ok(!JSON.stringify(withCookie.data).includes("carte@example.test"));
});

test("POST /api/card/pseudo : authentification, validation, modification et effacement", async () => {
  const ctx = setupCore();
  const identity = await createVerifiedIdentity(ctx, {
    email: "pseudo@example.test",
    vote: "up",
    pseudo: "Alice",
  });
  const headers = { cookie: identity.cookie };

  const anonymous = await apiFetch(ctx.api, "/api/card/pseudo", {
    method: "POST",
    json: { pseudo: "Bob" },
  });
  assert.equal(anonymous.status, 403);

  ctx.clock.t += 1000;
  const updated = await apiFetch(ctx.api, "/api/card/pseudo", {
    method: "POST",
    json: { pseudo: "  Bob  " },
    headers,
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.ok, true);
  assert.equal(updated.data.card.pseudo, "Bob");
  assert.equal(updated.data.card.number, identity.card.number);
  assert.equal(updated.data.card.confirmedAt, identity.card.confirmedAt);
  const stored = JSON.parse(await ctx.blobs.get(`card/${sha256("pseudo@example.test")}`));
  assert.equal(stored.updatedAt, ctx.clock.t);
  assert.ok(!JSON.stringify(updated.data).includes("pseudo@example.test"));

  const cleared = await apiFetch(ctx.api, "/api/card/pseudo", {
    method: "POST",
    json: { pseudo: "" },
    headers,
  });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.card.pseudo, null);

  const clearedNull = await apiFetch(ctx.api, "/api/card/pseudo", {
    method: "POST",
    json: { pseudo: null },
    headers,
  });
  assert.equal(clearedNull.status, 200);
  assert.equal(clearedNull.data.card.pseudo, null);

  for (const pseudo of ["x", "x".repeat(25), "A\u0000B", "<script>alert(1)</script>"]) {
    const bad = await apiFetch(ctx.api, "/api/card/pseudo", {
      method: "POST",
      json: { pseudo },
      headers,
    });
    assert.equal(bad.status, 400, JSON.stringify(pseudo));
  }

  const noCard = await createVerifiedAccountOnly(ctx, "sans-carte@example.test");
  const missing = await apiFetch(ctx.api, "/api/card/pseudo", {
    method: "POST",
    json: { pseudo: "Zoé" },
    headers: { cookie: noCard },
  });
  assert.equal(missing.status, 404);
});

async function createVerifiedAccountOnly(ctx, email) {
  // Vérification d'identité sans vote : le cookie existe mais aucune carte.
  const { createApi } = await import("../netlify/functions/lib/api-core.mjs");
  assert.equal(typeof createApi, "function");
  const token = "b".repeat(48);
  const hash = sha256(email);
  await ctx.blobs.set(
    `pending-action/${sha256(token)}`,
    JSON.stringify({
      kind: "identity",
      emailHash: hash,
      email,
      exp: ctx.clock.t + 60_000,
      createdAt: ctx.clock.t,
    }),
  );
  const res = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(res.status, 200);
  return cookiePair(res.response);
}

test("POST /api/card/recover : réponse générique identique, jeton haché sans e-mail, quota et échec silencieux", async () => {
  const ctx = setupCore();
  await createVerifiedIdentity(ctx, {
    email: "retrouver@example.test",
    vote: "up",
    pseudo: "Camille",
  });
  const callsBefore = ctx.fetchImpl.calls.length;
  const existing = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: " Retrouver@Example.test " },
  });
  assert.equal(existing.status, 200);
  assert.deepEqual(existing.data, {
    ok: true,
    message:
      "Si un soutien existe pour cette adresse, un e-mail de récupération vient d'être envoyé.",
  });
  assert.equal(ctx.fetchImpl.calls.length, callsBefore + 1);
  const call = ctx.fetchImpl.calls[ctx.fetchImpl.calls.length - 1];
  const token = extractToken(call.body.textContent, "recuperation");
  assert.ok(call.body.textContent.includes(`${SITE_ORIGIN}/soutenir?recuperation=${token}`));
  const keys = ctx.blobs.keys("card-recover/");
  assert.deepEqual(keys, [`card-recover/${sha256(token)}`]);
  const record = JSON.parse(await ctx.blobs.get(keys[0]));
  assert.deepEqual(Object.keys(record).sort(), ["createdAt", "emailHash", "exp"]);
  assert.equal(record.emailHash, sha256("retrouver@example.test"));
  assert.equal(record.exp, ctx.clock.t + 30 * 60_000);
  assert.ok(!JSON.stringify(record).includes("retrouver@example.test"));

  const unknown = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "inconnu@example.test" },
  });
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.data, existing.data);
  assert.equal(ctx.fetchImpl.calls.length, callsBefore + 1);

  // Throttle silencieux : même réponse, pas de nouvel envoi.
  const repeated = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "retrouver@example.test" },
  });
  assert.equal(repeated.status, 200);
  assert.deepEqual(repeated.data, existing.data);
  assert.equal(ctx.fetchImpl.calls.length, callsBefore + 1);

  const invalidEmail = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "invalide" },
  });
  assert.equal(invalidEmail.status, 400);

  const failing = setupCore();
  await createVerifiedIdentity(failing, { email: "panne@example.test", vote: "up" });
  const calls = failing.fetchImpl.calls.length;
  failing.fetchImpl.state.fail = true;
  const failedSend = await apiFetch(failing.api, "/api/card/recover", {
    method: "POST",
    json: { email: "panne@example.test" },
  });
  assert.equal(failedSend.status, 200);
  assert.equal(
    failedSend.data.message,
    "Si un soutien existe pour cette adresse, un e-mail de récupération vient d'être envoyé.",
  );
  assert.equal(failing.fetchImpl.calls.length, calls + 1);
  assert.equal(failing.blobs.keys("card-recover/").length, 0);
  assert.ok(failing.logs.length > 0);
});

test("POST /api/card/recover/confirm : erreurs et récupération de la carte avec cookie minimisé", async () => {
  const ctx = setupCore();
  const identity = await createVerifiedIdentity(ctx, {
    email: "recup@example.test",
    vote: "up",
    pseudo: "Camille",
  });
  const invalid = await apiFetch(ctx.api, "/api/card/recover/confirm", {
    method: "POST",
    json: { token: "zz" },
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.code, "invalid");

  const unknown = await apiFetch(ctx.api, "/api/card/recover/confirm", {
    method: "POST",
    json: { token: "e".repeat(48) },
  });
  assert.equal(unknown.status, 410);
  assert.equal(unknown.data.code, "used");

  const recover1 = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "recup@example.test" },
  });
  assert.equal(recover1.status, 200);
  const token1 = extractToken(
    ctx.fetchImpl.calls[ctx.fetchImpl.calls.length - 1].body.textContent,
    "recuperation",
  );
  ctx.clock.t += 30 * 60_000 + 1;
  const expired = await apiFetch(ctx.api, "/api/card/recover/confirm", {
    method: "POST",
    json: { token: token1 },
  });
  assert.equal(expired.status, 410);
  assert.equal(expired.data.code, "expired");
  assert.equal(ctx.blobs.keys("card-recover/").length, 0);

  // Nouvelle demande après expiration (throttle réinitialisé par le temps).
  ctx.clock.t += 60_000;
  await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "recup@example.test" },
  });
  const token2 = extractToken(
    ctx.fetchImpl.calls[ctx.fetchImpl.calls.length - 1].body.textContent,
    "recuperation",
  );
  const confirmed = await apiFetch(ctx.api, "/api/card/recover/confirm", {
    method: "POST",
    json: { token: token2 },
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.ok, true);
  assert.deepEqual(confirmed.data.card, identity.card);
  const cookie = cookiePair(confirmed.response);
  assert.match(cookie, /^miles_verified=/);
  assert.equal(ctx.blobs.keys("card-recover/").length, 0);

  const replay = await apiFetch(ctx.api, "/api/card/recover/confirm", {
    method: "POST",
    json: { token: token2 },
  });
  assert.equal(replay.status, 410);
  assert.equal(replay.data.code, "used");

  const card = await apiFetch(ctx.api, "/api/card", { headers: { cookie } });
  assert.equal(card.status, 200);
  assert.deepEqual(card.data.card, identity.card);

  const vote = await apiFetch(ctx.api, "/api/vote", { headers: { cookie } });
  assert.equal(vote.data.verified, true);
  assert.equal(vote.data.method, "email");
  assert.equal(vote.data.email, null);
  assert.equal(vote.data.myVote, "up");
  assert.equal(vote.data.card.number, identity.card.number);

  const renamed = await apiFetch(ctx.api, "/api/card/pseudo", {
    method: "POST",
    json: { pseudo: "Camille R." },
    headers: { cookie },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.card.pseudo, "Camille R.");

  // Récupération d'un votant officiel sans carte : backfill à la confirmation.
  const legacyEmail = "legacy-recover@example.test";
  const stamp = 1_650_000_000_000;
  await ctx.blobs.set(
    `official/${sha256(legacyEmail)}/${String(stamp).padStart(13, "0")}-123abc-u`,
    "1",
  );
  const recoverLegacy = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: legacyEmail },
  });
  assert.equal(recoverLegacy.status, 200);
  const legacyToken = extractToken(
    ctx.fetchImpl.calls[ctx.fetchImpl.calls.length - 1].body.textContent,
    "recuperation",
  );
  const legacyConfirm = await apiFetch(ctx.api, "/api/card/recover/confirm", {
    method: "POST",
    json: { token: legacyToken },
  });
  assert.equal(legacyConfirm.status, 200);
  assert.equal(legacyConfirm.data.card.confirmedAt, stamp);
  assert.match(legacyConfirm.data.card.number, CARD_RE);
});

test("POST /api/identity/request et /api/identity/confirm : jeton haché, cookie et usage unique", async () => {
  const ctx = setupCore();
  const request = await apiFetch(ctx.api, "/api/identity/request", {
    method: "POST",
    json: { email: "identite@example.test" },
  });
  assert.equal(request.status, 200);
  assert.equal(request.data.ok, true);
  assert.equal(request.data.sent, true);
  assert.equal(request.data.email, "identite@example.test");
  assert.equal(typeof request.data.expiresAt, "number");
  assert.equal(request.data.localVerifyUrl, undefined);
  const call = ctx.fetchImpl.calls[0];
  const token = extractToken(call.body.textContent, "verification");
  assert.ok(call.body.textContent.includes(`${SITE_ORIGIN}/soutenir?verification=${token}`));
  assert.equal(ctx.blobs.keys("pending-action/").length, 1);
  const key = `pending-action/${sha256(token)}`;
  assert.ok(await ctx.blobs.get(key));
  const record = JSON.parse(await ctx.blobs.get(key));
  assert.equal(record.kind, "identity");
  assert.equal(record.emailHash, sha256("identite@example.test"));
  assert.equal(record.email, "identite@example.test");
  assert.equal(record.exp, ctx.clock.t + 30 * 60_000);

  const invalid = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token: "court" },
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.code, "invalid");

  const unknown = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token: "d".repeat(48) },
  });
  assert.equal(unknown.status, 410);
  assert.equal(unknown.data.code, "used");

  const confirmed = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(confirmed.status, 200);
  assert.deepEqual(confirmed.data, { ok: true, ideaSubmitted: false });
  const cookie = cookiePair(confirmed.response);
  assert.match(cookie, /^miles_verified=/);
  assert.equal(ctx.blobs.keys("pending-action/").length, 0);

  const replay = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(replay.status, 410);
  assert.equal(replay.data.code, "used");

  const verified = await apiFetch(ctx.api, "/api/vote", { headers: { cookie } });
  assert.equal(verified.data.verified, true);
  assert.equal(verified.data.email, "identite@example.test");

  const expiredReq = await apiFetch(ctx.api, "/api/identity/request", {
    method: "POST",
    json: { email: "expire-identite@example.test" },
  });
  assert.equal(expiredReq.status, 200);
  const expiredToken = extractToken(
    ctx.fetchImpl.calls[ctx.fetchImpl.calls.length - 1].body.textContent,
    "verification",
  );
  ctx.clock.t += 30 * 60_000 + 1;
  const expired = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token: expiredToken },
  });
  assert.equal(expired.status, 410);
  assert.equal(expired.data.code, "expired");
  assert.equal(ctx.blobs.keys("pending-action/").length, 0);
});

test("POST /api/ideas : validations strictes, taille JSON 8 Kio et nettoyage", async () => {
  const ctx = setupCore();
  const validTitle = "Une idée solide";
  const validBody = "Un texte suffisamment long pour être accepté par la validation.";
  const cases = [
    [{ title: "abc", body: validBody, email: "a@example.test" }, 400],
    [{ title: "x".repeat(121), body: validBody, email: "a@example.test" }, 400],
    [{ title: validTitle, body: "trop court", email: "a@example.test" }, 400],
    [{ title: validTitle, body: "x".repeat(2001), email: "a@example.test" }, 400],
    [{ title: validTitle, body: validBody, pseudo: "x", email: "a@example.test" }, 400],
    [{ title: validTitle, body: validBody, pseudo: "<b>bad</b>", email: "a@example.test" }, 400],
    [{ title: validTitle, body: validBody }, 400],
  ];
  for (const [payload, expected] of cases) {
    const res = await apiFetch(ctx.api, "/api/ideas", { method: "POST", json: payload });
    assert.equal(res.status, expected, JSON.stringify(payload).slice(0, 120));
  }

  const noContentType = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    body: JSON.stringify({ title: validTitle, body: validBody }),
  });
  assert.equal(noContentType.status, 415);

  const badJson = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(badJson.status, 400);

  const tooBig = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: validTitle, body: validBody, padding: "x".repeat(9000) }),
  });
  assert.equal(tooBig.status, 413);

  assert.equal(ctx.blobs.keys("ideas/").length, 0);
  assert.equal(ctx.fetchImpl.calls.length, 0);
});

test("POST /api/ideas : identité vérifiée crée une idée en attente non publiée", async () => {
  const ctx = setupCore();
  const identity = await createVerifiedIdentity(ctx, {
    email: "auteur@example.test",
    vote: "up",
    pseudo: "Auteur",
  });
  const res = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    json: {
      title: "  Une   idée\npour MILES  ",
      body: "  Une description   assez longue\r\npour être acceptée.  ",
      pseudo: "  Auteur  ",
    },
    headers: { cookie: identity.cookie },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.submitted, true);
  assert.equal(res.data.pendingModeration, true);
  assert.equal(typeof res.data.message, "string");
  assert.ok(!("verificationRequired" in res.data));

  const keys = ctx.blobs.keys("ideas/");
  assert.equal(keys.length, 1);
  const idea = JSON.parse(await ctx.blobs.get(keys[0]));
  assert.match(idea.id, /^[A-Za-z0-9_-]{8,32}$/);
  assert.equal(idea.title, "Une idée pour MILES");
  assert.equal(idea.body, "Une description assez longue\npour être acceptée.");
  assert.equal(idea.pseudo, "Auteur");
  assert.equal(idea.status, "a_letude");
  assert.equal(idea.moderation, "pending");
  assert.equal(idea.published, false);
  assert.equal(idea.publishedAt, null);
  assert.equal(idea.officialResponse, null);
  assert.equal(idea.createdAt, ctx.clock.t);
  assert.equal(idea.updatedAt, ctx.clock.t);
  assert.ok(!JSON.stringify(idea).includes("auteur@example.test"));
  assert.ok(!("authorHash" in idea));
  assert.ok(!("email" in idea));

  const publicList = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(publicList.status, 200);
  assert.equal(publicList.data.total, 0);
  assert.deepEqual(publicList.data.ideas, []);
  assert.equal(publicList.data.pageSize, 30);
});

test("POST /api/ideas : quota 24 h par identité vérifiée", async () => {
  const ctx = setupCore();
  const identity = await createVerifiedIdentity(ctx, {
    email: "quota@example.test",
    vote: "up",
  });
  const payload = {
    title: "Première idée test",
    body: "Une description suffisamment longue pour passer la validation.",
    pseudo: "Auteur",
  };
  const first = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    json: payload,
    headers: { cookie: identity.cookie },
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.submitted, true);

  const second = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    json: { ...payload, title: "Deuxième idée test" },
    headers: { cookie: identity.cookie },
  });
  assert.equal(second.status, 429);
  assert.equal(second.data.code, "idea_quota");
  assert.ok(Number(second.headers.get("retry-after")) > 0);
  assert.equal(ctx.blobs.keys("ideas/").length, 1);
  assert.equal(ctx.blobs.keys("idea-quota/").length, 1);

  const other = await createVerifiedIdentity(ctx, {
    email: "autre@example.test",
    vote: "down",
  });
  const third = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    json: payload,
    headers: { cookie: other.cookie },
  });
  assert.equal(third.status, 200);
  assert.equal(ctx.blobs.keys("ideas/").length, 2);

  ctx.clock.t += 24 * 60 * 60_000;
  const after = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    json: { ...payload, title: "Idée du lendemain" },
    headers: { cookie: identity.cookie },
  });
  assert.equal(after.status, 200);
  assert.equal(ctx.blobs.keys("ideas/").length, 3);
});

test("POST /api/ideas sans cookie : vérification e-mail puis création après identity/confirm", async () => {
  const ctx = setupCore();
  const payload = {
    title: "Idée à vérifier",
    body: "Une description suffisamment longue pour passer la validation.",
    pseudo: "Camille",
    email: "idea@example.test",
  };
  const res = await apiFetch(ctx.api, "/api/ideas", { method: "POST", json: payload });
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.verificationRequired, true);
  assert.equal(typeof res.data.message, "string");
  assert.equal(res.data.localVerifyUrl, undefined);
  assert.equal(ctx.blobs.keys("ideas/").length, 0);

  assert.equal(ctx.fetchImpl.calls.length, 1);
  const call = ctx.fetchImpl.calls[0];
  const token = extractToken(call.body.textContent, "verification");
  assert.ok(call.body.textContent.includes(`${SITE_ORIGIN}/soutenir?verification=${token}`));
  const pendingKey = `pending-action/${sha256(token)}`;
  const pending = JSON.parse(await ctx.blobs.get(pendingKey));
  assert.equal(pending.kind, "idea");
  assert.equal(pending.email, "idea@example.test");
  assert.equal(pending.emailHash, sha256("idea@example.test"));
  assert.equal(pending.exp, ctx.clock.t + 30 * 60_000);
  assert.deepEqual(pending.idea, {
    title: "Idée à vérifier",
    body: "Une description suffisamment longue pour passer la validation.",
    pseudo: "Camille",
  });

  const confirmed = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(confirmed.status, 200);
  assert.deepEqual(confirmed.data, { ok: true, ideaSubmitted: true });
  const cookie = cookiePair(confirmed.response);
  assert.match(cookie, /^miles_verified=/);
  assert.equal(await ctx.blobs.get(pendingKey), null);

  const ideaKeys = ctx.blobs.keys("ideas/");
  assert.equal(ideaKeys.length, 1);
  const idea = JSON.parse(await ctx.blobs.get(ideaKeys[0]));
  assert.equal(idea.published, false);
  assert.equal(idea.moderation, "pending");
  assert.equal(idea.status, "a_letude");
  assert.equal(idea.title, payload.title);
  const list = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(list.data.total, 0);

  const replay = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(replay.status, 410);
  assert.equal(replay.data.code, "used");
});

test("POST /api/ideas sans cookie : quota 24 h après confirmation", async () => {
  const ctx = setupCore();
  const payload = {
    title: "Idée vérifiée quota",
    body: "Une description suffisamment longue pour passer la validation.",
    email: "quota-verif@example.test",
  };
  const first = await apiFetch(ctx.api, "/api/ideas", { method: "POST", json: payload });
  assert.equal(first.status, 200);
  assert.equal(first.data.verificationRequired, true);
  const token = extractToken(ctx.fetchImpl.calls[0].body.textContent, "verification");
  const confirmed = await apiFetch(ctx.api, "/api/identity/confirm", {
    method: "POST",
    json: { token },
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.ideaSubmitted, true);
  const callsAfterConfirm = ctx.fetchImpl.calls.length;

  const second = await apiFetch(ctx.api, "/api/ideas", { method: "POST", json: payload });
  assert.equal(second.status, 429);
  assert.equal(second.data.code, "idea_quota");
  assert.equal(ctx.fetchImpl.calls.length, callsAfterConfirm);
  assert.equal(ctx.blobs.keys("ideas/").length, 1);
});

test("GET /api/ideas : seules les idées publiées, filtres, tri, soutien et aucun e-mail", async () => {
  const ctx = setupCore();
  const email = "supporter@example.test";
  const identity = await createVerifiedIdentity(ctx, {
    email,
    vote: "up",
    pseudo: "Supporter",
  });
  const hash = sha256(email);
  await seedIdea(ctx.blobs, {
    id: ideaId(1),
    title: "Idée récente",
    publishedAt: 3000,
    createdAt: 1000,
    officialResponse: null,
  });
  await seedIdea(ctx.blobs, {
    id: ideaId(2),
    title: "Idée retenue",
    status: "retenue",
    publishedAt: 2000,
    createdAt: 900,
    officialResponse: { text: "Réponse officielle", at: 2500 },
  });
  await seedIdea(ctx.blobs, {
    id: ideaId(3),
    title: "Idée en attente",
    moderation: "pending",
    published: false,
    publishedAt: null,
  });
  await seedIdea(ctx.blobs, {
    id: ideaId(4),
    title: "Idée refusée",
    moderation: "refused",
    published: true,
  });
  await seedIdea(ctx.blobs, {
    id: ideaId(5),
    title: "Idée dépubliée",
    moderation: "published",
    published: false,
  });
  await ctx.blobs.set(`idea-support/${ideaId(1)}/${hash}`, "1");
  await ctx.blobs.set(`idea-support/${ideaId(1)}/${"a".repeat(64)}`, "1");
  await ctx.blobs.set(`idea-support/${ideaId(2)}/${"b".repeat(64)}`, "1");

  const anonymous = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(anonymous.status, 200);
  assert.equal(anonymous.data.total, 2);
  assert.equal(anonymous.data.page, 1);
  assert.equal(anonymous.data.pageSize, 30);
  assert.equal(anonymous.data.hasMore, false);
  assert.deepEqual(
    anonymous.data.ideas.map((idea) => idea.id),
    [ideaId(1), ideaId(2)],
  );
  const first = anonymous.data.ideas[0];
  assert.deepEqual(Object.keys(first).sort(), [
    "body",
    "createdAt",
    "id",
    "officialResponse",
    "pseudo",
    "publishedAt",
    "status",
    "supportCount",
    "supportedByMe",
    "title",
  ]);
  assert.equal(first.supportCount, 2);
  assert.equal(first.supportedByMe, false);
  assert.equal(first.pseudo, null);
  assert.equal(first.status, "a_letude");
  assert.equal(anonymous.data.ideas[1].officialResponse.text, "Réponse officielle");
  assert.equal(anonymous.data.ideas[1].officialResponse.at, 2500);
  assert.ok(!anonymous.text.includes("@"));
  assert.ok(!anonymous.text.includes(email));

  const withCookie = await apiFetch(ctx.api, "/api/ideas", {
    headers: { cookie: identity.cookie },
  });
  assert.equal(withCookie.data.ideas.find((idea) => idea.id === ideaId(1)).supportedByMe, true);
  assert.equal(withCookie.data.ideas.find((idea) => idea.id === ideaId(2)).supportedByMe, false);
  assert.ok(!withCookie.text.includes(email));

  const filtered = await apiFetch(ctx.api, "/api/ideas?statut=retenue");
  assert.equal(filtered.data.total, 1);
  assert.equal(filtered.data.ideas[0].id, ideaId(2));

  const bySupport = await apiFetch(ctx.api, "/api/ideas?tri=soutenues");
  assert.deepEqual(
    bySupport.data.ideas.map((idea) => idea.id),
    [ideaId(1), ideaId(2)],
  );

  for (const query of ["statut=inconnu", "tri=hasard", "page=0", "page=abc"]) {
    const bad = await apiFetch(ctx.api, `/api/ideas?${query}`);
    assert.equal(bad.status, 400, query);
  }
});

test("GET /api/ideas : pagination 30 par page et hasMore", async () => {
  const ctx = setupCore();
  for (let index = 1; index <= 35; index += 1) {
    await seedIdea(ctx.blobs, {
      id: ideaId(index),
      title: `Idée numéro ${index}`,
      createdAt: 1000 + index,
      publishedAt: 1000 + index,
    });
  }
  const page1 = await apiFetch(ctx.api, "/api/ideas?page=1");
  assert.equal(page1.status, 200);
  assert.equal(page1.data.total, 35);
  assert.equal(page1.data.ideas.length, 30);
  assert.equal(page1.data.hasMore, true);
  assert.equal(page1.data.pageSize, 30);
  assert.equal(page1.data.ideas[0].id, ideaId(35));

  const page2 = await apiFetch(ctx.api, "/api/ideas?page=2");
  assert.equal(page2.data.ideas.length, 5);
  assert.equal(page2.data.hasMore, false);
  assert.equal(page2.data.page, 2);

  const page3 = await apiFetch(ctx.api, "/api/ideas?page=3");
  assert.equal(page3.data.ideas.length, 0);
  assert.equal(page3.data.hasMore, false);
});

test("POST /api/ideas/<id>/support : identité requise, booléen, idées publiées uniquement, idempotence", async () => {
  const ctx = setupCore();
  const first = await createVerifiedIdentity(ctx, {
    email: "un@example.test",
    vote: "up",
  });
  const second = await createVerifiedIdentity(ctx, {
    email: "deux@example.test",
    vote: "down",
  });
  const published = await seedIdea(ctx.blobs, { id: ideaId(1) });
  await seedIdea(ctx.blobs, {
    id: ideaId(2),
    published: false,
    moderation: "pending",
    publishedAt: null,
  });
  await seedIdea(ctx.blobs, {
    id: ideaId(3),
    moderation: "refused",
    published: true,
  });

  const anonymous = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: true },
  });
  assert.equal(anonymous.status, 403);

  const badType = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: "oui" },
    headers: { cookie: first.cookie },
  });
  assert.equal(badType.status, 400);

  const supported = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: true },
    headers: { cookie: first.cookie },
  });
  assert.equal(supported.status, 200);
  assert.deepEqual(supported.data, { ok: true, supported: true, supportCount: 1 });
  const supportKey = `idea-support/${published.id}/${sha256("un@example.test")}`;
  assert.equal(await ctx.blobs.get(supportKey), "1");

  const idempotent = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: true },
    headers: { cookie: first.cookie },
  });
  assert.equal(idempotent.data.supportCount, 1);

  const secondSupport = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: true },
    headers: { cookie: second.cookie },
  });
  assert.equal(secondSupport.data.supportCount, 2);

  const list = await apiFetch(ctx.api, "/api/ideas", {
    headers: { cookie: first.cookie },
  });
  assert.equal(list.data.ideas[0].supportCount, 2);
  assert.equal(list.data.ideas[0].supportedByMe, true);

  const removed = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: false },
    headers: { cookie: first.cookie },
  });
  assert.deepEqual(removed.data, { ok: true, supported: false, supportCount: 1 });
  assert.equal(await ctx.blobs.get(supportKey), null);

  const removedAgain = await apiFetch(ctx.api, `/api/ideas/${published.id}/support`, {
    method: "POST",
    json: { support: false },
    headers: { cookie: first.cookie },
  });
  assert.equal(removedAgain.data.supportCount, 1);

  for (const hiddenId of [ideaId(2), ideaId(3), ideaId(99)]) {
    const hidden = await apiFetch(ctx.api, `/api/ideas/${hiddenId}/support`, {
      method: "POST",
      json: { support: true },
      headers: { cookie: first.cookie },
    });
    assert.equal(hidden.status, 404, hiddenId);
  }
});

test("Admin : jeton Bearer obligatoire, absence de variable = 401, comparaison stricte", async () => {
  const noTokenEnv = setupCore({ ADMIN_MODERATION_TOKEN: undefined });
  const noVar = await apiFetch(noTokenEnv.api, "/api/admin/ideas", {
    headers: { authorization: "Bearer tout-et-nimporte" },
  });
  assert.equal(noVar.status, 401);
  const emptyVar = setupCore({ ADMIN_MODERATION_TOKEN: "" });
  const empty = await apiFetch(emptyVar.api, "/api/admin/ideas", {
    headers: { authorization: "Bearer " },
  });
  assert.equal(empty.status, 401);

  const ctx = setupCore();
  const missing = await apiFetch(ctx.api, "/api/admin/ideas");
  assert.equal(missing.status, 401);
  const wrong = await apiFetch(ctx.api, "/api/admin/ideas", {
    headers: { authorization: "Bearer mauvais-jeton" },
  });
  assert.equal(wrong.status, 401);
  const wrongPost = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "refuser" },
    headers: { authorization: "Bearer mauvais-jeton" },
    origin: null,
  });
  assert.equal(wrongPost.status, 401);

  const ok = await apiFetch(ctx.api, "/api/admin/ideas", {
    headers: { authorization: "Bearer admin-secret-token" },
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data, { ideas: [] });

  const wrongMethod = await apiFetch(ctx.api, "/api/admin/ideas", {
    method: "POST",
    json: {},
    headers: { authorization: "Bearer admin-secret-token" },
  });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "GET");
});

test("Admin : file, actions publier/refuser/modifier/statut/reponse/depublier et journal d'audit", async () => {
  const ctx = setupCore({ ADMIN_MODERATION_TOKEN: "jeton-admin" });
  const auth = { authorization: "Bearer jeton-admin" };
  const pending = await seedIdea(ctx.blobs, {
    id: ideaId(1),
    title: "Idée en attente",
    published: false,
    moderation: "pending",
    publishedAt: null,
    createdAt: 100,
  });
  const pending2 = await seedIdea(ctx.blobs, {
    id: ideaId(2),
    title: "Deuxième idée",
    published: false,
    moderation: "pending",
    publishedAt: null,
    createdAt: 200,
  });
  const refusedSeed = await seedIdea(ctx.blobs, {
    id: ideaId(3),
    title: "Idée refusée",
    moderation: "refused",
    published: false,
    publishedAt: null,
    createdAt: 300,
  });
  assert.ok(pending && pending2 && refusedSeed);

  const queue = await apiFetch(ctx.api, "/api/admin/ideas?etat=en_attente", { headers: auth });
  assert.equal(queue.status, 200);
  assert.deepEqual(
    queue.data.ideas.map((idea) => idea.id),
    [ideaId(2), ideaId(1)],
  );
  const first = queue.data.ideas[0];
  assert.deepEqual(Object.keys(first).sort(), [
    "body",
    "createdAt",
    "id",
    "moderation",
    "officialResponse",
    "pseudo",
    "published",
    "publishedAt",
    "status",
    "supportCount",
    "title",
    "updatedAt",
  ]);
  assert.ok(!queue.text.includes("@"));
  assert.ok(!("email" in first));

  const all = await apiFetch(ctx.api, "/api/admin/ideas?etat=toutes", { headers: auth });
  assert.equal(all.data.ideas.length, 3);
  const badEtat = await apiFetch(ctx.api, "/api/admin/ideas?etat=autre", { headers: auth });
  assert.equal(badEtat.status, 400);

  const publish = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "publier" },
    headers: auth,
  });
  assert.equal(publish.status, 200);
  assert.equal(publish.data.ok, true);
  assert.equal(publish.data.idea.published, true);
  assert.equal(publish.data.idea.moderation, "published");
  assert.equal(publish.data.idea.status, "a_letude");
  assert.equal(publish.data.idea.publishedAt, ctx.clock.t);

  const publicAfterPublish = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(publicAfterPublish.data.total, 1);
  assert.equal(publicAfterPublish.data.ideas[0].id, ideaId(1));

  const publishStatus = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(2)}`, {
    method: "POST",
    json: { action: "publier", status: "retenue" },
    headers: auth,
  });
  assert.equal(publishStatus.status, 200);
  assert.equal(publishStatus.data.idea.status, "retenue");

  const badStatus = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(2)}`, {
    method: "POST",
    json: { action: "publier", status: "invalide" },
    headers: auth,
  });
  assert.equal(badStatus.status, 400);

  const modify = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: {
      action: "modifier",
      title: "Titre modifié",
      body: "Description modifiée suffisamment longue pour être valide.",
      pseudo: "  Zoé  ",
    },
    headers: auth,
  });
  assert.equal(modify.status, 200);
  assert.equal(modify.data.idea.title, "Titre modifié");
  assert.equal(modify.data.idea.body, "Description modifiée suffisamment longue pour être valide.");
  assert.equal(modify.data.idea.pseudo, "Zoé");

  const badModify = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "modifier", title: "abc" },
    headers: auth,
  });
  assert.equal(badModify.status, 400);
  const emptyModify = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "modifier" },
    headers: auth,
  });
  assert.equal(emptyModify.status, 400);
  const clearPseudo = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "modifier", pseudo: "" },
    headers: auth,
  });
  assert.equal(clearPseudo.data.idea.pseudo, null);

  const statut = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "statut", status: "en_developpement" },
    headers: auth,
  });
  assert.equal(statut.status, 200);
  assert.equal(statut.data.idea.status, "en_developpement");
  const badStatut = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "statut", status: "fini" },
    headers: auth,
  });
  assert.equal(badStatut.status, 400);

  ctx.clock.t += 5000;
  const response = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "reponse", text: "  Merci pour cette idée !  " },
    headers: auth,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.idea.officialResponse, {
    text: "Merci pour cette idée !",
    at: ctx.clock.t,
  });
  const publicResponse = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(publicResponse.data.ideas[0].officialResponse.text, "Merci pour cette idée !");

  const clearResponse = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "reponse", text: "   " },
    headers: auth,
  });
  assert.equal(clearResponse.data.idea.officialResponse, null);

  const tooLongResponse = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "reponse", text: "x".repeat(2001) },
    headers: auth,
  });
  assert.equal(tooLongResponse.status, 400);

  const unpublication = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "depublier" },
    headers: auth,
  });
  assert.equal(unpublication.status, 200);
  assert.equal(unpublication.data.idea.published, false);
  const publicAfterUnpublish = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(publicAfterUnpublish.data.total, 1);
  assert.equal(publicAfterUnpublish.data.ideas[0].id, ideaId(2));

  const refuse = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(2)}`, {
    method: "POST",
    json: { action: "refuser" },
    headers: auth,
  });
  assert.equal(refuse.status, 200);
  assert.equal(refuse.data.idea.moderation, "refused");
  assert.equal(refuse.data.idea.published, false);
  const publicAfterRefuse = await apiFetch(ctx.api, "/api/ideas");
  assert.equal(publicAfterRefuse.data.total, 0);

  const publishedList = await apiFetch(ctx.api, "/api/admin/ideas?etat=publiees", { headers: auth });
  assert.equal(publishedList.data.ideas.length, 0);
  const allAgain = await apiFetch(ctx.api, "/api/admin/ideas?etat=toutes", { headers: auth });
  assert.equal(allAgain.data.ideas.length, 3);
  const refusedView = allAgain.data.ideas.find((idea) => idea.id === ideaId(3));
  assert.equal(refusedView.moderation, "refused");
  assert.equal(refusedView.published, false);

  const unknownAction = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(1)}`, {
    method: "POST",
    json: { action: "supprimer" },
    headers: auth,
  });
  assert.equal(unknownAction.status, 400);
  const missingIdea = await apiFetch(ctx.api, `/api/admin/ideas/${ideaId(999)}`, {
    method: "POST",
    json: { action: "publier" },
    headers: auth,
  });
  assert.equal(missingIdea.status, 404);

  const auditKeys = ctx.blobs.keys("audit-admin/");
  assert.ok(auditKeys.length > 0);
  for (const [, value] of ctx.blobs.entries("audit-admin/")) {
    assert.ok(!value.includes("@"));
    assert.ok(!value.includes("jeton-admin"));
  }
});

test("GET /api/vote/confirm : redirection 302 vers /soutenir?confirmation=<token>, sans HTML ni consommation", async () => {
  const ctx = setupCore();
  const token = "c".repeat(48);
  await ctx.blobs.set(
    `pending-vote/${sha256(token)}`,
    JSON.stringify({
      v: 2,
      emailHash: sha256("redir@example.test"),
      email: "redir@example.test",
      choice: "up",
      pseudo: null,
      exp: ctx.clock.t + 60_000,
      createdAt: ctx.clock.t,
    }),
  );
  const res = await apiFetch(ctx.api, `/api/vote/confirm?token=${token}`, { origin: null });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), `/soutenir?confirmation=${token}`);
  assert.equal(res.text, "");
  assert.ok(!res.headers.get("content-type")?.includes("text/html"));
  assert.ok(await ctx.blobs.get(`pending-vote/${sha256(token)}`));

  const wrongMethod = await apiFetch(ctx.api, "/api/vote/confirm", { method: "POST", json: {} });
  // POST existe : un corps vide/invalide renvoie une erreur JSON, jamais du HTML.
  assert.equal(wrongMethod.status, 400);
  assert.equal(wrongMethod.data.code, "invalid");
});

test("Sécurité : same-site sur POST, 405 + Allow, 415, 413, JSON invalide et route inconnue", async () => {
  const ctx = setupCore({ URL: "https://deploy.example.test" });
  const noOrigin = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
    origin: null,
  });
  assert.equal(noOrigin.status, 403);
  const evil = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
    origin: "https://evil.example",
  });
  assert.equal(evil.status, 403);
  const deployOrigin = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "a@example.test", vote: "up" },
    origin: "https://deploy.example.test",
  });
  assert.equal(deployOrigin.status, 200);

  const badMethod = await apiFetch(ctx.api, "/api/vote/request");
  assert.equal(badMethod.status, 405);
  assert.equal(badMethod.headers.get("allow"), "POST");

  const wrongType = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: JSON.stringify({ email: "a@example.test", vote: "up" }),
  });
  assert.equal(wrongType.status, 415);
  const badJson = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(badJson.status, 400);
  const tooBig = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "a@example.test", vote: "up", pad: "x".repeat(5000) }),
  });
  assert.equal(tooBig.status, 413);
  const arrayJson = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: [],
  });
  assert.equal(arrayJson.status, 400);

  const unknown = await apiFetch(ctx.api, "/api/route-inconnue");
  assert.equal(unknown.status, 404);
  assert.equal(typeof unknown.data.error, "string");

  const wrongMethodIdeas = await apiFetch(ctx.api, "/api/ideas/idee-00000001/support");
  assert.equal(wrongMethodIdeas.status, 405);
  assert.equal(wrongMethodIdeas.headers.get("allow"), "POST");
});

test("Parrainage et concours : routes legacy conservées", async () => {
  const ctx = setupCore();
  const invalidCode = await apiFetch(ctx.api, "/api/contest?code=abc");
  assert.equal(invalidCode.status, 400);
  const ref1 = await apiFetch(ctx.api, "/api/ref", {
    method: "POST",
    json: { code: "ABC234", visitor: "visiteur-0001" },
  });
  assert.equal(ref1.status, 200);
  assert.deepEqual(ref1.data, { ok: true, visits: 1 });
  const refSame = await apiFetch(ctx.api, "/api/ref", {
    method: "POST",
    json: { code: "ABC234", visitor: "visiteur-0001" },
  });
  assert.equal(refSame.data.visits, 1);
  const refOther = await apiFetch(ctx.api, "/api/ref", {
    method: "POST",
    json: { code: "ABC234", visitor: "visiteur-0002" },
  });
  assert.equal(refOther.data.visits, 2);
  const contest = await apiFetch(ctx.api, "/api/contest?code=ABC234");
  assert.equal(contest.status, 200);
  assert.deepEqual(contest.data, { visits: 2 });
});

test("Journaux : aucun e-mail, jeton ou clé API dans les logs d'erreur", async () => {
  const ctx = setupCore({ BREVO_API_KEY: "cle-tres-secrete" });
  const email = "secret-log@example.test";
  ctx.fetchImpl.state.throwError = true;
  const res = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email, vote: "up", pseudo: "Journal" },
  });
  assert.equal(res.status, 502);
  assert.ok(ctx.logs.length > 0);
  const allLogs = ctx.logs.join("\n");
  assert.ok(!allLogs.includes(email));
  assert.ok(!allLogs.includes("cle-tres-secrete"));
  assert.match(allLogs, /Brevo injoignable/);
  // Aucun jeton créé ne doit avoir fui dans les logs.
  assert.ok(!/[0-9a-f]{48}/.test(allLogs));

  ctx.fetchImpl.state.throwError = false;
  ctx.fetchImpl.state.status = 500;
  ctx.fetchImpl.state.fail = true;
  const refuse = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "autre-log@example.test", vote: "down" },
  });
  assert.equal(refuse.status, 502);
  const logs2 = ctx.logs.join("\n");
  assert.ok(!logs2.includes("autre-log@example.test"));
  assert.ok(!logs2.includes("cle-tres-secrete"));
});

test("localPreview : liens locaux renvoyés dans les réponses, aucun appel réseau Brevo", async () => {
  const ctx = setupCore({}, { localPreview: true });
  const request = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: { email: "local@example.test", vote: "up" },
  });
  assert.equal(request.status, 200);
  assert.equal(request.data.localConfirmUrl.startsWith("/soutenir?confirmation="), true);
  assert.equal(request.data.localConfirmUrl.includes("http"), false);
  assert.equal(ctx.fetchImpl.calls.length, 0);
  const token = request.data.localConfirmUrl.split("confirmation=")[1];
  const confirmed = await confirmVote(ctx, token);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.ok, true);

  const identityReq = await apiFetch(ctx.api, "/api/identity/request", {
    method: "POST",
    json: { email: "local-id@example.test" },
  });
  assert.equal(identityReq.data.localVerifyUrl.startsWith("/soutenir?verification="), true);

  const ideaReq = await apiFetch(ctx.api, "/api/ideas", {
    method: "POST",
    json: {
      title: "Idée locale",
      body: "Description locale suffisamment longue pour valider.",
      email: "local-idea@example.test",
    },
  });
  assert.equal(ideaReq.data.verificationRequired, true);
  assert.equal(ideaReq.data.localVerifyUrl.startsWith("/soutenir?verification="), true);

  const recoverKnown = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "local@example.test" },
  });
  assert.equal(recoverKnown.data.localRecoverUrl.startsWith("/soutenir?recuperation="), true);
  const recoverUnknown = await apiFetch(ctx.api, "/api/card/recover", {
    method: "POST",
    json: { email: "local-inconnu@example.test" },
  });
  assert.equal(recoverUnknown.data.localRecoverUrl, undefined);
  assert.equal(recoverUnknown.data.message, recoverKnown.data.message);
  assert.equal(ctx.fetchImpl.calls.length, 0);
});
