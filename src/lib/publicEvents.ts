/**
 * Événements fenêtre internes au site public pour synchroniser les blocs
 * (panneau de soutien, transition troisième carte, idées, porte d'action).
 */
import type { VoteCounts } from "./publicApi";

export const PUBLIC_EVENT_VOTES = "miles:vote";
export const PUBLIC_EVENT_IDENTITY = "miles:identity";
/** Demande d'ouvrir la popup de récupération de carte (depuis PublicActionGate). */
export const PUBLIC_EVENT_RECOVER = "miles:recover";
/** Demande de revenir au bloc de soutien / participation (lien expiré…). */
export const PUBLIC_EVENT_RESEND = "miles:resend";

export interface IdentityEventDetail {
  ideaSubmitted?: boolean;
  /** Soutien d'idée rejoué automatiquement après vérification. */
  supportReplayed?: { ideaId: string; supported: boolean; supportCount?: number } | null;
  /** Action à effectuer après fermeture de la popup (ex. « idea »). */
  focus?: "ideas" | "support" | null;
}

export interface ResendEventDetail {
  kind: "confirmation" | "recuperation" | "verification";
}

function dispatch(name: string, detail?: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    /* environnement sans CustomEvent : les composants se resynchronisent au focus */
  }
}

export function emitVotes(counts: VoteCounts): void {
  dispatch(PUBLIC_EVENT_VOTES, counts);
}

export function onVotes(handler: (counts: VoteCounts) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<VoteCounts>).detail;
    if (detail && typeof detail === "object") handler(detail);
  };
  window.addEventListener(PUBLIC_EVENT_VOTES, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_VOTES, listener);
}

export function emitIdentity(detail: IdentityEventDetail = {}): void {
  dispatch(PUBLIC_EVENT_IDENTITY, detail);
}

export function onIdentity(handler: (detail: IdentityEventDetail) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<IdentityEventDetail>).detail;
    handler(detail && typeof detail === "object" ? detail : {});
  };
  window.addEventListener(PUBLIC_EVENT_IDENTITY, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_IDENTITY, listener);
}

export function emitRecoverRequest(): void {
  dispatch(PUBLIC_EVENT_RECOVER);
}

export function onRecoverRequest(handler: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = () => handler();
  window.addEventListener(PUBLIC_EVENT_RECOVER, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_RECOVER, listener);
}

export function emitResendRequest(detail: ResendEventDetail): void {
  dispatch(PUBLIC_EVENT_RESEND, detail);
}

export function onResendRequest(handler: (detail: ResendEventDetail) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<ResendEventDetail>).detail;
    if (detail && typeof detail === "object") handler(detail);
  };
  window.addEventListener(PUBLIC_EVENT_RESEND, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_RESEND, listener);
}

/** Action « soutenir une idée » mise en attente le temps de vérifier l'e-mail. */
export interface PendingIdeaSupport {
  ideaId: string;
  support: boolean;
  at: number;
}

export const PENDING_SUPPORT_KEY = "miles.pendingIdeaSupport.v1";
const PENDING_TTL_MS = 45 * 60 * 1000;

export function savePendingIdeaSupport(ideaId: string, support: boolean): void {
  try {
    const payload: PendingIdeaSupport = { ideaId, support, at: Date.now() };
    window.localStorage.setItem(PENDING_SUPPORT_KEY, JSON.stringify(payload));
  } catch {
    /* stockage indisponible : l'action sera simplement à refaire */
  }
}

export function readPendingIdeaSupport(): PendingIdeaSupport | null {
  try {
    const raw = window.localStorage.getItem(PENDING_SUPPORT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingIdeaSupport> | null;
    if (
      !parsed ||
      typeof parsed.ideaId !== "string" ||
      typeof parsed.support !== "boolean" ||
      typeof parsed.at !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.at > PENDING_TTL_MS) {
      window.localStorage.removeItem(PENDING_SUPPORT_KEY);
      return null;
    }
    return { ideaId: parsed.ideaId, support: parsed.support, at: parsed.at };
  } catch {
    return null;
  }
}

export function clearPendingIdeaSupport(): void {
  try {
    window.localStorage.removeItem(PENDING_SUPPORT_KEY);
  } catch {
    /* rien à faire */
  }
}

/**
 * Marqueur partagé entre onglets : posé uniquement quand la confirmation
 * d'e-mail a réellement transmis une proposition d'idée (réponse serveur
 * `ideaSubmitted: true`). Le formulaire d'idée ne se fie pas au seul cookie
 * `verified`, qui peut provenir d'un autre parcours.
 */
export const IDEA_SUBMITTED_KEY = "miles.ideaSubmitted.v1";

export function markIdeaSubmitted(): void {
  try {
    window.localStorage.setItem(IDEA_SUBMITTED_KEY, String(Date.now()));
  } catch {
    /* stockage indisponible : le formulaire le verra via l'événement même onglet */
  }
}

export function wasIdeaSubmittedSince(since: number): boolean {
  try {
    const raw = Number(window.localStorage.getItem(IDEA_SUBMITTED_KEY));
    return Number.isFinite(raw) && raw >= since;
  } catch {
    return false;
  }
}
