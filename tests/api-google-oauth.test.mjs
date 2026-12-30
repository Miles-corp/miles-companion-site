import test from "node:test";
import assert from "node:assert/strict";
import {
  apiFetch,
  createVerifiedIdentity,
  setCookieHeader,
  setupCore,
  sha256,
} from "./helpers/api-test-utils.mjs";

const CARD_RE =
  /^M-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const DEFAULT_REDIRECT_URI =
  "https://miles-companion.netlify.app/api/auth/google/callback";

const GOOGLE_ENV = {
  GOOGLE_CLIENT_ID: "google-client-id-test.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "google-client-secret-test",
  GOOGLE_REDIRECT_URI: "https://miles.test/api/auth/google/callback",
};

function createGoogleFetch(overrides = {}) {
  const state = {
    tokenStatus: 200,
    tokenBody: {
      access_token: "google-access-token-secret",
      token_type: "Bearer",
      expires_in: 3600,
      scope: "openid email profile",
    },
    tokenThrow: false,
    userinfoStatus: 200,
    userinfoBody: {
      sub: "1234567890",
      email: "  Camille@Example.COM ",
      email_verified: true,
      name: "Camille",
    },
    userinfoThrow: false,
    ...overrides,
  };
  const calls = [];
  const impl = async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    const body = typeof init.body === "string" ? init.body : null;
    if (url === "https://api.brevo.com/v3/smtp/email") {
      calls.push({
        url,
        method: (init.method || "GET").toUpperCase(),
        headers,
        body: body ? JSON.parse(body) : null,
        params: new URLSearchParams(),
      });
      return new Response(JSON.stringify({ messageId: "test-message-id" }), { status: 201 });
    }
    calls.push({
      url,
      method: (init.method || "GET").toUpperCase(),
      headers,
      body,
      params: new URLSearchParams(body || ""),
    });
    if (url === GOOGLE_TOKEN_ENDPOINT) {
      if (state.tokenThrow) throw new Error("network down");
      if (state.tokenStatus !== 200) {
        return new Response(JSON.stringify({ error: "invalid_grant" }), {
          status: state.tokenStatus,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify(state.tokenBody), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url === GOOGLE_USERINFO_ENDPOINT) {
      if (state.userinfoThrow) throw new Error("network down");
      if (state.userinfoStatus !== 200) {
        return new Response(JSON.stringify({ error: "invalid_token" }), {
          status: state.userinfoStatus,
        });
      }
      return new Response(JSON.stringify(state.userinfoBody), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    throw new Error(`URL Google inattendue : ${url}`);
  };
  impl.calls = calls;
  impl.state = state;
  return impl;
}

function allSetCookies(response) {
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers.getSetCookie();
  }
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}

function findCookie(response, name) {
  return allSetCookies(response).find((value) => value.startsWith(`${name}=`)) || "";
}

async function startGoogle(ctx, next = "vote", options = {}) {
  const result = await apiFetch(ctx.api, `/api/auth/google/start?next=${next}`, options);
  assert.equal(result.status, 302);
  const location = new URL(result.headers.get("location") || "");
  const state = location.searchParams.get("state");
  assert.match(state, /^[0-9a-f]{48}$/);
  const setCookie = setCookieHeader(result.response);
  const cookie = setCookie.split(";")[0];
  assert.equal(cookie, `miles_oauth_state=${state}`);
  return { result, location, state, setCookie, cookie };
}

function callbackPath({ code = "test-code", state, error } = {}) {
  const params = new URLSearchParams();
  if (code !== undefined && code !== null) params.set("code", code);
  if (state !== undefined && state !== null) params.set("state", state);
  if (error) params.set("error", error);
  return `/api/auth/google/callback?${params.toString()}`;
}

async function runCallback(ctx, options = {}) {
  const headers = {};
  if (options.cookie) headers.cookie = options.cookie;
  const result = await apiFetch(
    ctx.api,
    callbackPath(options),
    options.baseUrl ? { headers, baseUrl: options.baseUrl } : { headers },
  );
  return result;
}

function assertNoSecretLeak(ctx, extra = []) {
  const logs = ctx.logs.join(" ");
  const forbidden = [
    GOOGLE_ENV.GOOGLE_CLIENT_SECRET,
    "google-client-secret-test",
    "google-access-token-secret",
    "code-google-secret",
    ...extra,
  ];
  for (const value of forbidden) {
    assert.ok(!logs.includes(value), `fuite dans les logs : ${value}`);
  }
}

test("Google : inactif et invisible sans configuration complète", async () => {
  const inactiveCases = [
    {},
    { GOOGLE_CLIENT_ID: "identifiant-public-test" },
    { GOOGLE_CLIENT_SECRET: "secret-google-test" },
    {
      GOOGLE_CLIENT_ID: "identifiant-public-test",
      GOOGLE_CLIENT_SECRET: "secret-google-test",
      GOOGLE_REDIRECT_URI: "javascript:alert(1)",
    },
    {
      GOOGLE_CLIENT_ID: "identifiant-public-test",
      GOOGLE_CLIENT_SECRET: "secret-google-test",
      GOOGLE_REDIRECT_URI: "https://miles.test/callback\n",
    },
  ];
  for (const env of inactiveCases) {
    const ctx = setupCore(env);
    const vote = await apiFetch(ctx.api, "/api/vote");
    assert.equal(vote.status, 200);
    assert.equal(vote.data.googleAuth, false);

    const status = await apiFetch(ctx.api, "/api/auth/google/status");
    assert.equal(status.status, 200);
    assert.deepEqual(status.data, { googleAuth: false });

    for (const path of [
      "/api/auth/google/start?next=vote",
      "/api/auth/google/start?next=idea",
      "/api/auth/google/callback?code=abc&state=" + "a".repeat(48),
    ]) {
      const res = await apiFetch(ctx.api, path);
      assert.equal(res.status, 503, path);
      assert.equal(res.data.code, "google_unavailable");
      assert.equal(typeof res.data.error, "string");
      assert.equal(res.data.error.length > 10, true);
      assert.equal(res.headers.get("location"), null);
      assert.equal(allSetCookies(res.response).length, 0);
      assert.ok(!res.text.includes("secret-google-test"));
      assert.ok(!res.text.includes("identifiant-public-test"));
    }
    assert.equal(ctx.fetchImpl.calls.length, 0);
    assert.equal(ctx.blobs.keys("pending-action/").length, 0);
  }

  const ctx = setupCore({ ...GOOGLE_ENV });
  const vote = await apiFetch(ctx.api, "/api/vote");
  assert.equal(vote.status, 200);
  assert.equal(vote.data.googleAuth, true);
  const status = await apiFetch(ctx.api, "/api/auth/google/status");
  assert.equal(status.status, 200);
  assert.deepEqual(status.data, { googleAuth: true });
  assert.ok(!status.text.includes(GOOGLE_ENV.GOOGLE_CLIENT_SECRET));
  assert.ok(!status.text.includes(GOOGLE_ENV.GOOGLE_CLIENT_ID));
  assert.equal(ctx.fetchImpl.calls.length, 0);
});

test("Google start : redirection 302, state 24 octets lié à next, cookie HttpOnly et TTL 10 min", async () => {
  const ctx = setupCore({
    GOOGLE_CLIENT_ID: GOOGLE_ENV.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: GOOGLE_ENV.GOOGLE_CLIENT_SECRET,
  });
  const started = await startGoogle(ctx, "vote");
  assert.equal(started.location.origin + started.location.pathname, GOOGLE_AUTH_ENDPOINT);
  assert.equal(started.location.searchParams.get("client_id"), GOOGLE_ENV.GOOGLE_CLIENT_ID);
  assert.equal(started.location.searchParams.get("redirect_uri"), DEFAULT_REDIRECT_URI);
  assert.equal(started.location.searchParams.get("response_type"), "code");
  assert.equal(started.location.searchParams.get("scope"), "openid email profile");
  assert.equal(started.location.searchParams.get("state"), started.state);
  assert.equal(started.location.searchParams.get("prompt"), "select_account");
  assert.ok(!started.location.toString().includes(GOOGLE_ENV.GOOGLE_CLIENT_SECRET));
  assert.ok(!started.result.text.includes(GOOGLE_ENV.GOOGLE_CLIENT_SECRET));

  assert.match(started.setCookie, /^miles_oauth_state=[0-9a-f]{48};/);
  assert.match(started.setCookie, /Path=\//);
  assert.match(started.setCookie, /HttpOnly/);
  assert.match(started.setCookie, /SameSite=Lax/);
  assert.match(started.setCookie, /Max-Age=600/);
  assert.match(started.setCookie, /Secure/);
  assert.equal(started.result.headers.get("cache-control"), "no-store");

  const stateKey = `pending-action/oauth-google/${sha256(started.state)}`;
  const record = JSON.parse(await ctx.blobs.get(stateKey));
  assert.deepEqual(Object.keys(record).sort(), ["createdAt", "exp", "next"]);
  assert.equal(record.next, "vote");
  assert.equal(record.exp, ctx.clock.t + 10 * 60_000);
  assert.equal(record.createdAt, ctx.clock.t);
  assert.ok(!JSON.stringify(record).includes("camille"));
  assert.equal(ctx.fetchImpl.calls.length, 0);
  assert.deepEqual(ctx.logs, []);

  // Redirect URI surchargeable et next=idea conservé dans le state.
  const local = setupCore({
    ...GOOGLE_ENV,
    GOOGLE_REDIRECT_URI: "http://127.0.0.1:4181/api/auth/google/callback",
  });
  const idea = await startGoogle(local, "idea", { baseUrl: "http://127.0.0.1:4181" });
  assert.equal(
    idea.location.searchParams.get("redirect_uri"),
    "http://127.0.0.1:4181/api/auth/google/callback",
  );
  assert.ok(!idea.setCookie.includes("Secure"));
  const ideaRecord = JSON.parse(
    await local.blobs.get(`pending-action/oauth-google/${sha256(idea.state)}`),
  );
  assert.equal(ideaRecord.next, "idea");
  assert.notEqual(idea.state, started.state);

  // next absent -> vote par défaut ; next arbitraire refusé (pas de redirection ouverte).
  const defaultNext = await apiFetch(ctx.api, "/api/auth/google/start");
  assert.equal(defaultNext.status, 302);
  const defaultState = new URL(defaultNext.headers.get("location")).searchParams.get("state");
  const defaultRecord = JSON.parse(
    await ctx.blobs.get(`pending-action/oauth-google/${sha256(defaultState)}`),
  );
  assert.equal(defaultRecord.next, "vote");

  for (const bad of [
    "evil",
    "https://evil.example",
    "vote/../idea",
    "VOTE",
    "vote idea",
  ]) {
    const res = await apiFetch(
      ctx.api,
      `/api/auth/google/start?next=${encodeURIComponent(bad)}`,
    );
    assert.equal(res.status, 400, bad);
    assert.equal(res.headers.get("location"), null);
  }
  const post = await apiFetch(ctx.api, "/api/auth/google/start?next=vote", { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET");
});

test("Google callback OK : échange de code, email vérifié, cookie miles_verified et vote/carte possible", async () => {
  const fetchImpl = createGoogleFetch();
  const ctx = setupCore(
    { ...GOOGLE_ENV, CARD_NUMBER_SECRET: "secret-carte-test" },
    { fetchImpl },
  );
  const { state, cookie } = await startGoogle(ctx, "vote");
  const callback = await runCallback(ctx, {
    state,
    cookie,
    code: "code-google-secret",
  });

  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get("location"), "/carte?google=ok");
  assert.equal(callback.headers.get("cache-control"), "no-store");
  assert.equal(callback.text, "");

  const cookies = allSetCookies(callback.response);
  assert.equal(cookies.length, 2);
  const cleared = cookies.find((value) => value.startsWith("miles_oauth_state="));
  const verified = cookies.find((value) => value.startsWith("miles_verified="));
  assert.ok(cleared && verified);
  assert.match(cleared, /^miles_oauth_state=;/);
  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /HttpOnly/);
  assert.match(cleared, /SameSite=Lax/);
  assert.match(cleared, /Path=\//);
  assert.match(verified, /HttpOnly/);
  assert.match(verified, /SameSite=Lax/);
  assert.match(verified, /Path=\//);
  assert.match(verified, /Max-Age=31536000/);
  assert.match(verified, /Secure/);
  assert.equal(findCookie(callback.response, "miles_verified"), verified);

  // State consommé (usage unique).
  assert.equal(ctx.blobs.keys("pending-action/oauth-google/").length, 0);

  // Échange de code puis userinfo, sans journalisation sensible.
  assert.equal(fetchImpl.calls.length, 2);
  const [tokenCall, userinfoCall] = fetchImpl.calls;
  assert.equal(tokenCall.url, GOOGLE_TOKEN_ENDPOINT);
  assert.equal(tokenCall.method, "POST");
  assert.match(tokenCall.headers.get("content-type"), /application\/x-www-form-urlencoded/);
  assert.equal(tokenCall.params.get("code"), "code-google-secret");
  assert.equal(tokenCall.params.get("client_id"), GOOGLE_ENV.GOOGLE_CLIENT_ID);
  assert.equal(tokenCall.params.get("client_secret"), GOOGLE_ENV.GOOGLE_CLIENT_SECRET);
  assert.equal(tokenCall.params.get("redirect_uri"), GOOGLE_ENV.GOOGLE_REDIRECT_URI);
  assert.equal(tokenCall.params.get("grant_type"), "authorization_code");
  assert.equal(userinfoCall.url, GOOGLE_USERINFO_ENDPOINT);
  assert.equal(userinfoCall.method, "GET");
  assert.equal(
    userinfoCall.headers.get("authorization"),
    "Bearer google-access-token-secret",
  );
  assertNoSecretLeak(ctx, ["camille@example.com", "Camille@Example.COM"]);
  assert.ok(!callback.text.includes("google-client-secret-test"));
  assert.ok(!callback.headers.get("location").includes("google-"));

  // L'identité est vérifiée : vote possible et carte créée.
  const sessionCookie = verified.split(";")[0];

  const voteGet = await apiFetch(ctx.api, "/api/vote", { headers: { cookie: sessionCookie } });
  assert.equal(voteGet.status, 200);
  assert.equal(voteGet.data.verified, true);
  assert.equal(voteGet.data.method, "email");
  assert.equal(voteGet.data.email, "camille@example.com");
  assert.equal(voteGet.data.card, null);
  assert.equal(voteGet.data.googleAuth, true);

  const votePost = await apiFetch(ctx.api, "/api/vote", {
    method: "POST",
    json: { vote: "up" },
    headers: { cookie: sessionCookie },
  });
  assert.equal(votePost.status, 200);
  assert.equal(votePost.data.up, 1);
  assert.equal(votePost.data.myVote, "up");
  assert.equal(votePost.data.verified, true);
  assert.match(votePost.data.card.number, CARD_RE);
  assert.ok(!JSON.stringify(votePost.data.card).includes("camille@example.test"));

  const card = await apiFetch(ctx.api, "/api/card", { headers: { cookie: sessionCookie } });
  assert.equal(card.status, 200);
  assert.deepEqual(card.data.card, votePost.data.card);

  // Rejeu du même state : refusé, aucun cookie vérifié, aucun nouvel appel Google.
  const replay = await runCallback(ctx, { state, cookie, code: "code-google-secret" });
  assert.equal(replay.status, 302);
  assert.equal(replay.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(findCookie(replay.response, "miles_verified"), "");
  assert.match(findCookie(replay.response, "miles_oauth_state"), /Max-Age=0/);
  assert.equal(fetchImpl.calls.length, 2);
  assertNoSecretLeak(ctx, ["camille@example.com", "Camille@Example.COM"]);
});

test("Google callback : identité existante retrouvée (même carte, même vote)", async () => {
  const fetchImpl = createGoogleFetch();
  const ctx = setupCore(
    { ...GOOGLE_ENV, CARD_NUMBER_SECRET: "secret-carte-test" },
    { fetchImpl },
  );
  const existing = await createVerifiedIdentity(ctx, {
    email: "camille@example.com",
    vote: "down",
    pseudo: "Camille",
  });
  const callsBefore = fetchImpl.calls.length;
  const { state, cookie } = await startGoogle(ctx, "idea");
  const callback = await runCallback(ctx, { state, cookie, code: "code-google-secret" });
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get("location"), "/carte?google=ok");
  const verified = findCookie(callback.response, "miles_verified");
  const sessionCookie = verified.split(";")[0];
  assert.equal(fetchImpl.calls.length, callsBefore + 2);

  const vote = await apiFetch(ctx.api, "/api/vote", { headers: { cookie: sessionCookie } });
  assert.equal(vote.data.verified, true);
  assert.equal(vote.data.email, "camille@example.com");
  assert.equal(vote.data.myVote, "down");
  assert.equal(vote.data.card.number, existing.card.number);
  assert.equal(vote.data.card.pseudo, "Camille");

  // L'ancien cookie e-mail et le cookie Google désignent la même identité.
  const both = await apiFetch(ctx.api, "/api/vote", {
    headers: { cookie: `${existing.cookie}; ${sessionCookie}` },
  });
  assert.equal(both.data.verified, true);
  assert.equal(both.data.email, "camille@example.com");
  assert.equal(both.data.card.number, existing.card.number);
});

test("Google callback : state absent, invalide, expiré, altéré ou cookie non concordant refusé", async () => {
  const fetchImpl = createGoogleFetch();
  const ctx = setupCore(GOOGLE_ENV, { fetchImpl });

  const noCookie = await runCallback(ctx, { state: "a".repeat(48), cookie: "" });
  assert.equal(noCookie.status, 302);
  assert.equal(noCookie.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(findCookie(noCookie.response, "miles_verified"), "");
  assert.match(findCookie(noCookie.response, "miles_oauth_state"), /Max-Age=0/);

  const badFormat = await runCallback(ctx, {
    state: "pas-un-state",
    cookie: "miles_oauth_state=pas-un-state",
  });
  assert.equal(badFormat.status, 302);
  assert.equal(badFormat.headers.get("location"), "/carte?google=error&reason=state");

  const unknown = await runCallback(ctx, {
    state: "b".repeat(48),
    cookie: `miles_oauth_state=${"b".repeat(48)}`,
  });
  assert.equal(unknown.status, 302);
  assert.equal(unknown.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(fetchImpl.calls.length, 0);

  // Cookie non concordant : refusé sans consommer le state stocké.
  const started = await startGoogle(ctx, "vote");
  const stateKey = `pending-action/oauth-google/${sha256(started.state)}`;
  const mismatch = await runCallback(ctx, {
    state: started.state,
    cookie: `miles_oauth_state=${"c".repeat(48)}`,
  });
  assert.equal(mismatch.status, 302);
  assert.equal(mismatch.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(findCookie(mismatch.response, "miles_verified"), "");
  assert.ok(await ctx.blobs.get(stateKey));
  assert.equal(fetchImpl.calls.length, 0);

  // Expiration (TTL 10 min) : refusé, state supprimé.
  ctx.clock.t += 10 * 60_000 + 1;
  const expired = await runCallback(ctx, {
    state: started.state,
    cookie: started.cookie,
    code: "code-google-secret",
  });
  assert.equal(expired.status, 302);
  assert.equal(expired.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(findCookie(expired.response, "miles_verified"), "");
  assert.equal(await ctx.blobs.get(stateKey), null);
  assert.equal(fetchImpl.calls.length, 0);

  // Enregistrement corrompu : refusé et nettoyé.
  const corruptFlow = await startGoogle(ctx, "vote");
  const corruptKey = `pending-action/oauth-google/${sha256(corruptFlow.state)}`;
  await ctx.blobs.set(corruptKey, "{");
  const corrupt = await runCallback(ctx, {
    state: corruptFlow.state,
    cookie: corruptFlow.cookie,
    code: "code-google-secret",
  });
  assert.equal(corrupt.status, 302);
  assert.equal(corrupt.headers.get("location"), "/carte?google=error&reason=state");
  assert.equal(await ctx.blobs.get(corruptKey), null);

  // Consentement refusé / erreur Google : state consommé, aucun appel réseau.
  const deniedFlow = await startGoogle(ctx, "vote");
  const denied = await runCallback(ctx, {
    state: deniedFlow.state,
    cookie: deniedFlow.cookie,
    code: null,
    error: "access_denied",
  });
  assert.equal(denied.status, 302);
  assert.equal(denied.headers.get("location"), "/carte?google=error&reason=denied");
  assert.equal(findCookie(denied.response, "miles_verified"), "");
  assert.equal(
    await ctx.blobs.get(`pending-action/oauth-google/${sha256(deniedFlow.state)}`),
    null,
  );
  const deniedReplay = await runCallback(ctx, {
    state: deniedFlow.state,
    cookie: deniedFlow.cookie,
    code: null,
    error: "access_denied",
  });
  assert.equal(deniedReplay.headers.get("location"), "/carte?google=error&reason=state");

  // Code manquant : refusé avant tout appel réseau.
  const noCodeFlow = await startGoogle(ctx, "vote");
  const noCode = await runCallback(ctx, {
    state: noCodeFlow.state,
    cookie: noCodeFlow.cookie,
    code: "",
  });
  assert.equal(noCode.status, 302);
  assert.equal(noCode.headers.get("location"), "/carte?google=error&reason=invalid");
  assert.equal(findCookie(noCode.response, "miles_verified"), "");
  assert.equal(fetchImpl.calls.length, 0);
});

test("Google callback : email non vérifié, profil incomplet et échecs d'échange refusés proprement", async () => {
  const cases = [
    {
      name: "email_verified false",
      userinfoBody: { email: "personne@example.test", email_verified: false },
      reason: "unverified",
      expectedCalls: 2,
    },
    {
      name: "email_verified chaîne",
      userinfoBody: { email: "personne@example.test", email_verified: "true" },
      reason: "unverified",
      expectedCalls: 2,
    },
    {
      name: "email_verified absent",
      userinfoBody: { email: "personne@example.test" },
      reason: "unverified",
      expectedCalls: 2,
    },
    {
      name: "email invalide",
      userinfoBody: { email: "pas-un-email", email_verified: true },
      reason: "unverified",
      expectedCalls: 2,
    },
    {
      name: "token HTTP 400",
      tokenStatus: 400,
      reason: "exchange",
      expectedCalls: 1,
    },
    {
      name: "token réseau",
      tokenThrow: true,
      reason: "exchange",
      expectedCalls: 1,
    },
    {
      name: "token sans access_token",
      tokenBody: { token_type: "Bearer" },
      reason: "exchange",
      expectedCalls: 1,
    },
    {
      name: "userinfo HTTP 500",
      userinfoStatus: 500,
      reason: "exchange",
      expectedCalls: 2,
    },
    {
      name: "userinfo réseau",
      userinfoThrow: true,
      reason: "exchange",
      expectedCalls: 2,
    },
  ];

  for (const entry of cases) {
    const fetchImpl = createGoogleFetch({
      tokenStatus: entry.tokenStatus ?? 200,
      tokenBody: entry.tokenBody ?? {
        access_token: "google-access-token-secret",
        token_type: "Bearer",
      },
      tokenThrow: Boolean(entry.tokenThrow),
      userinfoStatus: entry.userinfoStatus ?? 200,
      userinfoBody: entry.userinfoBody ?? {
        email: "camille@example.com",
        email_verified: true,
      },
      userinfoThrow: Boolean(entry.userinfoThrow),
    });
    const ctx = setupCore(GOOGLE_ENV, { fetchImpl });
    const { state, cookie } = await startGoogle(ctx, "vote");
    const callback = await runCallback(ctx, {
      state,
      cookie,
      code: "code-google-secret",
    });
    assert.equal(callback.status, 302, entry.name);
    assert.equal(
      callback.headers.get("location"),
      `/carte?google=error&reason=${entry.reason}`,
      entry.name,
    );
    assert.equal(findCookie(callback.response, "miles_verified"), "", entry.name);
    assert.match(findCookie(callback.response, "miles_oauth_state"), /Max-Age=0/, entry.name);
    assert.equal(fetchImpl.calls.length, entry.expectedCalls, entry.name);
    assert.equal(ctx.blobs.keys("pending-action/oauth-google/").length, 0, entry.name);
    assertNoSecretLeak(ctx, [
      "camille@example.com",
      "personne@example.test",
      "pas-un-email",
    ]);
    assert.ok(!callback.text.includes("personne@example.test"), entry.name);
    assert.ok(!callback.text.includes("camille@example.com"), entry.name);
    assert.ok(!callback.text.includes(GOOGLE_ENV.GOOGLE_CLIENT_SECRET), entry.name);
  }
});

test("Google : rate-limit sur start et callback, aucun secret dans les réponses", async () => {
  const fetchImpl = createGoogleFetch();
  const ctx = setupCore(GOOGLE_ENV, { fetchImpl });
  const ip = "203.0.113.50";
  for (let index = 0; index < 20; index += 1) {
    const res = await apiFetch(ctx.api, "/api/auth/google/start?next=vote", { ip });
    assert.equal(res.status, 302, `start ${index}`);
  }
  const blockedStart = await apiFetch(ctx.api, "/api/auth/google/start?next=vote", { ip });
  assert.equal(blockedStart.status, 429);
  assert.ok(Number(blockedStart.headers.get("retry-after")) >= 1);
  assert.ok(!blockedStart.text.includes(GOOGLE_ENV.GOOGLE_CLIENT_SECRET));
  assert.ok(!blockedStart.text.includes("accounts.google.com"));

  const blockedCallback = await runCallback(ctx, {
    state: "a".repeat(48),
    cookie: `miles_oauth_state=${"a".repeat(48)}`,
  });
  // Le callback a sa propre IP (apiFetch) : on force la même IP pour partager le quota.
  const sameIpCallback = await apiFetch(
    ctx.api,
    callbackPath({ state: "a".repeat(48) }),
    { ip, headers: { cookie: `miles_oauth_state=${"a".repeat(48)}` } },
  );
  assert.equal(sameIpCallback.status, 429);
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(blockedCallback.status, 302);
  assert.equal(blockedCallback.headers.get("location"), "/carte?google=error&reason=state");
});
