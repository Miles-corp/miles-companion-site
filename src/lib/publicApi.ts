/**
 * Petits appels réseau de la page publique : votes, visites de parrainage et
 * formulaires Netlify. Aucun secret n'est manipulé côté navigateur.
 */
export type VoteChoice = "up" | "down";

export interface RecentVote {
  choice: VoteChoice;
  stamp: number;
}

export interface VoteCounts {
  up: number;
  down: number;
  total: number;
  myVote: VoteChoice | null;
  myStamp: number | null;
  firstVoteAt: number | null;
  lastVoteAt: number | null;
  recent: RecentVote[];
  /** Vrai si l'identité du navigateur est vérifiée (compte ou e-mail confirmé). */
  verified: boolean;
  /** Moyen de vérification de l'identité courante. */
  method: "email" | "account" | null;
  /** Adresse e-mail de l'identité vérifiée (ou null). */
  email: string | null;
}

export interface VoteConfirmationRequest {
  ok: boolean;
  sent: boolean;
  email?: string;
  expiresAt?: number;
  /** Présent uniquement sur l'aperçu local (pas de vrai e-mail envoyé). */
  localConfirmUrl?: string;
  message: string;
}

export interface AccountResult {
  ok: boolean;
  email: string;
}

const VISITOR_KEY = "miles.visitor.v1";
export const SHARE_CODE_RE = /^[A-Z2-9]{6}$/;

function randomHex(length: number): string {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, length);
}

function newVisitorId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${randomHex(12)}-${Date.now().toString(36)}`;
}

/** Identifiant anonyme du navigateur : sert à dédoublonner votes et visites. */
export function getVisitorId(): string {
  try {
    const current = window.localStorage.getItem(VISITOR_KEY);
    if (current && /^[A-Za-z0-9_-]{8,64}$/.test(current)) return current;
    const next = newVisitorId();
    window.localStorage.setItem(VISITOR_KEY, next);
    return next;
  } catch {
    // Stockage refusé (navigation privée stricte) : identifiant éphémère.
    return newVisitorId();
  }
}

export function makeShareCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

async function parseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error?: unknown }).error || "")
        : "";
    throw new Error(message || "Le service ne répond pas correctement. Réessayez dans un instant.");
  }
  return payload as T;
}

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      credentials: "same-origin",
      ...init,
      headers: { Accept: "application/json", ...(init?.headers || {}) },
    });
  } catch {
    throw new Error("Connexion impossible. Vérifiez votre réseau puis réessayez.");
  }
  return parseJson<T>(response);
}

export function fetchVotes(): Promise<VoteCounts> {
  return jsonRequest<VoteCounts>("/api/vote");
}

/**
 * Le serveur identifie le navigateur par un cookie HttpOnly signé (un vote par
 * navigateur). « none » retire le vote du navigateur.
 */
export function sendVote(vote: VoteChoice | "none"): Promise<VoteCounts> {
  return jsonRequest<VoteCounts>("/api/vote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vote }),
  });
}

/** Demande un e-mail de confirmation avec un bouton pour valider le vote officiel. */
export function requestVoteConfirmation(
  email: string,
  vote: VoteChoice,
): Promise<VoteConfirmationRequest> {
  return jsonRequest<VoteConfirmationRequest>("/api/vote/request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, vote }),
  });
}

export function accountRegister(email: string, password: string): Promise<AccountResult> {
  return jsonRequest<AccountResult>("/api/account/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function accountLogin(email: string, password: string): Promise<AccountResult> {
  return jsonRequest<AccountResult>("/api/account/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function accountLogout(): Promise<{ ok: boolean }> {
  return jsonRequest<{ ok: boolean }>("/api/account/logout", { method: "POST" });
}

export function fetchPublicAccount(): Promise<{ account: { email: string } | null }> {
  return jsonRequest<{ account: { email: string } | null }>("/api/account/me");
}

export async function registerReferralVisit(code: string, visitor: string): Promise<void> {
  await jsonRequest<{ ok: boolean }>("/api/ref", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, visitor }),
  });
}

export async function fetchContestVisits(code: string): Promise<number> {
  const result = await jsonRequest<{ visits: number }>(
    `/api/contest?code=${encodeURIComponent(code)}`,
  );
  return Number.isFinite(result.visits) ? result.visits : 0;
}

/** Compteur public de partages (un partage compté par visiteur, côté Worker). */
export interface ShareCount {
  count: number;
  shared?: boolean;
}

export function fetchShares(): Promise<ShareCount> {
  return jsonRequest<ShareCount>("/api/share");
}

export function sendShare(visitor: string): Promise<ShareCount> {
  return jsonRequest<ShareCount>("/api/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitor }),
  });
}

/**
 * Envoie un formulaire au gestionnaire Netlify Forms via le squelette statique
 * `public/__forms.html` (les formulaires rendus uniquement en JavaScript ne
 * sont pas détectés au build).
 */
export async function submitNetlifyForm(
  formName: string,
  fields: Record<string, string>,
): Promise<void> {
  const body = new URLSearchParams({ "form-name": formName, ...fields });
  let response: Response;
  try {
    response = await fetch("/__forms.html", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
  } catch {
    throw new Error("Connexion impossible. Vérifiez votre réseau puis réessayez.");
  }
  const text = await response.text().catch(() => "");
  if (!response.ok) {
    let message = "";
    try {
      const payload = JSON.parse(text) as { error?: unknown };
      if (payload && typeof payload.error === "string") message = payload.error;
    } catch {
      /* réponse non JSON (Netlify Forms) : message générique ci-dessous */
    }
    throw new Error(message || "L'envoi n'a pas abouti. Réessayez dans un instant.");
  }
}
