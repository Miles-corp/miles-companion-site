/**
 * Appels réseau de la page publique : soutien (avis vérifiés), carte de
 * soutien, vérification d'identité par e-mail, idées et modération.
 * Aucun secret n'est manipulé côté navigateur (le jeton admin est saisi
 * manuellement sur /admin et conservé uniquement en sessionStorage).
 *
 * Toutes les requêtes sont same-origin, sans cache, avec cookies HttpOnly.
 */
export type VoteChoice = "up" | "down";
export type VoteValue = VoteChoice | "none";

export interface RecentVote {
  choice: VoteChoice;
  stamp: number;
}

/** Carte de soutien telle que renvoyée par l'API : jamais d'e-mail. */
export interface SupporterCardData {
  number: string;
  pseudo: string | null;
  confirmedAt: number;
  active?: boolean;
}

export interface CardTreeData {
  total: number;
  cards: SupporterCardData[];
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
  /** Vrai si l'identité du navigateur est vérifiée (e-mail confirmé ou ancien compte). */
  verified: boolean;
  /** Moyen de vérification de l'identité courante. */
  method: "email" | "account" | null;
  /** Adresse e-mail privée de l'identité vérifiée (ou null) : jamais affichée publiquement. */
  email: string | null;
  /** Carte personnelle de l'identité vérifiée (ou null). */
  card: SupporterCardData | null;
  /** Vrai si la vérification d'identité via Google est configurée côté serveur. */
  googleAuth?: boolean;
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

export interface VoteConfirmResult {
  ok: true;
  card: SupporterCardData;
  votes?: Partial<VoteCounts> | null;
}

export interface CardRecoverResult {
  ok: true;
  message: string;
  /** Présent uniquement sur l'aperçu local. */
  localRecoverUrl?: string;
}

export interface CardRecoverConfirmResult {
  ok: true;
  card: SupporterCardData;
}

export interface CardPseudoResult {
  ok: true;
  card: SupporterCardData;
}

export interface CardResult {
  card: SupporterCardData | null;
}

export interface IdentityRequestResult {
  ok: true;
  sent?: boolean;
  email?: string;
  expiresAt?: number;
  message: string;
  /** Présent uniquement sur l'aperçu local. */
  localVerifyUrl?: string;
}

export interface IdentityConfirmResult {
  ok: true;
  ideaSubmitted: boolean;
}

export type IdeaStatus =
  | "a_letude"
  | "retenue"
  | "en_developpement"
  | "integree"
  | "non_retenue";

export interface IdeaOfficialResponse {
  text: string;
  at: number | null;
}

export interface Idea {
  id: string;
  title: string;
  body: string;
  pseudo: string | null;
  status: IdeaStatus;
  publishedAt: number | null;
  createdAt: number | null;
  supportCount: number;
  supportedByMe: boolean;
  officialResponse: IdeaOfficialResponse | null;
}

export interface IdeasPage {
  ideas: Idea[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/** Valeurs acceptées par l'API : « recent » ou « soutenues ». */
export type IdeasSort = "recent" | "soutenues";

export interface IdeasQuery {
  statut?: IdeaStatus | "";
  tri?: IdeasSort;
  page?: number;
}

export interface IdeaSubmitInput {
  title: string;
  body: string;
  pseudo?: string;
  email?: string;
}

export interface IdeaSubmitResult {
  ok: true;
  submitted?: boolean;
  pendingModeration?: boolean;
  verificationRequired?: boolean;
  message: string;
  /** Présent uniquement sur l'aperçu local. */
  localVerifyUrl?: string;
}

export interface IdeaSupportResult {
  ok: true;
  supported: boolean;
  supportCount: number;
}

export interface AdminIdea {
  id: string;
  title: string;
  body: string;
  pseudo: string | null;
  status: IdeaStatus;
  published?: boolean;
  moderation?: "pending" | "published" | "refused" | string;
  createdAt: number | null;
  updatedAt?: number | null;
  publishedAt?: number | null;
  supportCount?: number;
  officialResponse: IdeaOfficialResponse | null;
}

export type AdminIdeasFilter = "en_attente" | "publiees" | "toutes";

export type AdminIdeaAction =
  | { action: "publier"; status?: IdeaStatus }
  | { action: "refuser" }
  | { action: "modifier"; title: string; body: string; pseudo: string }
  | { action: "statut"; status: IdeaStatus }
  | { action: "reponse"; text: string }
  | { action: "depublier" };

/** Erreur typée : code HTTP + code serveur (« expired », « used », « invalid »…). */
export class PublicApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | null;
  readonly payload: unknown;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      retryAfter?: number | null;
      payload?: unknown;
    } = {},
  ) {
    super(message);
    this.name = "PublicApiError";
    this.status = options.status ?? 0;
    this.code = options.code ?? "error";
    this.retryAfter = options.retryAfter ?? null;
    this.payload = options.payload ?? null;
  }
}

export function isPublicApiError(error: unknown): error is PublicApiError {
  return error instanceof PublicApiError;
}

