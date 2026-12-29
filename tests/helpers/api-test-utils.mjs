import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { createApi } from "../../netlify/functions/lib/api-core.mjs";

export const SITE_ORIGIN = "https://miles-companion.netlify.app";

export class MemoryBlobs {
  constructor(entries = {}) {
    this.map = new Map(Object.entries(entries));
  }
  async get(key) {
    const value = this.map.get(key);
    return value === undefined ? null : value;
  }
  async set(key, value) {
    this.map.set(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  async delete(key) {
    this.map.delete(key);
  }
  list({ prefix = "" } = {}) {
    const keys = [...this.map.keys()].filter((key) => key.startsWith(prefix)).sort();
    return {
      async *[Symbol.asyncIterator]() {
        for (let index = 0; index < keys.length; index += 1000) {
          yield {
            blobs: keys.slice(index, index + 1000).map((key) => ({ key })),
          };
        }
      },
    };
  }
  keys(prefix = "") {
    return [...this.map.keys()].filter((key) => key.startsWith(prefix)).sort();
  }
  entries(prefix = "") {
    return this.keys(prefix).map((key) => [key, this.map.get(key)]);
  }
}

export function makeEnv(overrides = {}) {
  const env = {
    CONTEXT: "production",
    PUBLIC_SITE_URL: SITE_ORIGIN,
    BREVO_API_KEY: "test-brevo-key",
    BREVO_FROM_EMAIL: "miles@example.test",
    BREVO_FROM_NAME: "MILES",
    VOTE_SECRET: "v".repeat(32),
    CARD_NUMBER_SECRET: "c".repeat(32),
    ADMIN_MODERATION_TOKEN: "admin-secret-token",
    ...overrides,
  };
  for (const key of Object.keys(env)) {
    if (env[key] === undefined) delete env[key];
  }
  return env;
}

export function createFetchRecorder(config = {}) {
  const state = { fail: false, throwError: false, status: 400, ...config };
  const calls = [];
  const impl = async (url, init) => {
    const body = init && typeof init.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ url, init, body });
    if (state.throwError) throw new Error("network down");
    if (state.fail) {
      return new Response(JSON.stringify({ message: "refus" }), { status: state.status });
    }
    return new Response(JSON.stringify({ messageId: "test-message-id" }), { status: 201 });
  };
  impl.calls = calls;
  impl.state = state;
  return impl;
}

let ipCounter = 0;
function nextIp() {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
}

export async function apiFetch(api, path, options = {}) {
  const {
    method = "GET",
    json,
    body,
    headers = {},
    origin = SITE_ORIGIN,
    ip,
    baseUrl = SITE_ORIGIN,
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
  const request = new Request(`${baseUrl}${path}`, {
    method,
    headers: finalHeaders,
    body: payload,
  });
  const response = await api.handle(request, { ip: ip || nextIp() });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { response, status: response.status, data, text, headers: response.headers };
}

export function setCookieHeader(response) {
  if (typeof response.headers.getSetCookie === "function") {
    const list = response.headers.getSetCookie();
    if (list.length) return list[0];
  }
  return response.headers.get("set-cookie") || "";
}

export function cookiePair(response) {
  const header = setCookieHeader(response);
  return header.split(";")[0];
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function extractToken(text, param) {
  const regex = new RegExp(`${param}=([0-9a-f]{48})`);
  const match = regex.exec(String(text));
  assert.ok(match, `jeton ${param} introuvable dans : ${String(text).slice(0, 200)}`);
  return match[1];
}

export function setupCore(envOverrides = {}, options = {}) {
  const blobs = new MemoryBlobs();
  const env = makeEnv(envOverrides);
  const fetchImpl = options.fetchImpl || createFetchRecorder();
  const logs = [];
  const logger = {
    error: (...args) => logs.push(args.map((arg) => String(arg)).join(" ")),
    log: (...args) => logs.push(args.map((arg) => String(arg)).join(" ")),
  };
  const clock = { t: options.startAt ?? 1_800_000_000_000 };
  const api = createApi({
    getBlobs: () => blobs,
    env,
    fetchImpl,
    localPreview: Boolean(options.localPreview),
    logger,
    now: () => clock.t,
  });
  return { blobs, env, fetchImpl, logs, clock, api };
}

export async function requestVoteToken(ctx, { email, vote = "up", pseudo } = {}) {
  const body = { email, vote };
  if (pseudo !== undefined) body.pseudo = pseudo;
  const result = await apiFetch(ctx.api, "/api/vote/request", {
    method: "POST",
    json: body,
  });
  assert.equal(result.status, 200);
  const call = ctx.fetchImpl.calls[ctx.fetchImpl.calls.length - 1];
  const text = `${call.body.textContent} ${call.body.htmlContent}`;
  return {
    token: extractToken(call.body.textContent, "confirmation"),
    call,
    text,
    result,
  };
}

export async function confirmVote(ctx, token, options = {}) {
  return await apiFetch(ctx.api, "/api/vote/confirm", {
    method: "POST",
    json: { token },
    ...options,
  });
}

export async function createVerifiedIdentity(ctx, { email, vote = "up", pseudo } = {}) {
  const { token } = await requestVoteToken(ctx, { email, vote, pseudo });
  const confirmed = await confirmVote(ctx, token);
  assert.equal(confirmed.status, 200);
  return {
    email,
    token,
    cookie: cookiePair(confirmed.response),
    card: confirmed.data.card,
    confirmResult: confirmed,
  };
}