/** Message lisible pour l'utilisateur, sans jargon technique. */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

const NETWORK_MESSAGE = "Connexion impossible. Vérifiez votre réseau puis réessayez.";

function defaultMessageFor(status: number, code: string): string {
  if (code === "expired") return "Ce lien a expiré. Demandez un nouveau lien depuis le site.";
  if (code === "used") return "Ce lien a déjà été utilisé.";
  if (code === "invalid") return "Ce lien n'est pas valide.";
  switch (status) {
    case 400:
      return "La demande est incomplète ou invalide.";
    case 401:
      return "Une vérification est nécessaire pour continuer.";
    case 403:
      return "Cette action n'est pas autorisée.";
    case 404:
      return "L'élément demandé est introuvable.";
    case 409:
      return "Cette action est déjà en cours ou déjà réalisée.";
    case 410:
      return "Ce lien n'est plus valable.";
    case 413:
      return "Le contenu envoyé est trop long.";
    case 429:
      return "Trop de demandes. Réessayez dans un instant.";
    case 502:
    case 503:
      return "Le service est momentanément indisponible. Réessayez dans un instant.";
    default:
      return "Le service ne répond pas correctement. Réessayez dans un instant.";
  }
}

function parseRetryAfter(response: Response): number | null {
  const raw = response.headers.get("Retry-After") ?? response.headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number.parseInt(raw, 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  const hasBody = typeof init?.body === "string" && init.body.length > 0;
  try {
    response = await fetch(url, {
      cache: "no-store",
      credentials: "same-origin",
      ...init,
      headers: {
        Accept: "application/json",
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new PublicApiError(NETWORK_MESSAGE, { status: 0, code: "network" });
  }

  const text = await response.text().catch(() => "");
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    const serverCode =
      record && typeof record.code === "string" && record.code.trim() ? record.code.trim() : "";
    const serverMessage =
      record && typeof record.error === "string" && record.error.trim() ? record.error.trim() : "";
    const status = response.status;
    const code =
      serverCode ||
      (status === 429 ? "rate_limited" : status === 401 ? "unauthorized" : "error");
    throw new PublicApiError(serverMessage || defaultMessageFor(status, serverCode), {
      status,
      code,
      retryAfter: parseRetryAfter(response),
      payload,
    });
  }

  return payload as T;
}

function postJson<T>(url: string, body?: unknown): Promise<T> {
  return jsonRequest<T>(url, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/* ---------- Soutien / avis vérifiés ---------- */

export function fetchVotes(): Promise<VoteCounts> {
  return jsonRequest<VoteCounts>("/api/vote");
}

/** Arborescence publique des cartes de soutien (numéro, pseudo, date uniquement). */
export function fetchCards(): Promise<CardTreeData> {
  return jsonRequest<CardTreeData>("/api/cards");
}

/** Enregistre, modifie ou retire (« none ») l'avis de l'identité vérifiée. */
export function sendVote(vote: VoteValue): Promise<VoteCounts> {
  return postJson<VoteCounts>("/api/vote", { vote });
}

/** Demande un e-mail de confirmation (lien vers /soutenir?confirmation=…). */
export function requestVoteConfirmation(
  email: string,
  vote: VoteChoice,
  pseudo?: string | null,
): Promise<VoteConfirmationRequest> {
  const cleanPseudo = pseudo?.trim();
  return postJson<VoteConfirmationRequest>("/api/vote/request", {
    email,
    vote,
    ...(cleanPseudo ? { pseudo: cleanPseudo } : {}),
  });
}

/** Confirme le soutien à partir du jeton reçu par e-mail (cookie posé par le serveur). */
export function confirmVoteToken(token: string): Promise<VoteConfirmResult> {
  return postJson<VoteConfirmResult>("/api/vote/confirm", { token });
}

/* ---------- Carte de soutien ---------- */

/** Demande un lien de récupération de carte sur un autre appareil (réponse générique). */
export function recoverCard(email: string): Promise<CardRecoverResult> {
  return postJson<CardRecoverResult>("/api/card/recover", { email });
}

/** Confirme la récupération de carte (jeton reçu par e-mail). */
export function confirmCardRecovery(token: string): Promise<CardRecoverConfirmResult> {
  return postJson<CardRecoverConfirmResult>("/api/card/recover/confirm", { token });
}

/** Modifie le pseudo de la carte (chaîne vide ou null = « Soutien MILES »). */
export function updatePseudo(pseudo: string | null): Promise<CardPseudoResult> {
  return postJson<CardPseudoResult>("/api/card/pseudo", { pseudo: pseudo ?? "" });
}

export function fetchCard(): Promise<CardResult> {
  return jsonRequest<CardResult>("/api/card");
}

/* ---------- Vérification d'identité (idées, actions) ---------- */

export function requestIdentityVerification(email: string): Promise<IdentityRequestResult> {
  return postJson<IdentityRequestResult>("/api/identity/request", { email });
}

export function confirmIdentity(token: string): Promise<IdentityConfirmResult> {
  return postJson<IdentityConfirmResult>("/api/identity/confirm", { token });
}

/* ---------- Idées ---------- */

export function submitIdea(input: IdeaSubmitInput): Promise<IdeaSubmitResult> {
  const payload: Record<string, string> = {
    title: input.title,
    body: input.body,
  };
  const pseudo = input.pseudo?.trim();
  if (pseudo) payload.pseudo = pseudo;
  const email = input.email?.trim();
  if (email) payload.email = email;
  return postJson<IdeaSubmitResult>("/api/ideas", payload);
}

export function fetchIdeas(query: IdeasQuery = {}): Promise<IdeasPage> {
  const params = new URLSearchParams();
  if (query.statut) params.set("statut", query.statut);
  if (query.tri) params.set("tri", query.tri);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const suffix = params.toString();
  return jsonRequest<IdeasPage>(`/api/ideas${suffix ? `?${suffix}` : ""}`).then((payload) => {
    const ideas = Array.isArray(payload?.ideas) ? payload.ideas : [];
    const page = Number.isFinite(payload?.page) ? payload.page : query.page ?? 1;
    const pageSize =
      Number.isFinite(payload?.pageSize) && payload.pageSize > 0 ? payload.pageSize : ideas.length;
    const total = Number.isFinite(payload?.total) ? payload.total : ideas.length;
    return {
      ideas,
      page,
      pageSize,
      total,
      hasMore: Boolean(payload?.hasMore),
    };
  });
}

export function supportIdea(id: string, support: boolean): Promise<IdeaSupportResult> {
  return postJson<IdeaSupportResult>(`/api/ideas/${encodeURIComponent(id)}/support`, { support });
}

/* ---------- Administration (jeton Bearer, jamais dans le bundle) ---------- */

async function adminRequest<T>(
  token: string,
  url: string,
  init?: RequestInit,
): Promise<T> {
  try {
    return await jsonRequest<T>(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.headers || {}),
      },
    });
  } catch (error) {
    if (error instanceof PublicApiError && (error.status === 401 || error.status === 403)) {
      throw new PublicApiError(
        "Jeton d'administration refusé ou expiré. Vérifiez le jeton saisi.",
        { status: error.status, code: "unauthorized", payload: error.payload },
      );
    }
    throw error;
  }
}

export async function fetchAdminIdeas(
  token: string,
  etat: AdminIdeasFilter,
): Promise<AdminIdea[]> {
  const payload = await adminRequest<{ ideas?: AdminIdea[] } | AdminIdea[]>(
    token,
    `/api/admin/ideas?etat=${encodeURIComponent(etat)}`,
  );
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.ideas)) return payload.ideas;
  return [];
}

export function adminIdeaAction(
  token: string,
  id: string,
  body: AdminIdeaAction,
): Promise<{ ok: boolean; idea?: AdminIdea }> {
  return adminRequest<{ ok: boolean; idea?: AdminIdea }>(
    token,
    `/api/admin/ideas/${encodeURIComponent(id)}`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

/* ---------- API legacy (conservée côté serveur, plus utilisée par l'UI publique) ---------- */

export interface AccountResult {
  ok: boolean;
  email: string;
}

export function accountRegister(email: string, password: string): Promise<AccountResult> {
  return postJson<AccountResult>("/api/account/register", { email, password });
}

export function accountLogin(email: string, password: string): Promise<AccountResult> {
  return postJson<AccountResult>("/api/account/login", { email, password });
}

export function accountLogout(): Promise<{ ok: boolean }> {
  return postJson<{ ok: boolean }>("/api/account/logout");
}

export function fetchPublicAccount(): Promise<{ account: { email: string } | null }> {
  return jsonRequest<{ account: { email: string } | null }>("/api/account/me");
}

/* ---------- Visiteur anonyme, parrainage et partage ---------- */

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

/** Identifiant anonyme du navigateur : sert à dédoublonner les visites de parrainage. */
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

export async function registerReferralVisit(code: string, visitor: string): Promise<void> {
  await postJson<{ ok: boolean }>("/api/ref", { code, visitor });
}

export async function fetchContestVisits(code: string): Promise<number> {
  const result = await jsonRequest<{ visits: number }>(
    `/api/contest?code=${encodeURIComponent(code)}`,
  );
  return Number.isFinite(result.visits) ? result.visits : 0;
}

/** Compteur public de partages (un partage compté par visiteur, côté serveur). */
export interface ShareCount {
  count: number;
  shared?: boolean;
}

export function fetchShares(): Promise<ShareCount> {
  return jsonRequest<ShareCount>("/api/share");
}

export function sendShare(visitor: string): Promise<ShareCount> {
  return postJson<ShareCount>("/api/share", { visitor });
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
    throw new PublicApiError(NETWORK_MESSAGE, { status: 0, code: "network" });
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
    throw new PublicApiError(message || "L'envoi n'a pas abouti. Réessayez dans un instant.", {
      status: response.status,
      code: "error",
    });
  }
}
